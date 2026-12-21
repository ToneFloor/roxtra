// Open Cloud API keys. The new key's secret goes to the helper, which saves it before the chat sees the answer without it.
import type { Fetch } from "../../worker/roblox";
import { clampLimit, isObj, type Obj } from "../../worker/value";
import { get, stop, str, wrong } from "../kit";
import { keyOwner, rowsOf } from "./shared";

const AUTH = "https://apis.roblox.com/cloud-authentication/v1";
type Scope = { scopeType: string; targetParts: string[]; operations: string[]; allowAllOperations: boolean };
const words = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string" && x.trim() !== "");
function scope(v: unknown): Scope | null {
  if (!isObj(v) || !str(v.scopeType).trim() || !words(v.targetParts) || !v.targetParts.length || !words(v.operations)) return null;
  return { scopeType: str(v.scopeType).trim(), targetParts: v.targetParts, operations: [...new Set(v.operations)], allowAllOperations: v.allowAllOperations === true };
}
const readable = (v: unknown): v is unknown[] => Array.isArray(v) && v.every(scope);
const given = (v: unknown): unknown[] => readable(v) ? v : wrong("Each scope needs a type, explicit targets and operations.");
/** The same type and targets become one scope with the operations of both. */
function merge(all: Scope[]): Scope[] {
  const by = new Map<string, Scope>();
  for (const s of all) {
    const key = [s.scopeType, ...s.targetParts].join("\0"), was = by.get(key);
    by.set(key, was ? { ...was, operations: [...new Set([...was.operations, ...s.operations])], allowAllOperations: was.allowAllOperations || s.allowAllOperations } : s);
  }
  return [...by.values()];
}

/** Null: Roblox did not send a key. */
function infoOf(d: unknown): Obj | null {
  if (!isObj(d)) return null;
  return isObj(d.cloudAuthInfo) ? d.cloudAuthInfo : "id" in d || "cloudAuthUserConfiguredProperties" in d ? d : null;
}
const propsOf = (key: Obj): Obj => isObj(key.cloudAuthUserConfiguredProperties) ? key.cloudAuthUserConfiguredProperties : {};
const OWNER: Readonly<Record<string, string>> = { OWNER_TYPE_GROUP: "Group", OWNER_TYPE_USER: "User" };
function short(key: Obj): Obj {
  const props = propsOf(key), scopes = Array.isArray(props.scopes) ? props.scopes.map(scope).filter((s) => s !== null) : [], problems = Array.isArray(key.cloudAuthBadStatus) ? key.cloudAuthBadStatus.filter((x) => typeof x === "string") : [];
  return {
    id: String(key.id ?? ""), name: str(props.name), owner: { type: OWNER[str(key.ownerType)] ?? (str(key.ownerType) || "User"), id: key.ownerId ?? null }, enabled: props.isEnabled !== false,
    scopeCount: scopes.length, operationCount: scopes.reduce((n, s) => n + s.operations.length, 0), secretPreview: str(key.apikeySecretPreview), lastUsed: str(key.lastAccessedTime) || null,
    ...(str(props.expirationTime) ? { expirationTime: props.expirationTime } : {}), ...(problems.length ? { badStatus: problems } : {}),
  };
}
const idOf = (p: Obj): string => str(p.apiKeyId).trim() || wrong("apiKeyId is required.");
const one = (id: string): string => `${AUTH}/apiKey/${encodeURIComponent(id)}`;

/** The addresses a key may be used from, by either of its two names. A list that cannot be read must not become "from everywhere". */
function addresses(p: Obj): string[] | undefined {
  const v = p.allowedCidrs ?? p.allowedIps;
  return v === undefined ? undefined : words(v) ? v : wrong("allowedCidrs must be a list of addresses like 1.2.3.4/32.");
}
function enabled(p: Obj): boolean | undefined {
  const v = p.isEnabled ?? p.enabled;
  return v === undefined || typeof v === "boolean" ? v : wrong("enabled must be true or false.");
}

async function scopes(p: Obj, f: Fetch) {
  const groupId = await keyOwner(p, f), d = await get(`${AUTH}/scopes${groupId ? `?group_id=${groupId}` : ""}`, f);
  if (p.full === true) return d;
  const by = new Map<string, { scopeType: string; targetType: string; groupAllowed: boolean; operations: string[] }>();
  for (const s of rowsOf(Array.isArray(d) ? { scopes: d } : d, "scopes")) {
    const scopeType = str(s.scopeType), operation = str(s.operation), groupAllowed = s.groupAllowed !== false;
    if (!scopeType || !operation || (groupId && !groupAllowed)) continue;
    if (!by.has(scopeType)) by.set(scopeType, { scopeType, targetType: str(s.targetType), groupAllowed, operations: [] });
    const { operations } = by.get(scopeType)!; if (!operations.includes(operation)) operations.push(operation);
  }
  const list = [...by.values()];
  return { ...(groupId ? { groupId } : {}), scopeTypeCount: list.length, operationCount: list.reduce((n, s) => n + s.operations.length, 0), scopes: list };
}

