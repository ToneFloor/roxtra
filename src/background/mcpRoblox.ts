// Standalone Roblox API action engine for ROXTRA's live MCP bridge.
import { loginMark } from "./accountSession";

export type Failure = { ok: false; error: string; code?: string; details?: unknown };
export type RpcResult = { ok: true; data: unknown } | Failure;

class BadUrlError extends Error {}

/** Only https roblox.com URLs, with no embedded credentials. */
export function isRobloxUrl(raw: string): URL | null {
  if (typeof raw !== "string" || !raw) return null;
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  const h = u.hostname;
  if (h !== "roblox.com" && !h.endsWith(".roblox.com")) return null;
  return u;
}

type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
export const bad = (error: string): Failure => ({ ok: false, code: "bad_request", error });

/** Robux amounts and percentages: a whole number 0 or above, else null (never 0 for a missing field). */
export const robux = (v: unknown): number | null => Number.isSafeInteger(v) && (v as number) >= 0 ? v as number : null;
/** A caller-supplied id for a URL path or query: letters, digits, _ and - only, so it can never change the path. Else null. */
export const pathId = (v: unknown): string | null => (typeof v === "string" && /^[\w-]{1,100}$/.test(v)) || posInt(v) ? String(v) : null;
/** Refuses conflicting targets: at most one of these arguments may be given. */
export const onlyOne = (p: Obj, ...keys: string[]): Failure | null => keys.filter((k) => p[k] !== undefined).length > 1 ? bad(`Give only one of ${keys.join(", ")}.`) : null;

