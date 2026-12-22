// Rolimons item table for the trade tools. Content scripts on roblox.com cannot fetch api.rolimons.com (CORS allows only
// rolimons.com), so they ask this worker. Rules (owner + docs/port/specs/rolimons.md):
//  - nothing is fetched unless a page asks with at least one asset id;
//  - at most one network attempt per 10 minutes, whatever the outcome (planRolFetch);
//  - the stored ETag is sent as If-None-Match, a 304 only refreshes "confirmed current";
//  - any failure serves the stored copy; a 429 (or a 403 on the table) pauses all fetching for 30 minutes;
//  - a 403 on the player lookup pauses only that lookup, for 6 hours: it is refused separately (seen 2026-12-21) and must not stop the table.
// MV3 workers sleep, so everything lives in chrome.storage.local: a small meta record and the table itself.
import {
  ROLIMONS_BACKOFF_MS, ROLIMONS_PLAYER_URL, ROLIMONS_TTL_MS, ROLIMONS_URL, classifyRolStatus, emptyRolMeta, isRolimonsTable, parseRolimonsPlayer, planRolFetch, rolMetaAfter,
  type RolimonsPlayer, type RolMeta, type RolOutcome,
} from "../shared/rolimons";
import { allowMessage, resetMessageLimits } from "./msgLimit";

const K_META = "rx.rol.meta";
const K_ITEMS = "rx.rol.items";
const MAX_IDS = 400;
// What a stored table may look like. The live one is a few thousand rows of ~11 short cells (a few hundred KB); these leave
// lots of room but keep a hostile or broken answer from filling chrome.storage.local or the worker's memory.
export const ROL_TABLE_LIMITS = { rows: 50_000, cells: 32, cellChars: 200, bytes: 8 * 1024 * 1024 } as const;

/** The table's `items` if every row is `assetId -> [primitive cells]` within ROL_TABLE_LIMITS, else null. Exported for tests. */
export function checkRolimonsItems(items: unknown): Record<string, unknown[]> | null {
  if (!items || typeof items !== "object" || Array.isArray(items)) return null;
  const keys = Object.keys(items);
  if (!keys.length || keys.length > ROL_TABLE_LIMITS.rows) return null;
  let bytes = 0;
  for (const k of keys) {
    if (!/^[1-9]\d{0,17}$/.test(k)) return null;
    const row = (items as Record<string, unknown>)[k];
    if (!Array.isArray(row) || row.length > ROL_TABLE_LIMITS.cells) return null;
    bytes += k.length + 4;
    for (const c of row) {
      if (typeof c === "string") { if (c.length > ROL_TABLE_LIMITS.cellChars) return null; bytes += c.length + 3; }
      else if (typeof c === "number") { if (!Number.isFinite(c)) return null; bytes += 12; }
      else if (c === null || typeof c === "boolean") bytes += 5;
      else return null;
    }
    if (bytes > ROL_TABLE_LIMITS.bytes) return null;
  }
  return items as Record<string, unknown[]>;
}

export type RolResponse =
  | { ok: true; rows: Record<string, unknown>; fetchedAt: number; stale: boolean }
  | { ok: false };
export type RolDeps = { fetch?: typeof fetch; now?: number };

const readMeta = async (): Promise<RolMeta> => ({ ...emptyRolMeta(), ...(((await chrome.storage.local.get(K_META))[K_META] as Partial<RolMeta>) ?? {}) });
const writeMeta = (m: RolMeta) => chrome.storage.local.set({ [K_META]: m });

let mem: Record<string, unknown> | null = null;       // table copy while this worker is awake
let inflight: Promise<RolMeta> | null = null;          // a second page asking meanwhile shares the one request

async function items(): Promise<Record<string, unknown> | null> {
  if (mem) return mem;
  const got = (await chrome.storage.local.get(K_ITEMS))[K_ITEMS];
  return (mem = got && typeof got === "object" ? (got as Record<string, unknown>) : null);
}

async function refresh(f: typeof fetch, now: number): Promise<RolMeta> {
  const meta = await readMeta();
  if (planRolFetch(meta, now) === "serve") return meta;
  await writeMeta({ ...meta, lastAttempt: now }); // claim this window before the network call, so a worker restart cannot repeat it
  const have = !!(await items());
  let outcome: RolOutcome = { kind: "error" };
  try {
    const res = await f(ROLIMONS_URL, { credentials: "omit", headers: meta.etag && have ? { "If-None-Match": meta.etag } : {} });
    outcome = classifyRolStatus(res.status, res.headers.get("etag"), Number(res.headers.get("retry-after")) || 0);
    if (outcome.kind === "ok") {
      // a declared body far past the cap is not even read; a bad table is not stored (the last good copy stays and is served)
      const declared = Number(res.headers.get("content-length") ?? 0);
      const json: unknown = declared > ROL_TABLE_LIMITS.bytes * 2 ? null : await res.json();
      const good = isRolimonsTable(json) ? checkRolimonsItems(json.items) : null;
      if (good) { mem = good; await chrome.storage.local.set({ [K_ITEMS]: good }); }
      else outcome = { kind: "error" };
    } else if (outcome.kind === "notModified" && !have) outcome = { kind: "error" }; // a 304 with nothing stored is no use
  } catch { outcome = { kind: "error" }; }
  const next = rolMetaAfter(meta, now, outcome);
  await writeMeta(next);
  return next;
}

