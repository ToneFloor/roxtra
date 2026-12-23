// The worker's side of Rolimons: one table for the whole extension, one player's value for the profile. Nothing is asked unless a page asks,
// one try per 10 minutes at most (sooner after an error, see policy.ts), 30 minutes off after a refusal. A saved table is served at once and refreshed behind it,
// unless it is so old that its prices may be wrong: then the page waits for the new one.
// The player lookup can be refused on its own (403, seen on 2026-12-21): that pauses only itself, or the table would grow old with it.
import { parseRolimonsPlayer, type RolimonsPlayer } from "./table";
import { checkRolimonsItems, classifyRolStatus, emptyRolMeta, isRolimonsTable, planRolFetch, PLAYER_URL, ROL_TABLE_LIMITS, ROLIMONS_BACKOFF_MS, ROLIMONS_TTL_MS, rolMetaAfter, TABLE_URL, type RolMeta, type RolOutcome } from "./policy";

const META = "rx.rol.meta", ITEMS = "rx.rol.items", PLAYERS = "rx.rol.players", PLAYER_PAUSE = "rx.rol.playerPause", PLAYER_PAUSE_MS = 6 * 3_600_000, MAX_IDS = 400, PLAYERS_KEPT = 30, TIMEOUT_MS = 20_000, OLD_MS = 6 * 3_600_000;
export type Deps = { fetch?: typeof fetch; now?: number; /** The work that goes on after the answer. */ behind?(p: Promise<unknown>): void };
export type RolAnswer = { ok: true; rows: Record<string, unknown>; fetchedAt: number; stale: boolean } | { ok: false };

const get = async (key: string): Promise<unknown> => (await chrome.storage.local.get(key))[key];
const readMeta = async (): Promise<RolMeta> => ({ ...emptyRolMeta(), ...(await get(META) as Partial<RolMeta> | undefined) });
let table: Record<string, unknown> | null = null;
let running: Promise<RolMeta> | null = null;
let players: Promise<unknown> = Promise.resolve();
/** Only for tests: a worker that was asleep starts without these. */
export const forget = (): void => { table = null; running = null; };
async function rows(): Promise<Record<string, unknown> | null> {
  if (table) return table;
  const got = await get(ITEMS);
  return table = got !== null && typeof got === "object" ? got as Record<string, unknown> : null;
}

/** An answer's text, unless it grows past `max` bytes. */
async function textUpTo(res: Response, max: number): Promise<string | null> {
  if (Number(res.headers.get("content-length") ?? 0) > max) { await res.body?.cancel(); return null; }
  if (!res.body) return res.text();
  const reader = res.body.getReader(), utf8 = new TextDecoder();
  let out = "", size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out + utf8.decode();
    if ((size += value.length) > max) { await reader.cancel(); return null; }
    out += utf8.decode(value, { stream: true });
  }
}
async function refresh(f: typeof fetch, now: number): Promise<RolMeta> {
  const meta = await readMeta(), have = !!(await rows());
  if (planRolFetch(meta, now) === "serve") return meta;
  await chrome.storage.local.set({ [META]: { ...meta, lastAttempt: now } }); // first, so that a worker that is stopped halfway doesn't ask again
  let o: RolOutcome = { kind: "error" };
  try {
    const res = await f(TABLE_URL, { credentials: "omit", signal: AbortSignal.timeout(TIMEOUT_MS), headers: meta.etag && have ? { "If-None-Match": meta.etag } : {} });
    o = classifyRolStatus(res.status, res.headers.get("etag"), Number(res.headers.get("retry-after")) || 0);
    if (o.kind === "ok") {
      const text = await textUpTo(res, ROL_TABLE_LIMITS.bytes * 2), json: unknown = text === null ? null : JSON.parse(text), good = isRolimonsTable(json) ? checkRolimonsItems(json.items) : null;
      if (good) { await chrome.storage.local.set({ [ITEMS]: good }); table = good; } else o = { kind: "error" }; // the last good table stays
    } else if (o.kind === "notModified" && !have) o = { kind: "error" };
  } catch { o = { kind: "error" }; }
  const next = rolMetaAfter(meta, now, o);
  await chrome.storage.local.set({ [META]: next });
  return next;
}