export function posInt(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function clampLimit(v: unknown, def: number, max = 100): number {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.floor(v)
    : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Math.floor(Number(v)) : def;
  return Math.max(1, Math.min(max, n));
}

// ── Roblox HTTP helper ───────────────────────────────────────────────────────
const csrfTokens = new Map<string, string>();

function retryDelay(header: string | null, attempt: number) {
  const ms = header === null ? NaN : Number.isFinite(Number(header)) ? Number(header) * 1000 : Date.parse(header) - Date.now();
  return Math.max(0, Number.isFinite(ms) ? ms : 500 * 2 ** attempt) + Math.floor(Math.random() * 200);
}

export type RbxResponse = {
  status: number;
  ok: boolean;
  contentType: string | null;
  headerCsrf: string | null;
  challengeId: string | null;
  challengeType: string | null;
  challengeMetadata: string | null;
  retryAfter?: string;
  /** Set when a twoStepCode was given but Roblox refused it (or the challenge could not be continued). */
  twoStepError?: string;
  data: unknown;
};
/** body: JSON value, or FormData (sent as multipart). twoStepCode: answers a 2-step challenge on this request; never stored. */
export type RbxInit = { method?: string; body?: unknown; headers?: Record<string, string>; csrf?: boolean; twoStepCode?: string; timeoutMs?: number };

export async function rbxRequest(rawUrl: string, init: RbxInit, fetchImpl: typeof fetch): Promise<RbxResponse> {
  const url = isRobloxUrl(rawUrl);
  // "." and ".." segments would be folded into another path (encodeURIComponent leaves dots alone).
  if (!url || /\/(\.|%2e){1,2}([/\\?#]|$)/i.test(rawUrl)) throw new BadUrlError();
  const method = (init.method ?? "GET").toUpperCase();
  const wantCsrf = init.csrf ?? method !== "GET";
  // FormData goes as-is so fetch writes the multipart boundary.
  const bodyText = init.body === undefined ? undefined : init.body instanceof FormData ? init.body : JSON.stringify(init.body);

  const mark = wantCsrf ? await loginMark() : null;
  let token = mark ? csrfTokens.get(mark) : undefined, refreshed = false, retries = 0, solved: Record<string, string> | null = null, twoStepError: string | undefined;
  for (;;) {
    const headers: Record<string, string> = { accept: "application/json" };
    if (init.headers) for (const [k, v] of Object.entries(init.headers)) if (typeof v === "string") headers[k.toLowerCase()] = v;
    if (solved) Object.assign(headers, solved);
    if (typeof bodyText === "string" && !headers["content-type"]) headers["content-type"] = "application/json";
    if (token) headers["x-csrf-token"] = token;
    const res = await fetchImpl(url.toString(), {
      method, credentials: "include", cache: "no-store", redirect: "error", headers, body: bodyText, signal: AbortSignal.timeout(init.timeoutMs ?? 15_000),
    });
    const fresh = res.headers.get("x-csrf-token"), retryAfter = res.headers.get("retry-after");
    const challengeId = res.headers.get("rblx-challenge-id"), challengeType = res.headers.get("rblx-challenge-type");
    const text = await res.text();
    // One 2-step answer per request: verify the code, continue the challenge, then resend with the proof headers.
    if (res.status === 403 && challengeId && /twostep/i.test(challengeType ?? "") && init.twoStepCode && !solved && !twoStepError) {
      const r = await solveTwoStep(challengeId, res.headers.get("rblx-challenge-metadata"), init.twoStepCode, fetchImpl);
      if ("headers" in r) { solved = r.headers; continue; }
      twoStepError = r.error;
    }
    if (!challengeId && !challengeType) {
      if (wantCsrf && res.status === 403 && fresh && !refreshed) {
        refreshed = true;
        token = fresh;
        if (mark) {
          csrfTokens.set(mark, fresh);
          if (csrfTokens.size > 12) csrfTokens.delete(csrfTokens.keys().next().value!);
        }
        continue;
      }
      // A 5xx after a purchase or other mutation has an unknown outcome. Never replay it.
      if (retries < 2 && (res.status === 429 || (method === "GET" && res.status >= 500))) {
        const ms = retryDelay(retryAfter, retries++);
        if (ms <= 5200) {
          await new Promise((resolve) => setTimeout(resolve, ms));
          continue;
        }
      }
    }
    let data: unknown = null;
    if (text) { try { data = JSON.parse(text); } catch { data = text; } }
    return {
      status: res.status, ok: res.ok, contentType: res.headers.get("content-type"), headerCsrf: fresh,
      challengeId, challengeType, challengeMetadata: res.headers.get("rblx-challenge-metadata"),
      ...(retryAfter ? { retryAfter } : {}), ...(twoStepError ? { twoStepError } : {}), data,
    };
  }
}

// Roblox generic challenge, 2-step type: verify the authenticator code against the inner 2SV challenge, then continue the outer one.
// shortcut: authenticator-app codes only; email and SMS codes need a send-code step first. Add it if the owner switches methods.
async function solveTwoStep(challengeId: string, metaB64: string | null, code: string, fetchImpl: typeof fetch): Promise<{ headers: Record<string, string> } | { error: string }> {
  if (!/^\d{6}$/.test(code)) return { error: "twoStepCode must be the 6-digit code from the authenticator app." };
  let meta: Obj;
  try { const m = JSON.parse(atob(metaB64 ?? "")); if (!isObj(m)) throw new Error(); meta = m; } catch { return { error: "Roblox sent a 2-step challenge ROXTRA cannot read." }; }
  const userId = posInt(meta.userId), inner = typeof meta.challengeId === "string" ? meta.challengeId : "";
  if (!userId || !inner) return { error: "Roblox sent a 2-step challenge ROXTRA cannot read." };
  const v = await rbxRequest(`https://twostepverification.roblox.com/v1/users/${userId}/challenges/authenticator/verify`,
    { method: "POST", body: { challengeId: inner, actionType: meta.actionType, code } }, fetchImpl);
  const verificationToken = v.ok && isObj(v.data) && typeof v.data.verificationToken === "string" ? v.data.verificationToken : "";
  if (!verificationToken) return { error: "Roblox refused the 2-step code (wrong or expired)." };
  const proof = JSON.stringify({ verificationToken, rememberDevice: false, challengeId: inner, actionType: meta.actionType });
  const c = await rbxRequest("https://apis.roblox.com/challenge/v1/continue",
    { method: "POST", body: { challengeId, challengeType: "twostepverification", challengeMetadata: proof } }, fetchImpl);
  if (!c.ok) return { error: `Roblox did not accept the 2-step verification (${c.status}).` };
  return { headers: { "rblx-challenge-id": challengeId, "rblx-challenge-type": "twostepverification", "rblx-challenge-metadata": btoa(proof) } };
}

/** A challenge answer: 2-step (retry with twoStepCode), a refused code, a captcha (never solvable remotely) or another type. */
export function challengeOf(r: RbxResponse): Failure | null {
  const details = { status: r.status, challengeId: r.challengeId, challengeType: r.challengeType, challengeMetadata: r.challengeMetadata, data: r.data };
  if (r.twoStepError) return { ok: false, code: "two_step_failed", error: `${r.twoStepError} Ask the user for a fresh code and retry.`, details };
  if (r.status === 403 && (r.challengeId || r.challengeType)) {
    const type = r.challengeType ?? "";
    if (/twostep|2step/i.test(type)) return { ok: false, code: "challenge", error: "Roblox wants 2-Step Verification for this action. If this tool takes twoStepCode, ask the user for the 6-digit code from their authenticator app and call again with it. Otherwise the user does this action on roblox.com.", details };
    if (/captcha/i.test(type)) return { ok: false, code: "captcha", error: "Roblox wants a captcha for this action. It cannot be solved remotely: the user must do it on roblox.com.", details };
    return { ok: false, code: "challenge", error: `Roblox requires a verification challenge (${type || "unknown type"}) for this action.`, details };
  }
  // Older endpoints answer a captcha in the body instead of the challenge headers.
  if ((r.status === 403 || r.status === 429) && /captcha/i.test(typeof r.data === "string" ? r.data : JSON.stringify(r.data ?? ""))) {
    return { ok: false, code: "captcha", error: "Roblox wants a captcha for this action. It cannot be solved remotely: the user must do it on roblox.com.", details };
  }
  return null;
}

export const httpError = (r: RbxResponse, extra: Obj = {}): Failure => ({
  ok: false, code: "http_error", error: `Roblox answered ${r.status}.`, details: { status: r.status, data: r.data, ...(r.retryAfter ? { retryAfter: r.retryAfter } : {}), ...extra },
});
// ── Shared helpers for the full-control tools (mcpCreate/Experience/Ops/Economy/Social) ──────────────────────
/** Multipart request. Field values: string, Blob (sent as `name`), [Blob, filename], or any other value as JSON text. */
export function rbxMultipart(url: string, fields: Record<string, unknown>, fetchImpl: typeof fetch, init: Omit<RbxInit, "body"> = {}): Promise<RbxResponse> {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined) continue;
    if (Array.isArray(v) && v[0] instanceof Blob) fd.append(k, v[0], String(v[1]));
    else if (v instanceof Blob) fd.append(k, v, k);
    else fd.append(k, typeof v === "string" ? v : JSON.stringify(v));
  }
  // Up to 20 MB: more than the default 15 s, but under the bridge's 105 s deadline.
  return rbxRequest(url, { method: "POST", timeoutMs: 85_000, ...init, body: fd }, fetchImpl);
}

// Files arrive from the local helper in chunks (op file.chunk, 512 KiB each) and are taken once by the op that uploads them.
export const LOGIN_CHANGED: Failure = { ok: false, code: "login_changed", error: "The browser login changed while the file was being sent. Nothing was uploaded. Check the active account and call again." };
const FILE_CHUNK = 512 * 1024, FILE_MAX_CHUNKS = 40, STAGE_TTL = 10 * 60_000, STAGE_FILES = 4;
const staged = new Map<string, { parts: Uint8Array[]; count: number; got: number; at: number; login?: string | null }>();
/** Frees a staged file that no op will take (failed transfer, or the op ended without it). */
export const dropFile = (d: unknown) => { if (isObj(d) && typeof d.fileId === "string") staged.delete(d.fileId); };
/** The login mark a staged file arrived under; undefined when it is not staged. */
export const stagedLogin = (d: unknown) => isObj(d) && typeof d.fileId === "string" ? staged.get(d.fileId)?.login : undefined;
export function stageChunk(p: unknown, login?: string | null): RpcResult {
  if (!isObj(p) || typeof p.fileId !== "string" || !/^[0-9a-f]{24}$/.test(p.fileId) || typeof p.data !== "string"
    || !Number.isSafeInteger(p.count) || (p.count as number) < 1 || (p.count as number) > FILE_MAX_CHUNKS
    || !Number.isSafeInteger(p.index) || (p.index as number) < 0 || (p.index as number) >= (p.count as number)) return bad("Bad file chunk.");
  const now = Date.now();
  for (const [k, e] of staged) if (now - e.at > STAGE_TTL) staged.delete(k);
  let e = staged.get(p.fileId);
  if (!e) {
    if (staged.size >= STAGE_FILES) return { ok: false, code: "busy", error: "Too many file uploads are waiting. Retry in a minute." };
    e = { parts: new Array(p.count as number), count: p.count as number, got: 0, at: now, login };
    staged.set(p.fileId, e);
  }
  if (e.count !== p.count) return bad("Bad file chunk.");
  if (e.login !== login) { staged.delete(p.fileId); return LOGIN_CHANGED; }
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(p.data), (c) => c.charCodeAt(0)); } catch { return bad("Bad file chunk."); }
  if (bytes.length > FILE_CHUNK) return bad("Bad file chunk.");
  if (!e.parts[p.index as number]) e.got++;
  e.parts[p.index as number] = bytes;
  e.at = now;
  return { ok: true, data: { received: e.got, count: e.count } };
}
export type StagedFile = { blob: Blob; name: string; mime: string; size: number; sha256: string; width?: number; height?: number };
/** The staged file named by a descriptor {fileId, name, mime, size, sha256}; checks it arrived whole and unchanged. */
export async function takeFile(d: unknown): Promise<StagedFile | Failure> {
  if (!isObj(d) || typeof d.fileId !== "string" || typeof d.sha256 !== "string" || !Number.isSafeInteger(d.size)) return bad("file must be a local file path.");
  const e = staged.get(d.fileId);
  staged.delete(d.fileId);
  if (!e || e.got !== e.count) return { ok: false, code: "bad_file", error: "The file did not reach the browser whole. Retry the call." };
  const blob = new Blob(e.parts as BlobPart[], { type: typeof d.mime === "string" ? d.mime : "application/octet-stream" });
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()))].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (blob.size !== d.size || hash !== d.sha256) return { ok: false, code: "bad_file", error: "The file changed on the way to the browser. Retry the call." };
  return { blob, name: typeof d.name === "string" ? d.name : "file", mime: blob.type, size: blob.size, sha256: hash,
    ...(posInt(d.width) && posInt(d.height) ? { width: d.width as number, height: d.height as number } : {}) };
}