/** Rows for `ids` (raw table rows). No ids = no network. Exported for tests. */
export async function rolimonsRows(ids: unknown, deps: RolDeps = {}): Promise<RolResponse> {
  const list = (Array.isArray(ids) ? ids : []).filter((n): n is number => Number.isInteger(n) && n > 0).slice(0, MAX_IDS);
  const now = deps.now ?? Date.now();
  let meta: RolMeta;
  if (!list.length) meta = await readMeta();
  else meta = await (inflight ??= refresh(deps.fetch ?? fetch, now).finally(() => { inflight = null; }));
  const all = await items();
  if (!all) return { ok: false };
  const rows: Record<string, unknown> = {};
  for (const id of list) if (all[String(id)] !== undefined) rows[String(id)] = all[String(id)];
  // paused with an old copy is "could not be reached" too, even when the last table request itself went fine
  const paused = now < meta.backoffUntil && now - meta.fetchedAt >= ROLIMONS_TTL_MS;
  return { ok: true, rows, fetchedAt: meta.fetchedAt, stale: meta.failed || paused };
}

// One player's value for the profile pill: one request per player per 10 minutes (misses and failures count too), none while the shared back-off runs.
const K_PLAYERS = "rx.rol.players";
const K_PLAYER_PAUSE = "rx.rol.playerPause";
const PLAYER_REFUSED_MS = 6 * 60 * 60_000;
type Seen = Record<string, { at: number; p: RolimonsPlayer | null }>;
export async function rolimonsPlayer(id: unknown, deps: RolDeps = {}): Promise<RolimonsPlayer | null> {
  if (!Number.isInteger(id) || (id as number) <= 0) return null;
  const now = deps.now ?? Date.now(), key = String(id);
  const seen = ((await chrome.storage.local.get(K_PLAYERS))[K_PLAYERS] ?? {}) as Seen;
  const hit = seen[key];
  if (hit && now - hit.at >= 0 && now - hit.at < ROLIMONS_TTL_MS) return hit.p;
  const meta = await readMeta();
  if (now < meta.backoffUntil) return null;
  const until = Number((await chrome.storage.local.get(K_PLAYER_PAUSE))[K_PLAYER_PAUSE]) || 0;
  if (now < until && until - now <= PLAYER_REFUSED_MS) return null; // a clock that moved back must not pause for longer
  let p: RolimonsPlayer | null = null;
  try {
    const res = await (deps.fetch ?? fetch)(ROLIMONS_PLAYER_URL + id, { credentials: "omit" });
    const o = classifyRolStatus(res.status, null, Number(res.headers.get("retry-after")) || 0);
    if (res.status === 403) { await chrome.storage.local.set({ [K_PLAYER_PAUSE]: now + PLAYER_REFUSED_MS }); return null; }
    // read again: the table may have been refreshed while this request ran, and its record must not be put back
    if (o.kind === "blocked") { await writeMeta({ ...(await readMeta()), backoffUntil: now + Math.max(ROLIMONS_BACKOFF_MS, (o.retryAfterSec ?? 0) * 1000) }); return null; }
    if (o.kind === "ok") p = parseRolimonsPlayer(await res.json());
  } catch { /* no data: the pill stays hidden */ }
  const kept = Object.entries(seen).sort((a, b) => b[1].at - a[1].at).slice(0, 29);
  await chrome.storage.local.set({ [K_PLAYERS]: { ...Object.fromEntries(kept), [key]: { at: now, p } } });
  return p;
}

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (msg?.type === "rx-rolimons-player" && sender.id === chrome.runtime.id) {
    if (!allowMessage(msg.type, sender)) { respond({ ok: false }); return; } // looped asks: refused before any storage or network work
    rolimonsPlayer(msg.id).then((p) => respond({ ok: true, player: p }), () => respond({ ok: false }));
    return true;
  }
  if (msg?.type !== "rx-rolimons" || sender.id !== chrome.runtime.id) return;
  rolimonsRows(msg.ids).then(respond, () => respond({ ok: false }));
  return true; // async response
});
(globalThis as { __rxRolimons?: unknown }).__rxRolimons = { rolimonsRows, rolimonsPlayer, checkRolimonsItems, reset: () => { mem = null; inflight = null; resetMessageLimits(); } };
