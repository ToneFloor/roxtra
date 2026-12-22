// Open Cloud requests with a saved API key, from the node side (no bridge, no cookie).
// Keys come from the file roxtra_apikey_create writes with savePath; the default is KEYS_FILE. Secrets never leave this module
// except in the x-api-key header: results and errors name the key ID only.
import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const KEYS_FILE = process.env.ROXTRA_KEYS || join(process.env.LOCALAPPDATA || join(homedir(), ".local", "share"), "Roxtra", "apikeys.json");
export const OC = "https://apis.roblox.com";

export class OcError extends Error { constructor(code, message, details) { super(message); this.code = code; if (details !== undefined) this.details = details; } }

/** Saved keys: [{id, name, creatorType, creatorId, scopes, secret}]. Missing file = no keys. */
export function loadKeys(file = KEYS_FILE) {
  let j;
  try {
    if (process.platform !== "win32" && statSync(file).mode & 0o077) throw new OcError("bad_keys_file", `Other users of this computer may open the keys file, so it is not used. Run: chmod 600 ${JSON.stringify(file)}`);
    j = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    if (e instanceof OcError) throw e;
    if (e?.code === "ENOENT") return [];
    throw new OcError("bad_keys_file", `Could not read the keys file ${file}.`);
  }
  return (Array.isArray(j?.keys) ? j.keys : []).map((k) => {
    const info = k?.cloudAuthInfo ?? k ?? {};
    return { id: String(info.id ?? k?.apiKeyId ?? ""), name: info.name ?? k?.name, creatorType: k?.creatorType === "Group" ? "Group" : "User",
      creatorId: k?.creatorId, scopes: Array.isArray(info.scopes) ? info.scopes : [], secret: k?.apikeySecret ?? k?.secret };
  }).filter((k) => k.id && typeof k.secret === "string" && k.secret);
}

const fits = (k, scope, op, target) => k.scopes.some((s) => s?.scopeType === scope
  && (s.allowAllOperations === true || (Array.isArray(s.operations) && s.operations.includes(op)))
  && (target === undefined || (Array.isArray(s.targetParts) && (s.targetParts.includes(String(target)) || s.targetParts.includes("*")))));

/** The exact roxtra_apikey_update call that adds the missing scope. */
export const scopeFix = (apiKeyId, scope, op, target) => `roxtra_apikey_update ${JSON.stringify({ apiKeyId, scopes: [{ scopeType: scope, targetParts: [String(target ?? "*")], operations: [op] }], scopeMode: "merge" })}`;

/** Picks a key: by apiKeyId, else the first saved key of this creator (groupId, or the only saved user) whose scopes fit. */
export function pickKey({ apiKeyId, groupId, scope, op, target } = {}, file = KEYS_FILE) {
  const keys = loadKeys(file);
  if (apiKeyId !== undefined) {
    const k = keys.find((x) => x.id === String(apiKeyId));
    if (!k) throw new OcError("no_key", `Key ${apiKeyId} is not saved in ${file}. Save keys with roxtra_apikey_create savePath:${JSON.stringify(file)}.`);
    return k;
  }
  const mine = keys.filter((k) => groupId ? k.creatorType === "Group" && String(k.creatorId) === String(groupId) : k.creatorType !== "Group");
  // a key acts as its owner: with several accounts saved, the first one would be a silent guess
  // (a key saved without its owner counts as a different account)
  if (new Set(mine.map((x) => String(x.creatorId ?? x.id))).size > 1) throw new OcError("pick_key", `Keys of several accounts are saved. Pass apiKeyId: ${mine.map((x) => `${x.id} (${x.name}, user ${x.creatorId ?? "unknown"})`).join("; ")}.`);
  const k = scope ? mine.find((x) => fits(x, scope, op, target)) : mine[0];
  if (k) return k;
  const who = groupId ? `community ${groupId}` : "your user";
  const need = scope ? `${scope}:${op}${target !== undefined ? ` on ${target}` : ""}` : "any scope";
  throw new OcError("no_key", `No saved Open Cloud key of ${who} has ${need}. `
    + (mine[0] ? `Add it: ${scopeFix(mine[0].id, scope, op, target)}` : `Create one with roxtra_apikey_create${groupId ? ` groupId:${groupId}` : ""} and savePath:${JSON.stringify(file)}.`));
}

/** One Open Cloud call. opts: method, path (under https://apis.roblox.com) or url, query, body (JSON) or form (FormData),
 *  headers, raw (return the bytes as a Buffer), timeoutMs, once (a GET that changes something: never replayed after a 5xx),
 *  and scope/op/target to name a missing permission.
 *  Returns {status, data, headers}. Throws OcError: key_rejected, missing_scope, rate_limited, http_error, timeout. */
export async function ocRequest(key, opts, fetchImpl = fetch) {
  const { method = "GET", path, url, query, body, form, headers = {}, raw = false, timeoutMs = 30_000, once = false, scope, op, target } = opts;
  // "." and ".." segments would be folded into another path (encodeURIComponent leaves dots alone).
  if (/\/(\.|%2e){1,2}([/\\?#]|$)/i.test(url ?? path)) throw new OcError("bad_request", "An id in this call has the wrong format.");
  const u = new URL(url ?? OC + path);
  if (u.protocol !== "https:" || !(u.hostname === "roblox.com" || u.hostname.endsWith(".roblox.com"))) throw new OcError("bad_url", "Open Cloud requests go to https://*.roblox.com only.");
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
  const h = { accept: "application/json", ...headers, "x-api-key": key.secret };
  if (body !== undefined) h["content-type"] = "application/json";
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetchImpl(u.toString(), { method, headers: h, body: form ?? (body === undefined ? undefined : JSON.stringify(body)), signal: AbortSignal.timeout(timeoutMs) });
    } catch (e) {
      throw new OcError(e?.name === "TimeoutError" ? "timeout" : "network", e?.name === "TimeoutError" ? "Roblox did not answer in time. A write may still have run: check before retrying." : "Could not reach Roblox.");
    }
    // Retry throttles, and GET server errors, at most twice and only for short waits. Writes are never replayed after a 5xx.
    if (attempt < 2 && (res.status === 429 || (method === "GET" && !once && res.status >= 500))) {
      const ra = Number(res.headers.get("retry-after")), ms = Number.isFinite(ra) && ra > 0 ? ra * 1000 : 500 * 2 ** attempt;
      if (ms <= 5000) { await new Promise((r) => setTimeout(r, ms)); continue; }
    }
    const buf = Buffer.from(await res.arrayBuffer());
    let data = null;
    if (raw && res.ok) data = buf;
    else if (buf.length) { const t = buf.toString("utf8"); try { data = JSON.parse(t); } catch { data = t.slice(0, 2000); } }
    if (res.ok) return { status: res.status, data, headers: res.headers };
    const details = { status: res.status, data };
    if (res.status === 401) throw new OcError("key_rejected", `Roblox rejected key ${key.id}: ${data?.message || "expired, disabled, revoked, or this IP is not allowed."}`, details);
    if (res.status === 403) throw new OcError("missing_scope", scope
      ? `Key ${key.id} may lack ${scope}:${op}${target !== undefined ? ` on ${target}` : ""} (or the key's owner lacks access). Add it: ${scopeFix(key.id, scope, op, target)}`
      : `Key ${key.id} is not allowed to do this (missing scope or access).`, details);
    if (res.status === 429) throw new OcError("rate_limited", "Roblox throttled this key: wait about a minute, then retry.", details);
    throw new OcError("http_error", `Roblox answered ${res.status}.`, details);
  }
}