// Long jobs (uploads, publishes, bundles): a record per job so status checks, retries and dedupe survive the call.
// Never put a twoStepCode, cookie or key secret in a job.
export type Job = { id: string; kind: string; at: number; /** when a spend was last sent; `at` stays the first try, which the re-reads compare with */ sent?: number; state: string; creator?: string; fileHash?: string; quote?: unknown; token?: string; ids?: Obj };
const JOBS_KEY = "mcp.jobs", JOB_TTL = 7 * 86_400_000, JOB_MAX = 200;
async function readJobs(): Promise<Record<string, Job>> {
  const v = (await chrome.storage.local.get(JOBS_KEY))?.[JOBS_KEY];
  return isObj(v) ? v as Record<string, Job> : {};
}
export async function getJob(id: string): Promise<Job | null> { return (await readJobs())[id] ?? null; }
export async function findJob(match: (j: Job) => boolean): Promise<Job | null> {
  return Object.values(await readJobs()).filter(match).sort((a, b) => b.at - a.at)[0] ?? null;
}
const isOpen = (j: Job) => j.state === "sending" || j.state === "unknown";
/** Creates or updates a job (merging fields); returns it. Prunes jobs older than 7 days and keeps the newest 200. */
export async function saveJob(j: Partial<Job> & { kind: string; state: string }): Promise<Job> {
  const all = await readJobs(), now = Date.now();
  const id = j.id ?? crypto.randomUUID();
  const job: Job = { ...all[id], ...j, id, at: all[id]?.at ?? now };
  all[id] = job;
  // Unresolved spends outlive the 7 days and the cap: forgetting one would allow a second charge.
  const keep = Object.values(all).filter((x) => isOpen(x) || now - x.at < JOB_TTL).sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || b.at - a.at).slice(0, JOB_MAX);
  await chrome.storage.local.set({ [JOBS_KEY]: Object.fromEntries(keep.map((x) => [x.id, x])) });
  return job;
}