async function list(p: Obj, f: Fetch) {
  const groupId = await keyOwner(p, f), start = str(p.cursor), all = p.allPages !== false && !start, max = clampLimit(p.maxPages, 20);
  const found = new Map<string, Obj>(), seen = new Set<string>();
  let cursor = start, next = "", cut = false;
  for (let page = 1; ; page++) {
    const d = await get(`${AUTH}/apiKeys`, f, { method: "POST", body: { cursor, limit: clampLimit(p.limit, 100), reverse: p.reverse === true, ...(groupId ? { groupId } : {}) } });
    const rows = rowsOf(d, "cloudAuthInfo");
    for (const [i, k] of rows.entries()) { const id = str(k.id) || `${page}.${i}`; if (!found.has(id)) found.set(id, k); }
    next = str((d as Obj).nextCursor) || str((d as Obj).nextPageCursor);
    if (!next || !all) break;
    if (seen.has(next) || !rows.length || page >= max) { cut = true; break; }
    seen.add(next); cursor = next;
  }
  const name = str(p.name).trim().toLowerCase();
  const keys = [...found.values()].filter((k) => (!name || str(propsOf(k).name).toLowerCase().includes(name)) && (typeof p.enabled !== "boolean" || (propsOf(k).isEnabled !== false) === p.enabled));
  return { ...(groupId ? { groupId } : {}), count: keys.length, keys: p.full === true ? keys : keys.map(short), ...(next ? { nextCursor: next } : {}), ...(cut ? { truncated: true } : {}) };
}

async function read(p: Obj, f: Fetch) {
  const d = await get(one(idOf(p)), f), key = infoOf(d);
  return !key ? d : p.full === false ? { key: short(key) } : { key, summary: short(key) };
}

async function create(p: Obj, f: Fetch) {
  let body: Obj;
  if (p.rawBody !== undefined) {
    // It goes out as written. A harmless name or groupId next to it would be what a person sees while rawBody decides.
    if (!isObj(p.rawBody)) wrong("rawBody must be an object.");
    const extra = Object.keys(p).filter((k) => k !== "rawBody" && k !== "dryRun" && p[k] !== undefined);
    if (extra.length) wrong(`rawBody cannot be combined with other fields (${extra.slice(0, 5).join(", ")}). Put everything in rawBody or use the fields.`);
    body = p.rawBody as Obj;
  } else {
    const name = str(p.name).trim() || wrong("name is required.");
    const props = { name, description: str(p.description), isEnabled: enabled(p) ?? true, allowedCidrs: addresses(p) ?? ["0.0.0.0/0"], scopes: given(p.scopes ?? []), ...(str(p.expirationTime) ? { expirationTime: p.expirationTime } : {}) };
    const groupId = await keyOwner(p, f);
    body = { cloudAuthUserConfiguredProperties: props, ...(groupId ? { groupId } : {}) };
  }
  return p.dryRun === true ? { dryRun: true, method: "POST", body } : get(`${AUTH}/apiKey`, f, { method: "POST", body });
}

/** Roblox replaces all settings at once, so the ones that stay are read first. If any of them is missing, nothing is sent. */
async function update(p: Obj, f: Fetch) {
  const id = idOf(p), now = infoOf(await get(one(id), f)), old = now ? propsOf(now) : {};
  if (now?.id !== id || typeof old.isEnabled !== "boolean" || !Array.isArray(old.allowedCidrs) || !readable(old.scopes)) return stop("bad_response", "Roblox did not confirm this key's settings. No changes made.");
  const next: Obj = { ...old }, on = enabled(p), from = addresses(p), name = str(p.name).trim();
  if (name) next.name = name;
  if (typeof p.description === "string") next.description = p.description;
  if (on !== undefined) next.isEnabled = on;
  if (from) next.allowedCidrs = from;
  if (p.expirationTime === null || p.expirationTime === "") delete next.expirationTime; else if (typeof p.expirationTime === "string") next.expirationTime = p.expirationTime;
  if (p.scopes !== undefined) { const more = given(p.scopes); next.scopes = p.scopeMode === "replace" ? more : merge([...old.scopes, ...more].map((s) => scope(s)!)); }
  const body = { cloudAuthId: id, cloudAuthUserConfiguredProperties: next };
  if (p.dryRun === true) return { dryRun: true, method: "PATCH", url: `${AUTH}/apiKey`, body };
  const key = infoOf(await get(`${AUTH}/apiKey`, f, { method: "PATCH", body }));
  return { key: key ? short(key) : { id }, ...(key && p.full === true ? { cloudAuthInfo: key } : {}) };
}

async function revoke(p: Obj, f: Fetch) {
  const id = idOf(p), key = infoOf(await get(one(id), f, { method: "DELETE" }));
  return { revoked: true, apiKeyId: id, ...(key ? { key: short(key) } : {}) };
}
export const keys = { "apikeys.scopes": scopes, "apikeys.list": list, "apikeys.get": read, "apikeys.create": create, "apikeys.update": update, "apikeys.revoke": revoke };
