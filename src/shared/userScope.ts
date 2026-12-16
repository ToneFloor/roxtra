// Per-Roblox-account local storage. The account switcher means one browser holds several people's data, so every local
// store that is ABOUT one account (playtime, activity log, watch list, notes ...) is keyed by that account's Roblox user id.
//
//   scopedKey("rx.pt.recent", 42)  ->  "rx.pt.recent@42"      (suffix, so prefix scans such as startsWith("rx.pt.") still work)
//
// Rules (test/unit/userscope.test.mjs enforces them):
//  - An unknown user id (logged out, lookup failed) gives NO key: callers must not write per-user data at all.
//  - Reads only ever ask for the viewed user's own keys; there is no "all users" read here.
//  - migrateUnscoped moves the legacy unscoped keys to the signed-in user ONCE per group (a marker records it), never
//    overwrites a scoped value, never touches another user's keys, and is safe to run again and from several contexts.
//  - Global-on-purpose stores (settings, layout, account list, Rolimons cache, public name caches) simply do not use this.
// Pure logic plus thin wrappers over a storage-area-like object, so everything runs against an in-memory fake in tests.

import { pingWorker } from "./workerPing";

export type Area = {
  get(keys: string | string[] | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
};

export const SCOPE_SEP = "@";
export const K_LAST_USER = "rx.us.last";   // global: the user id the background last saw (a hint for cheap alarm decisions only)
export const K_USER_NAMES = "rx.us.names"; // global: public name cache { "<id>": { n, u } } used by the "whose data" pickers
export const K_MIGRATED = "rx.us.mig.";    // global: one marker per group, e.g. rx.us.mig.pt

/** A positive safe integer, else null. Strings of digits are accepted (ids often arrive as text). */
export function validUserId(v: unknown): number | null {
  const n = typeof v === "string" && /^\d{1,15}$/.test(v) ? Number(v) : v;
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** The storage key of `base` for one user; null when the user id is not a real id (never fall back to the unscoped key). */
export function scopedKey(base: string, userId: unknown): string | null {
  const id = validUserId(userId);
  return id === null ? null : `${base}${SCOPE_SEP}${id}`;
}

/** Splits "rx.pt.recent@42" into its base and user; null for an unscoped key. */
export function parseScoped(key: string): { base: string; userId: number } | null {
  const i = key.lastIndexOf(SCOPE_SEP);
  if (i <= 0) return null;
  const tail = key.slice(i + 1);
  const id = /^\d{1,15}$/.test(tail) ? validUserId(tail) : null;
  return id === null ? null : { base: key.slice(0, i), userId: id };
}
export const isScoped = (key: string): boolean => parseScoped(key) !== null;
/** The key without any user suffix. */
export const baseOf = (key: string): string => parseScoped(key)?.base ?? key;

/** Ids that own at least one stored key starting with one of `prefixes` (ascending). Looks at key names only. */
export function usersInKeys(keys: string[], prefixes: string[]): number[] {
  const out = new Set<number>();
  for (const k of keys) {
    const p = parseScoped(k);
    if (p && prefixes.some((x) => p.base.startsWith(x))) out.add(p.userId);
  }
  return [...out].sort((a, b) => a - b);
}
/** Keys in `keys` that belong to `userId` and start with one of `prefixes`. Never returns another user's or an unscoped key. */
export function keysOfUser(keys: string[], userId: unknown, prefixes: string[]): string[] {
  const id = validUserId(userId);
  if (id === null) return [];
  return keys.filter((k) => { const p = parseScoped(k); return !!p && p.userId === id && prefixes.some((x) => p.base.startsWith(x)); });
}

// ── migration ────────────────────────────────────────────────────────────────
/** What to write/remove to move the unscoped `keys` to `userId`. A scoped value already present is never overwritten (and the
 *  unscoped leftover is then kept, not deleted). Pure. */
export function planMigration(have: Record<string, unknown>, keys: string[], userId: unknown): { set: Record<string, unknown>; remove: string[] } {
  const set: Record<string, unknown> = {}; const remove: string[] = [];
  if (validUserId(userId) === null) return { set, remove };
  for (const k of keys) {
    if (isScoped(k) || have[k] === undefined) continue;
    const sk = scopedKey(k, userId)!;
    if (have[sk] !== undefined) continue;
    set[sk] = have[k]; remove.push(k);
  }
  return { set, remove };
}

/** Moves the legacy unscoped `keys` of one feature group to the signed-in user, the first time only. Returns true when it ran.
 *  Copy first, marker with it, delete last: a crash in between can leave a harmless unscoped leftover, never lose data. */
export async function migrateUnscoped(area: Area, group: string, userId: unknown, keys: string[], now = Date.now()): Promise<boolean> {
  const id = validUserId(userId);
  if (id === null) return false;
  const mk = K_MIGRATED + group;
  if ((await area.get(mk))[mk] !== undefined) return false;
  const have = await area.get([...keys, ...keys.map((k) => scopedKey(k, id)!)]); // the scoped side too: a value already there is never overwritten
  const plan = planMigration(have, keys, id);
  await area.set({ ...plan.set, [mk]: { to: id, at: now } });
  if (plan.remove.length) await area.remove(plan.remove);
  return true;
}

// ── scoped read / write helpers (values are addressed by BASE key) ───────────
/** The viewed user's values by base key; null when the user id is unknown (nothing is read). Missing keys are absent. */
export async function readScoped(area: Area, userId: unknown, bases: string[]): Promise<Record<string, unknown> | null> {
  const id = validUserId(userId);
  if (id === null) return null;
  const got = await area.get(bases.map((b) => scopedKey(b, id)!));
  const out: Record<string, unknown> = {};
  for (const b of bases) { const v = got[scopedKey(b, id)!]; if (v !== undefined) out[b] = v; }
  return out;
}
/** Writes under the user's keys. Returns false (and writes nothing) when the user id is unknown. */
export async function writeScoped(area: Area, userId: unknown, values: Record<string, unknown>): Promise<boolean> {
  const id = validUserId(userId);
  if (id === null) return false;
  const o: Record<string, unknown> = {};
  for (const [b, v] of Object.entries(values)) o[scopedKey(b, id)!] = v;
  await area.set(o);
  pingWorker(Object.keys(values)); // watch lists and pins decide the worker's alarms (src/shared/workerPing.ts)
  return true;
}
export async function removeScoped(area: Area, userId: unknown, bases: string[]): Promise<boolean> {
  const id = validUserId(userId);
  if (id === null) return false;
  await area.remove(bases.map((b) => scopedKey(b, id)!));
  pingWorker(bases);
  return true;
}

// ── last seen user (background hint) and the list of accounts the background has seen ──
export const K_USER_LIST = "rx.us.users";  // global: ids the worker has seen signed in (<= 50), so baselines can be dropped for everyone
const MAX_USER_LIST = 50;
/** Notes who is signed in right now: the "last user" hint plus the seen list. Writes only when something changed. */
export async function rememberUser(area: Area, userId: unknown): Promise<void> {
  const id = validUserId(userId);
  if (id === null) return;
  const got = await area.get([K_LAST_USER, K_USER_LIST]);
  const list = cleanIdList(got[K_USER_LIST]);
  const patch: Record<string, unknown> = {};
  if (validUserId(got[K_LAST_USER]) !== id) patch[K_LAST_USER] = id;
  if (!list.includes(id)) patch[K_USER_LIST] = [...list, id].slice(-MAX_USER_LIST);
  if (Object.keys(patch).length) await area.set(patch);
}
export async function lastUser(area: Area): Promise<number | null> { return validUserId((await area.get(K_LAST_USER))[K_LAST_USER]); }
export async function seenUsers(area: Area): Promise<number[]> { return cleanIdList((await area.get(K_USER_LIST))[K_USER_LIST]); }
export function cleanIdList(raw: unknown): number[] {
  const out: number[] = [];
  for (const v of Array.isArray(raw) ? raw : []) { const id = validUserId(v); if (id !== null && !out.includes(id)) out.push(id); }
  return out;
}

// ── public name cache for the pickers ────────────────────────────────────────
export type PersonName = { n: string; u: string };
export function cleanNames(raw: unknown): Record<string, PersonName> {
  const out: Record<string, PersonName> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const id = validUserId(k); const o = v as { n?: unknown; u?: unknown } | null;
    if (id === null || !o || typeof o.n !== "string") continue;
    out[String(id)] = { n: o.n.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 60), u: typeof o.u === "string" ? o.u.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 40) : "" };
  }
  return out;
}
export const nameLabel = (id: number, names: Record<string, PersonName>): string => {
  const p = names[String(id)];
  return p ? (p.u && p.u !== p.n ? `${p.n} (@${p.u})` : p.n) : `User ${id}`;
};