// ── One rule for every call that spends, pays out or cashes out ──────────────────────────────────────────────
// The job is saved before the request, under user + action + target (never price, listing or payload order). With no clear answer
// the same spend is refused until a live re-read proves it went through, or the caller passes force:true after checking.
/** target: what is bought, paid or changed. check: what the caller must look at before force:true. */
export type Spend = { uid: number; kind: string; target: string; check: string; quote?: unknown; ids?: Obj };
const openSpend = (s: Spend) => findJob((j) => j.kind === s.kind && j.creator === `user:${s.uid}` && j.ids?.target === s.target && isOpen(j));
const unresolved = (s: Spend, jobId: string, details: Obj = {}): Failure => ({
  ok: false, code: "unknown_outcome", details: { jobId, ...details },
  error: `Roblox gave no clear answer, so this may already have gone through. Check first: ${s.check} Until then the same call is refused. Only if it did not go through, repeat it with force:true: sending it twice can charge twice.`,
});
/** Run before any guard. Null = nothing is open (or force). Otherwise the reply: settled by a live re-read (settle returns proof), or refused. */
export async function priorSpend(s: Spend, p: Obj, settle?: (job: Job) => Promise<Obj | null>): Promise<RpcResult | null> {
  const job = await openSpend(s);
  if (!job) return null;
  const proof = settle ? await settle(job) : null;
  if (proof) {
    if (p.dryRun !== true) await saveJob({ ...job, state: "done" });
    return { ok: true, data: { reconciled: true, jobId: job.id, note: "An earlier call like this had no clear answer, and a re-read shows that it did go through. Nothing new was sent now. Call again only if you want another one on top.", ...proof } };
  }
  return p.force === true ? null : unresolved(s, job.id);
}
/** What an answer means: done, unknown, pending (accepted but not finished: stays open), or a Failure for a clear refusal. */
export type Verdict = "done" | "unknown" | "pending" | Failure;
export const byStatus = (r: RbxResponse): Verdict => r.ok ? "done" : r.status >= 500 || r.status === 408 ? "unknown" : challengeOf(r) ?? httpError(r);
/** Saves the job, sends once, settles the job from the answer. post gets the idempotency token (the same one again after force). */
export async function spend(s: Spend, p: Obj, post: (token: string) => Promise<RbxResponse>, verdict: (r: RbxResponse) => Verdict = byStatus): Promise<{ ok: true; r: RbxResponse; jobId: string; pending: boolean } | Failure> {
  const open = await openSpend(s);
  if (open && p.force !== true) return unresolved(s, open.id);
  const job = await saveJob({ ...(open ? { id: open.id } : {}), kind: s.kind, creator: `user:${s.uid}`, state: "sending", sent: Date.now(), token: open?.token ?? crypto.randomUUID(), quote: s.quote, ids: { ...s.ids, target: s.target } });
  // A refused or unsent resend says nothing about the first try: that one stays open.
  const end = (state: string) => saveJob({ ...job, state: state === "failed" && open ? "unknown" : state });
  let r: RbxResponse;
  try { r = await post(job.token!); } catch (e) {
    if (e instanceof Error && e.name === "NotSentError" || e instanceof BadUrlError) { await end("failed"); return requestError(e); }
    await end("unknown");
    return unresolved(s, job.id, { cause: requestError(e).code });
  }
  const v = verdict(r);
  if (v === "unknown") { await end("unknown"); return unresolved(s, job.id, { status: r.status }); }
  if (typeof v === "object") { await end("failed"); return { ...v, details: { ...(isObj(v.details) ? v.details : {}), jobId: job.id } }; }
  await end(v === "done" ? "done" : "unknown");
  return { ok: true, r, jobId: job.id, pending: v === "pending" };
}

