// Rolimons item table for the trade tools. Content scripts on roblox.com cannot fetch api.rolimons.com (CORS allows only
// rolimons.com), so they ask this worker. Rules (owner + docs/port/specs/rolimons.md):
//  - nothing is fetched unless a page asks with at least one asset id;
//  - at most one network attempt per 10 minutes, whatever the outcome (planRolFetch);
//  - the stored ETag is sent as If-None-Match, a 304 only refreshes "confirmed current";
//  - any failure serves the stored copy; a 429 or 403 pauses all fetching for 30 minutes.
// MV3 workers sleep, so everything lives in chrome.storage.local: a small meta record and the table itself.
import {
  ROLIMONS_BACKOFF_MS, ROLIMONS_PLAYER_URL, ROLIMONS_TTL_MS, ROLIMONS_URL, classifyRolStatus, emptyRolMeta, isRolimonsTable, parseRolimonsPlayer, planRolFetch, rolMetaAfter,
  type RolimonsPlayer, type RolMeta, type RolOutcome,
} from "../shared/rolimons";

const K_META = "rx.rol.meta";
const K_ITEMS = "rx.rol.items";
const MAX_IDS = 400;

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
      const json: unknown = await res.json();
      if (isRolimonsTable(json)) { mem = json.items; await chrome.storage.local.set({ [K_ITEMS]: json.items }); }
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
  return { ok: true, rows, fetchedAt: meta.fetchedAt, stale: meta.failed };
}

// One player's value for the profile pill: one request per player per 10 minutes (misses and failures count too), none while the shared back-off runs.
const K_PLAYERS = "rx.rol.players";
type Seen = Record<string, { at: number; p: RolimonsPlayer | null }>;
export async function rolimonsPlayer(id: unknown, deps: RolDeps = {}): Promise<RolimonsPlayer | null> {
  if (!Number.isInteger(id) || (id as number) <= 0) return null;
  const now = deps.now ?? Date.now(), key = String(id);
  const seen = ((await chrome.storage.local.get(K_PLAYERS))[K_PLAYERS] ?? {}) as Seen;
  const hit = seen[key];
  if (hit && now - hit.at >= 0 && now - hit.at < ROLIMONS_TTL_MS) return hit.p;
  const meta = await readMeta();
  if (now < meta.backoffUntil) return null;
  let p: RolimonsPlayer | null = null;
  try {
    const res = await (deps.fetch ?? fetch)(ROLIMONS_PLAYER_URL + id, { credentials: "omit" });
    const o = classifyRolStatus(res.status, null, Number(res.headers.get("retry-after")) || 0);
    if (o.kind === "blocked") { await writeMeta({ ...meta, backoffUntil: now + Math.max(ROLIMONS_BACKOFF_MS, (o.retryAfterSec ?? 0) * 1000) }); return null; }
    if (o.kind === "ok") p = parseRolimonsPlayer(await res.json());
  } catch { /* no data: the pill stays hidden */ }
  const kept = Object.entries(seen).sort((a, b) => b[1].at - a[1].at).slice(0, 29);
  await chrome.storage.local.set({ [K_PLAYERS]: { ...Object.fromEntries(kept), [key]: { at: now, p } } });
  return p;
}

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (msg?.type === "rx-rolimons-player" && sender.id === chrome.runtime.id) {
    rolimonsPlayer(msg.id).then((p) => respond({ ok: true, player: p }), () => respond({ ok: false }));
    return true;
  }
  if (msg?.type !== "rx-rolimons" || sender.id !== chrome.runtime.id) return;
  rolimonsRows(msg.ids).then(respond, () => respond({ ok: false }));
  return true; // async response
});
(globalThis as { __rxRolimons?: unknown }).__rxRolimons = { rolimonsRows, rolimonsPlayer, reset: () => { mem = null; inflight = null; } };