/** The raw rows of these assets. No ids: nothing is downloaded. */
export async function rolimonsRows(ids: unknown, d: Deps = {}): Promise<RolAnswer> {
  const list = (Array.isArray(ids) ? ids : []).filter((n): n is number => Number.isSafeInteger(n) && n > 0).slice(0, MAX_IDS), now = d.now ?? Date.now();
  let meta = await readMeta(), all = await rows();
  if (list.length && (running || planRolFetch(meta, now) === "fetch")) {
    const p = running ??= refresh(d.fetch ?? fetch, now).finally(() => { running = null; });
    if (all && now - meta.fetchedAt < OLD_MS) { const quiet = p.catch(() => undefined); d.behind?.(quiet); } else { meta = await p.catch(() => meta); all = await rows(); }
  }
  if (!all) return { ok: false };
  const out: Record<string, unknown> = {};
  for (const id of list) if (Object.hasOwn(all, id)) out[id] = all[id];
  // paused with an old copy is "could not be reached" too, even when the last try itself went fine
  return { ok: true, rows: out, fetchedAt: meta.fetchedAt, stale: meta.failed || (now < meta.backoffUntil && now - meta.fetchedAt >= ROLIMONS_TTL_MS) };
}

type Seen = Record<string, { at: number; p: RolimonsPlayer | null }>;
/** An answer about a player is kept for 10 minutes, also "nothing to show"; a failure never is. One at a time, so that two profiles don't overwrite each other's record. */
export function rolimonsPlayer(id: unknown, d: Deps = {}): Promise<RolimonsPlayer | null> {
  const p = players.then(() => player(id, d));
  players = p.catch(() => undefined);
  return p;
}
async function player(id: unknown, d: Deps): Promise<RolimonsPlayer | null> {
  if (!Number.isSafeInteger(id) || (id as number) <= 0) return null;
  const now = d.now ?? Date.now(), seen = (await get(PLAYERS) ?? {}) as Seen, hit = seen[id as number], meta = await readMeta();
  if (hit && now >= hit.at && now - hit.at < ROLIMONS_TTL_MS) return hit.p;
  const paused = Number(await get(PLAYER_PAUSE) ?? 0) - now; // longer than we ever set it: the clock was set back
  if (now < meta.backoffUntil || (paused > 0 && paused <= PLAYER_PAUSE_MS)) return null;
  let p: RolimonsPlayer | null;
  try {
    const res = await (d.fetch ?? fetch)(`${PLAYER_URL}${id as number}`, { credentials: "omit", signal: AbortSignal.timeout(TIMEOUT_MS) }), o = classifyRolStatus(res.status, null, Number(res.headers.get("retry-after")) || 0);
    if (res.status === 403) { await chrome.storage.local.set({ [PLAYER_PAUSE]: now + PLAYER_PAUSE_MS }); return null; }
    if (o.kind === "blocked") { await chrome.storage.local.set({ [META]: { ...await readMeta(), backoffUntil: now + Math.max(ROLIMONS_BACKOFF_MS, (o.retryAfterSec ?? 0) * 1000) } }); return null; }
    if (o.kind !== "ok" && res.status !== 404) return null;
    p = res.status === 404 ? null : parseRolimonsPlayer(JSON.parse(await textUpTo(res, 100_000) ?? "")); // 404: a player they don't know
  } catch { return null; }
  const kept = Object.entries(seen).filter(([k]) => k !== String(id)).sort((a, b) => b[1].at - a[1].at).slice(0, PLAYERS_KEPT - 1);
  await chrome.storage.local.set({ [PLAYERS]: { ...Object.fromEntries(kept), [id as number]: { at: now, p } } });
  return p;
}