// Price guards: validation, not approval. Nothing is spent or changed when one refuses.
/** Refuses unless the live price or fee equals the one the chat expects to pay or set. A dry run may leave the expected one out: it is the quote. */
export function priceGuard(live: unknown, expected: unknown, what = "price", dryRun?: unknown): Failure | null {
  if (dryRun === true && expected === undefined) expected = live ?? 0;
  else if (robux(expected) === null) return bad(`Pass the expected ${what} in Robux (read it with the quote action or dryRun:true first).`);
  if (robux(live) === null) return { ok: false, code: "price_unknown", error: `Could not read the live ${what}. Nothing was spent or changed.` };
  return live === expected ? null : { ok: false, code: "price_changed", error: `The live ${what} is ${live} Robux, not the expected ${expected}. Nothing was spent or changed.`, details: { live, expected } };
}
/** Refuses a price below Roblox's floor (Roblox would raise it on its own), or when the floor cannot be read. */
export function floorGuard(price: number, floor: unknown): Failure | null {
  if (robux(floor) === null) return { ok: false, code: "price_unknown", error: "Could not read Roblox's price floor. Nothing was changed." };
  return price < (floor as number)
    ? { ok: false, code: "price_floor", error: `${price} Robux is below Roblox's price floor of ${floor} for this item; Roblox would change the price. Nothing was changed.`, details: { price, floor } }
    : null;
}

// ── permissions helpers ──────────────────────────────────────────────────────
const leafOf = (k: string) => { const i = k.lastIndexOf("."); return i >= 0 ? k.slice(i + 1) : k; };

/** Accepts nested { groupXPermissions: { key: bool } }, dotted { "groupXPermissions.key": bool } and flat { key: bool }. */
function flattenPermsInput(input: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  const walk = (v: unknown) => {
    if (!isObj(v)) return;
    for (const [k, val] of Object.entries(v)) {
      if (typeof val === "boolean") out[leafOf(k)] = val;
      else if (isObj(val)) walk(val);
    }
  };
  walk(input);
  return out;
}

/** Every boolean leaf permission key found in a permissions response, all set to true. */
function discoverPerms(resp: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  let sawPermissions = false;
  const walkPerms = (v: unknown) => {
    if (!isObj(v)) return;
    for (const [k, val] of Object.entries(v)) {
      if (typeof val === "boolean") out[leafOf(k)] = true;
      else if (isObj(val)) walkPerms(val);
    }
  };
  const visit = (v: unknown) => {
    if (Array.isArray(v)) { for (const item of v) visit(item); return; }
    if (!isObj(v)) return;
    if (isObj(v.permissions)) { sawPermissions = true; walkPerms(v.permissions); }
    for (const [k, val] of Object.entries(v)) {
      if (k === "permissions") continue;
      if (Array.isArray(val) || isObj(val)) visit(val);
    }
  };
  visit(resp);
  if (!sawPermissions) walkPerms(resp);
  return out;
}

const RBX_GROUPS = "https://groups.roblox.com/v1/groups";

// Groups v1 Create/UpdateRoleSetRequest.isPrivate. The role response omits false.
function visibilityError(role: unknown, hidden: unknown): RpcResult | null {
  if (hidden === undefined || (isObj(role) && posInt(role.id) && (role.isPrivate ?? false) === hidden)) return null;
  return { ok: false, code: "visibility_mismatch", error: "Roblox accepted the write but did not confirm role visibility. Check the role before retrying.", details: { role } };
}

const MAX_PAGES = 20;
async function pages(url: string, fetchImpl: typeof fetch): Promise<RbxResponse> {
  const next = new URL(url), seen = new Set<string>(), rows: unknown[] = [];
  for (;;) {
    const cursor = next.searchParams.get("cursor") ?? "";
    if (seen.has(cursor) || seen.size === MAX_PAGES) throw new Error("Repeated cursor or more than 20 pages. Request individual pages.");
    seen.add(cursor);
    const res = await rbxRequest(next.href, {}, fetchImpl);
    if (!res.ok) return res;
    const page = res.data;
    if (!isObj(page) || !Array.isArray(page.data) || page.data.length > 100 ||
        (page.nextPageCursor != null && typeof page.nextPageCursor !== "string")) throw new Error("Unexpected Roblox page.");
    rows.push(...page.data);
    if (!page.nextPageCursor) return { ...res, data: { data: rows, nextPageCursor: null } };
    next.searchParams.set("cursor", page.nextPageCursor);
  }
}

function select(data: unknown, fields: unknown) {
  if (!Array.isArray(fields)) return data;
  const pick = (row: unknown) => isObj(row) ? Object.fromEntries(fields.filter(k => Object.hasOwn(row, k)).map(k => [k, row[k]])) : row;
  return Array.isArray(data) ? data.map(pick) : isObj(data) && Array.isArray(data.data)
    ? { ...data, data: data.data.map(pick) } : pick(data);
}

function memberIds(data: unknown, requests: boolean, excludeOwner = false) {
  if (!isObj(data) || !Array.isArray(data.data)) throw new Error("Missing member list.");
  const ids = new Set<number>();
  for (const row of data.data) {
    const user = requests ? row?.requester : row?.user ?? row;
    if (!Number.isSafeInteger(user?.userId) || user.userId <= 0) throw new Error("Missing member id.");
    if (excludeOwner) {
      if (!Number.isInteger(row.role?.rank)) throw new Error("Cannot identify the owner on this page.");
      if (row.role.rank === 255) continue;
    }
    ids.add(user.userId);
  }
  return [...ids];
}

// Take a snapshot before accepting anything. Writes change the collection behind the cursor.
async function changeMembers(groupId: number, ids: number[], fetchImpl: typeof fetch, roleId?: number): Promise<RpcResult> {
  const base = `${RBX_GROUPS}/${groupId}`, size = roleId ? 1 : 100;
  for (let i = 0; i < ids.length; i += size) {
    const chunk = ids.slice(i, i + size);
    const progress = () => ({ completed: ids.slice(0, i), attempted: chunk, remaining: ids.length - i - chunk.length });
    try {
      const res = roleId
        ? await rbxRequest(`${base}/users/${chunk[0]}`, { method: "PATCH", body: { roleId } }, fetchImpl)
        : await rbxRequest(base + "/join-requests", { method: "POST", body: { UserIds: chunk } }, fetchImpl);
      if (!res.ok) {
        const failure = challengeOf(res) ?? httpError(res);
        return { ...failure, details: { ...progress(), ...(isObj(failure.details) ? failure.details : {}) } };
      }
    } catch (e) {
      if (e instanceof Error && e.name === "NotSentError") {
        return { ...requestError(e), details: { completed: ids.slice(0, i), attempted: [], remaining: ids.length - i } };
      }
      return { ...requestError(e), details: progress() };
    }
  }
  return { ok: true, data: { groupId, roleId, count: ids.length } };
}

export function requestError(e: unknown): Failure {
  if (e instanceof Error && (e.name === "AbortError" || e.name === "NotSentError")) return { ok: false, code: "aborted", error: e.message };
  if (e instanceof Error && e.name === "TimeoutError") return { ok: false, code: "timeout", error: "Roblox timed out. Check write status before retrying." };
  if (e instanceof BadUrlError) return { ok: false, code: "bad_url", error: "Only https://roblox.com URLs are allowed." };
  return { ok: false, code: "error", error: e instanceof Error ? e.message : "Roblox request failed." };
}

export async function handleRobloxRpc(op: string, params: Record<string, unknown>, fetchImpl: typeof fetch = fetch): Promise<RpcResult> {
  const p: Obj = isObj(params) ? params : {};
  try {
    if (p.hidden !== undefined && typeof p.hidden !== "boolean") return bad("hidden must be a boolean.");
    if (p.fields !== undefined && (!Array.isArray(p.fields) || !p.fields.length || p.fields.some(k => typeof k !== "string" || !k))) return bad("fields must list property names.");
    switch (op) {
      case "roblox.fetch": {
        const rawUrl = typeof p.url === "string" ? p.url : "";
        if (!isRobloxUrl(rawUrl)) return { ok: false, code: "bad_url", error: "Only https://roblox.com URLs are allowed." };
        const method = typeof p.method === "string" ? p.method.toUpperCase() : "GET";
        if (!["GET", "POST", "PATCH", "PUT", "DELETE"].includes(method)) return bad("Method not allowed.");
        const headers: Record<string, string> = {};
        if (isObj(p.headers)) for (const [k, v] of Object.entries(p.headers)) if (typeof v === "string") headers[k] = v;
        const body = "body" in p && p.body !== undefined ? p.body : undefined;
        const csrf = typeof p.csrf === "boolean" ? p.csrf : undefined;
        if (p.all === true && (method !== "GET" || body !== undefined || p.headers || csrf)) return bad("all needs a plain GET.");
        const res = p.all === true ? await pages(rawUrl, fetchImpl) : await rbxRequest(rawUrl, { method, body, headers, csrf }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        return {
          ok: true,
          data: {
            status: res.status, ok: res.ok,
            headers: {
              contentType: res.contentType, csrfToken: res.headerCsrf, challengeId: res.challengeId,
              challengeType: res.challengeType, challengeMetadata: res.challengeMetadata,
            },
            data: res.ok ? select(res.data, p.fields) : res.data,
          },
        };
      }

      case "group.info": {
        const groupId = posInt(p.groupId);
        if (!groupId) return bad("groupId must be a positive integer.");
        const base = `${RBX_GROUPS}/${groupId}`;
        const fields = Array.isArray(p.fields) ? p.fields : null;
        const wants = (key: string) => !fields || fields.includes(key);
        const reads = await Promise.allSettled([
          wants("group") ? rbxRequest(base, {}, fetchImpl) : null,
          wants("membership") ? rbxRequest(base + "/membership", {}, fetchImpl) : null,
          wants("roles") ? rbxRequest(base + "/roles", {}, fetchImpl) : null,
          p.includePermissions !== false && (wants("rolePermissions") || wants("permissionsError"))
            ? rbxRequest(base + "/roles/permissions", {}, fetchImpl) : null,
        ] as const);
        // Finish every read before releasing the account queue, even when one times out.
        const [group, membership, roles, perm] = reads.map(r => {
          if (r.status === "rejected") throw r.reason;
          return r.value;
        });
        for (const r of [group, membership, roles]) if (r && !r.ok) return challengeOf(r) ?? httpError(r);
        if (perm && !perm.ok) {
          const ch = challengeOf(perm); if (ch) return ch;
        }
        const rolePermissions = perm?.ok ? perm.data : null;
        const permissionsError = perm && !perm.ok ? `Roblox answered ${perm.status}.` : undefined;
        return {
          ok: true,
          data: select({ groupId, group: group?.data, membership: membership?.data, roles: roles?.data, rolePermissions, ...(permissionsError ? { permissionsError } : {}) }, p.fields),
        };
      }

      case "group.join": {
        const groupId = posInt(p.groupId);
        if (!groupId) return bad("groupId must be a positive integer.");
        const res = await rbxRequest(`${RBX_GROUPS}/${groupId}/users`, { method: "POST", body: {} }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        // A successful submission can still need group approval.
        return { ok: true, data: { groupId, submitted: true, status: res.status, data: res.data } };
      }

      case "group.members": {
        const groupId = posInt(p.groupId);
        if (!groupId) return bad("groupId must be a positive integer.");
        const kind = typeof p.kind === "string" ? p.kind : "members";
        const limit = clampLimit(p.limit, 100);
        const cursorQ = typeof p.cursor === "string" && p.cursor ? `&cursor=${encodeURIComponent(p.cursor)}` : "";
        let url: string;
        if (kind === "joinRequests") {
          url = `${RBX_GROUPS}/${groupId}/join-requests?limit=${limit}&sortOrder=Desc${cursorQ}`;
        } else if (p.roleId !== undefined && p.roleId !== null) {
          const roleId = posInt(p.roleId);
          if (!roleId) return bad("roleId must be a positive integer.");
          url = `${RBX_GROUPS}/${groupId}/roles/${roleId}/users?limit=${limit}&sortOrder=Asc${cursorQ}`;
        } else {
          url = `${RBX_GROUPS}/${groupId}/users?limit=${limit}&sortOrder=Asc${cursorQ}`;
        }
        if (p.excludeOwner && (!p.compact || p.roleId || kind !== "members")) return bad("excludeOwner needs compact members without a role filter.");
        const res = p.all === true ? await pages(url, fetchImpl) : await rbxRequest(url, {}, fetchImpl);
        if (!res.ok) return challengeOf(res) ?? httpError(res);
        if (p.compact === true && isObj(res.data)) return { ok: true, data: {
          userIds: memberIds(res.data, kind === "joinRequests", p.excludeOwner === true), nextPageCursor: res.data.nextPageCursor ?? null,
        } };
        return { ok: true, data: select(res.data, p.fields) };
      }

      case "group.acceptJoin": {
        const groupId = posInt(p.groupId); const userId = posInt(p.userId);
        if (p.all === true) {
          if (!groupId || p.userId !== undefined) return bad("Give groupId and either userId or all.");
          const res = await pages(`${RBX_GROUPS}/${groupId}/join-requests?limit=100&sortOrder=Desc`, fetchImpl);
          if (!res.ok) return challengeOf(res) ?? httpError(res);
          return await changeMembers(groupId, memberIds(res.data, true), fetchImpl);
        }
        if (!groupId || !userId) return bad("groupId and userId must be positive integers.");
        const res = await rbxRequest(`${RBX_GROUPS}/${groupId}/join-requests/users/${userId}`, { method: "POST", body: {} }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        return { ok: true, data: res.data };
      }

      case "group.createRole": {
        const groupId = posInt(p.groupId);
        if (!groupId) return bad("groupId must be a positive integer.");
        const name = typeof p.name === "string" ? p.name : "";
        if (!name.trim()) return bad("name is required.");
        const rank = typeof p.rank === "number" ? p.rank : typeof p.rank === "string" && p.rank.trim() !== "" ? Number(p.rank) : NaN;
        if (!Number.isInteger(rank) || rank < 1 || rank > 254) return bad("rank must be an integer between 1 and 254.");
        const description = typeof p.description === "string" ? p.description : "";
        const body = { name, description, rank, usingGroupFunds: p.usingGroupFunds === true, isPrivate: p.hidden };
        const res = await rbxRequest(`${RBX_GROUPS}/${groupId}/rolesets/create`, { method: "POST", body }, fetchImpl);
        if (!res.ok) return challengeOf(res) ?? httpError(res);
        const mismatch = visibilityError(res.data, p.hidden);
        if (mismatch) return mismatch;
        return { ok: true, data: { role: res.data, ...(p.hidden === true ? { hiddenApplied: true, hiddenStatus: res.status } : {}) } };
      }

      case "group.updateRole": {
        const groupId = posInt(p.groupId); const roleId = posInt(p.roleId);
        if (!groupId || !roleId) return bad("groupId and roleId must be positive integers.");
        const body: Obj = {};
        if (p.name !== undefined) body.name = p.name;
        if (p.description !== undefined) body.description = p.description;
        if (p.rank !== undefined) body.rank = p.rank;
        if (p.hidden !== undefined) body.isPrivate = p.hidden;
        const res = await rbxRequest(`${RBX_GROUPS}/${groupId}/rolesets/${roleId}`, { method: "PATCH", body }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        return visibilityError(res.data, p.hidden) ?? { ok: true, data: res.data };
      }

      case "group.setRolePermissions": {
        const groupId = posInt(p.groupId); const roleId = posInt(p.roleId);
        if (!groupId || !roleId) return bad("groupId and roleId must be positive integers.");
        const flatPerms: Record<string, boolean> = {};
        const skippedKeys: string[] = [];
        if (p.grantAll === true) {
          const all = await rbxRequest(`${RBX_GROUPS}/${groupId}/roles/permissions`, {}, fetchImpl);
          const challenge = challengeOf(all); if (challenge) return challenge;
          if (all.ok) Object.assign(flatPerms, discoverPerms(all.data));
          if (!Object.keys(flatPerms).length) {
            const one = await rbxRequest(`${RBX_GROUPS}/${groupId}/roles/${roleId}/permissions`, {}, fetchImpl);
            if (!one.ok) return challengeOf(one) ?? httpError(one);
            Object.assign(flatPerms, discoverPerms(one.data));
          }
          // Legacy fields still appear on GET, but Roblox rejects them on PATCH.
          for (const k of ["manageClan", "advertiseGroup", "addGroupPlaces"]) if (k in flatPerms) {
            delete flatPerms[k];
            skippedKeys.push(k);
          }
          if (!Object.keys(flatPerms).length) return bad("Roblox returned no writable permission names.");
        }
        Object.assign(flatPerms, flattenPermsInput(p.permissions));
        if (!Object.keys(flatPerms).length) return bad("Give permissions or grantAll.");
        const res = await rbxRequest(`${RBX_GROUPS}/${groupId}/roles/${roleId}/permissions`, { method: "PATCH", body: { permissions: flatPerms } }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res, { attemptedKeys: Object.keys(flatPerms) });
        const latest = await rbxRequest(`${RBX_GROUPS}/${groupId}/roles/${roleId}/permissions`, {}, fetchImpl);
        if (!latest.ok) return challengeOf(latest) ?? httpError(latest, { writeAccepted: true });
        const actual = flattenPermsInput(isObj(latest.data) ? latest.data.permissions ?? latest.data : null);
        const byName = new Map(Object.entries(actual).map(([name, value]) => [name.toLowerCase(), value]));
        const unconfirmed = Object.keys(flatPerms).filter(k => byName.get(k.toLowerCase()) !== flatPerms[k]);
        if (unconfirmed.length) return { ok: false, code: "permissions_mismatch", error: "Roblox accepted the write but did not confirm every permission.",
          details: { groupId, roleId, unconfirmed, skippedKeys, permissions: latest.data } };
        return { ok: true, data: { groupId, roleId, updatedKeys: Object.keys(flatPerms), skippedKeys, permissions: latest.data } };
      }

      case "group.setMemberRole": {
        const groupId = posInt(p.groupId); const userId = posInt(p.userId); const roleId = posInt(p.roleId);
        if (p.userIds !== undefined) {
          if (!groupId || !roleId || p.userId !== undefined || !Array.isArray(p.userIds) || !p.userIds.length ||
              p.userIds.length > 2000 || p.userIds.some(id => !Number.isSafeInteger(id) || id <= 0))
            return bad("Give groupId, roleId and either userId or 1-2000 positive integer userIds.");
          return await changeMembers(groupId, [...new Set<number>(p.userIds)], fetchImpl, roleId);
        }
        if (!groupId || !userId || !roleId) return bad("groupId, userId and roleId must be positive integers.");
        const res = await rbxRequest(`${RBX_GROUPS}/${groupId}/users/${userId}`, { method: "PATCH", body: { roleId } }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        return { ok: true, data: res.data };
      }

      case "group.exile": {
        const groupId = posInt(p.groupId); const userId = posInt(p.userId);
        if (!groupId || !userId) return bad("groupId and userId must be positive integers.");
        const res = await rbxRequest(`${RBX_GROUPS}/${groupId}/users/${userId}`, { method: "DELETE" }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        return { ok: true, data: { groupId, userId, exiled: true } };
      }

      default:
        return { ok: false, code: "unknown_op", error: "Unknown MCP operation." };
    }
  } catch (e) {
    return requestError(e);
  }
}
