// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-129.js (c129: aeo walker `ae`, maths `F`/`x`/`v`/`te`, cache) + chunk-276.js (c276: UI shape)
// Game completion: pure maths + the walker that collects a user's badges, groups them by game, and counts every game's
// obtainable badges. No DOM, no chrome.*: the caller injects the Roblox calls (`Deps`), so it is unit-testable.
// RoGold took each game's badge totals from its own backend (games/badge-completion); here the totals come from the
// public Roblox endpoint badges/v1/universes/{id}/badges instead. Constants below are RoGold's unless noted.

/** A badge counts as obtainable only while enabled AND awarded to more than this many players (RoGold c129 `q`). */
export const UNOBTAINABLE_MAX = 2;
/** Stop reading the user's own badge list after this many badges (RoGold c129 `Y`). */
export const MAX_USER_BADGES = 15_000;
/** Extra rounds for games whose totals failed (RoGold `_` = 2) and the base delay between rounds (RoGold `Z` = 5 s, x round). */
export const RETRY_ROUNDS = 2;
export const ROUND_DELAY_MS = 5_000;
/** Roxtra additions: politeness pause between requests, caps that keep a run bounded. */
export const PAUSE_MS = 200;
export const MAX_GAMES = 400;
export const MAX_UNIVERSE_PAGES = 5;      // 5 x 100 = 500 badges per game; beyond that the game is marked truncated and has no %
export const MAX_RATE_RETRIES = 4;
export const MAX_RATE_WAIT_MS = 60_000;
export const PLACE_FALLBACK_MAX = 60;     // per-place universe lookups when the batch lookup is refused (logged-out style fallback)
/** Saved results: usable for 7 days (RoGold c129 `R`), suggested for refresh after 24 h (RoGold `W`). */
export const CACHE_TTL_MS = 7 * 86_400_000;
export const STALE_MS = 86_400_000;
export const CACHE_MAX_USERS = 20;

export type UserBadge = { id: number; enabled: boolean; awardedCount: number; placeId: number; placeName: string };
export type UniBadge = { id: number; enabled: boolean; awardedCount: number };

export type Game = {
  placeId: number;
  universeId: number | null;
  name: string;
  /** badges the user owns in this game, from the user's own badge list */
  ownedCount: number;
  /** all badges of the game / how many the user owns of them; null = totals unknown (failed, or game too big) */
  total: number | null;
  owned: number;
  /** obtainable subset (see UNOBTAINABLE_MAX) */
  attTotal: number | null;
  attOwned: number;
  truncated?: boolean;
};
export type Filter = "attainable" | "all";
export type SortKey = "completion" | "badges" | "name";

export type Phase = "badges" | "places" | "totals" | "done";
export type Progress = { phase: Phase; badgesFetched: number; gamesFound: number; done: number; total: number };
export type Result = { games: Game[]; badgesFetched: number; capped: boolean; aborted: boolean; unresolved: number };

export type Deps = {
  userBadgesPage(cursor: string): Promise<{ data: UserBadge[]; nextPageCursor: string | null }>;
  /** Batch place -> universe + name (<=50 ids). May throw (e.g. 401 logged out): the walker then falls back to placeUniverse. */
  placeDetails(placeIds: number[]): Promise<Map<number, { universeId: number; name: string }>>;
  placeUniverse(placeId: number): Promise<number | null>;
  universeBadgesPage(universeId: number, cursor: string): Promise<{ data: UniBadge[]; nextPageCursor: string | null }>;
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
};

/** Thrown when Roblox refuses the badge list (logged out, hidden, 401/403). */
export class Refused extends Error {
  constructor(public status: number) { super(`Roblox refused the request (${status})`); this.name = "Refused"; }
}

// ── maths ───────────────────────────────────────────────────────────────────────────────────────────

export const isObtainable = (b: UniBadge): boolean => b.enabled && b.awardedCount > UNOBTAINABLE_MAX;

/** Totals of one game's badges against the owned ids. attainable* only counts obtainable badges. */
export function splitBadges(all: UniBadge[], ownedIds: ReadonlySet<number>) {
  let owned = 0, attTotal = 0, attOwned = 0;
  const seen = new Set<number>();
  for (const b of all) {
    if (seen.has(b.id)) continue;                 // a repeated row must not double count
    seen.add(b.id);
    const has = ownedIds.has(b.id);
    if (has) owned++;
    if (isObtainable(b)) { attTotal++; if (has) attOwned++; }
  }
  return { total: seen.size, owned, attTotal, attOwned };
}

/** RoGold's per-game figure: obtainable-only -> attOwned/attTotal; everything -> owned/total. percent null when there is no total. */
export function gameProgress(g: Game, filter: Filter): { owned: number; total: number | null; percent: number | null } {
  if (g.truncated) return { owned: g.ownedCount, total: null, percent: null };
  if (filter === "attainable" && g.attTotal !== null) {
    return { owned: g.attOwned, total: g.attTotal, percent: g.attTotal > 0 ? (g.attOwned / g.attTotal) * 100 : null };
  }
  if (g.total === null) return { owned: g.ownedCount, total: null, percent: null };
  const owned = Math.min(g.owned, g.total);
  return { owned, total: g.total, percent: g.total > 0 ? (owned / g.total) * 100 : null };
}

/** Overall completion: every counted badge across every game with a known total (a badge-weighted figure, not an average of percentages). */
export function overall(games: readonly Game[], filter: Filter) {
  let owned = 0, total = 0, counted = 0, complete = 0, unknown = 0, empty = 0;
  for (const g of games) {
    const p = gameProgress(g, filter);
    if (p.total === 0) { empty++; continue; }          // nothing obtainable to count: not 0%, not unknown
    if (p.total === null || p.percent === null) { unknown++; continue; }
    counted++;
    owned += p.owned; total += p.total;
    if (p.owned >= p.total) complete++;
  }
  return { owned, total, percent: total > 0 ? (owned / total) * 100 : null, counted, complete, unknown, empty };
}

export function sortGames(games: readonly Game[], key: SortKey, filter: Filter): Game[] {
  const out = [...games];
  if (key === "badges") out.sort((a, b) => b.ownedCount - a.ownedCount);
  else if (key === "name") out.sort((a, b) => a.name.localeCompare(b.name));
  else out.sort((a, b) => {
    const pa = gameProgress(a, filter).percent, pb = gameProgress(b, filter).percent;
    if (pa !== null && pb === null) return -1;
    if (pa === null && pb !== null) return 1;
    if (pa !== null && pb !== null && pa !== pb) return pb - pa;
    return b.ownedCount - a.ownedCount;
  });
  return out;
}

export const fmtPct = (p: number | null): string => (p === null ? "n/a" : `${p >= 99.95 || p === 0 ? Math.round(p) : p.toFixed(1)}%`);

// ── cache (pure part; storage is the caller's) ────────────────────────────────────────────────────

export type CacheEntry = { ts: number; games: Game[]; badgesFetched: number; capped: boolean };
export type CacheMap = Record<string, CacheEntry>;

const num = (v: unknown, d = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
const numOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

/** Defensive read of stored data: drops anything that is not shaped like a result. */
export function normalizeCache(raw: unknown): CacheMap {
  const out: CacheMap = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d+$/.test(k) || !v || typeof v !== "object") continue;
    const e = v as Record<string, unknown>;
    if (!Number.isFinite(e.ts) || !Array.isArray(e.games)) continue;
    const games: Game[] = [];
    for (const r of e.games as unknown[]) {
      if (!r || typeof r !== "object") continue;
      const g = r as Record<string, unknown>;
      if (!Number.isSafeInteger(g.placeId) || (g.placeId as number) <= 0) continue;
      games.push({
        placeId: g.placeId as number, universeId: numOrNull(g.universeId), name: typeof g.name === "string" ? g.name.slice(0, 120) : "Unknown game",
        ownedCount: num(g.ownedCount), total: numOrNull(g.total), owned: num(g.owned), attTotal: numOrNull(g.attTotal), attOwned: num(g.attOwned),
        ...(g.truncated ? { truncated: true } : {}),
      });
    }
    out[k] = { ts: e.ts as number, games, badgesFetched: num(e.badgesFetched), capped: !!e.capped };
  }
  return out;
}

/** Add/replace one user's entry and keep only the newest CACHE_MAX_USERS users. Does not mutate the input. */
export function putCache(map: CacheMap, uid: number, e: CacheEntry, max = CACHE_MAX_USERS): CacheMap {
  const next: CacheMap = { ...map, [String(uid)]: e };
  const keys = Object.keys(next).sort((a, b) => next[b].ts - next[a].ts);
  for (const k of keys.slice(max)) delete next[k];
  return next;
}

export const cacheUsable = (e: CacheEntry | undefined, now: number): e is CacheEntry => !!e && now - e.ts < CACHE_TTL_MS && now >= e.ts - 60_000;
export const cacheStale = (e: CacheEntry, now: number): boolean => now - e.ts > STALE_MS;

// ── walker ──────────────────────────────────────────────────────────────────────────────────────────

const statusOf = (e: unknown): number => (e && typeof e === "object" && typeof (e as { status?: unknown }).status === "number" ? (e as { status: number }).status : 0);
const retryAfterOf = (e: unknown): number => (e && typeof e === "object" && typeof (e as { retryAfter?: unknown }).retryAfter === "number" ? (e as { retryAfter: number }).retryAfter : 0);
const isAbort = (e: unknown) => e instanceof Error && e.name === "AbortError";

/** Run one request with Roblox rate-limit handling: 429 -> wait (Retry-After, else 1.5 s doubling, capped) and retry; 5xx/network -> 2 retries;
 *  401/403 -> Refused at once (no retry, no hammering). Aborts end it immediately. */
export async function guarded<T>(fn: () => Promise<T>, deps: Pick<Deps, "sleep">, signal?: AbortSignal): Promise<T> {
  let rate = 0, other = 0;
  for (;;) {
    if (signal?.aborted) throw new DOMException("aborted", "AbortError");
    try { return await fn(); }
    catch (e) {
      if (isAbort(e)) throw e;
      const s = statusOf(e);
      if (s === 401 || s === 403) throw new Refused(s);
      if (s === 429) {
        if (++rate > MAX_RATE_RETRIES) throw e;
        const ra = retryAfterOf(e);
        await deps.sleep(Math.min(MAX_RATE_WAIT_MS, ra > 0 ? ra * 1000 : 1500 * 2 ** (rate - 1)), signal);
      } else if (s === 0 || s >= 500) {
        if (++other > 2) throw e;
        await deps.sleep(1500 * other, signal);
      } else throw e;     // 400/404 etc: a real answer, not worth repeating
    }
  }
}

/** Collect the user's badges, group by game, resolve universes, count each game's badges. Returns what it has when aborted.
 *  Throws Refused if the user's badge list is refused. A failing game (after RETRY_ROUNDS extra rounds) keeps total = null. */
export async function walkCompletion(deps: Deps, onProgress?: (p: Progress) => void, signal?: AbortSignal): Promise<Result> {
  const aborted = () => !!signal?.aborted;
  const owned: UserBadge[] = [];
  const places = new Map<number, { name: string; count: number }>();
  let capped = false;
  const emit = (phase: Phase, done = 0, total = 0) => onProgress?.({ phase, badgesFetched: owned.length, gamesFound: places.size, done, total });

  // 1. the user's own badges, newest first, 100 per page
  let cursor = "";
  for (;;) {
    if (aborted()) break;
    const page = await guarded(() => deps.userBadgesPage(cursor), deps, signal).catch((e) => { if (isAbort(e)) return null; throw e; });
    if (!page) break;
    for (const b of page.data) {
      if (!Number.isSafeInteger(b.placeId) || b.placeId <= 0) continue;
      owned.push(b);
      const p = places.get(b.placeId);
      if (p) p.count++; else places.set(b.placeId, { name: b.placeName || "Unknown game", count: 1 });
    }
    emit("badges");
    cursor = page.nextPageCursor ?? "";
    if (owned.length >= MAX_USER_BADGES) { capped = !!cursor; break; }
    if (!cursor) break;
    await deps.sleep(PAUSE_MS, signal).catch(() => {});
  }
  const ownedByPlace = new Map<number, Set<number>>();
  for (const b of owned) { let s = ownedByPlace.get(b.placeId); if (!s) ownedByPlace.set(b.placeId, (s = new Set())); s.add(b.id); }

  // most badges first, bounded
  const order = [...places.entries()].sort((a, b) => b[1].count - a[1].count);
  const games: Game[] = order.slice(0, MAX_GAMES).map(([placeId, p]) => ({
    placeId, universeId: null, name: p.name, ownedCount: p.count, total: null, owned: 0, attTotal: null, attOwned: 0,
  }));
  const result = (isAborted: boolean, unresolved: number): Result => ({ games, badgesFetched: owned.length, capped, aborted: isAborted, unresolved });
  if (aborted() || games.length === 0) return result(aborted(), 0);

  // 2. place -> universe (+ name): batch first, per-place fallback when the batch is refused
  emit("places", 0, games.length);
  let batchOk = true;
  for (let i = 0; i < games.length && batchOk && !aborted(); i += 50) {
    const chunk = games.slice(i, i + 50);
    try {
      const m = await guarded(() => deps.placeDetails(chunk.map((g) => g.placeId)), deps, signal);
      for (const g of chunk) { const d = m.get(g.placeId); if (d) { g.universeId = d.universeId; if (d.name) g.name = d.name; } }
    } catch (e) { if (isAbort(e)) return result(true, 0); batchOk = false; }
    emit("places", Math.min(i + 50, games.length), games.length);
  }
  if (!batchOk) {
    let used = 0;
    for (const g of games) {
      if (aborted()) return result(true, 0);
      if (g.universeId !== null) continue;
      if (used++ >= PLACE_FALLBACK_MAX) break;
      try { g.universeId = await guarded(() => deps.placeUniverse(g.placeId), deps, signal); }
      catch (e) { if (isAbort(e)) return result(true, 0); /* leave null */ }
      emit("places", used, Math.min(games.length, PLACE_FALLBACK_MAX));
      await deps.sleep(PAUSE_MS, signal).catch(() => {});
    }
  }

  // 3. each game's badge list, sequential and paced; failures retried in up to RETRY_ROUNDS later rounds
  const todo = games.filter((g) => g.universeId !== null);
  let done = 0;
  emit("totals", 0, todo.length);
  let pending = todo;
  for (let round = 0; round <= RETRY_ROUNDS && pending.length > 0 && !aborted(); round++) {
    if (round > 0) { await deps.sleep(ROUND_DELAY_MS * round, signal).catch(() => {}); if (aborted()) break; }
    const failed: Game[] = [];
    for (const g of pending) {
      if (aborted()) break;
      try {
        const all: UniBadge[] = [];
        let c = "", pages = 0, truncated = false;
        for (;;) {
          const page = await guarded(() => deps.universeBadgesPage(g.universeId as number, c), deps, signal);
          all.push(...page.data);
          c = page.nextPageCursor ?? "";
          if (!c) break;
          if (++pages >= MAX_UNIVERSE_PAGES) { truncated = true; break; }
          await deps.sleep(PAUSE_MS, signal).catch(() => {});
        }
        if (truncated) { g.truncated = true; g.total = null; g.attTotal = null; }
        else { const s = splitBadges(all, ownedByPlace.get(g.placeId) ?? new Set()); g.total = s.total; g.owned = s.owned; g.attTotal = s.attTotal; g.attOwned = s.attOwned; }
        done++;
        emit("totals", done, todo.length);
      } catch (e) {
        if (isAbort(e)) break;
        if (!(e instanceof Refused)) failed.push(g);   // a refusal is a real answer: not retried
      }
      await deps.sleep(PAUSE_MS, signal).catch(() => {});
    }
    pending = failed;
  }
  if (aborted()) return result(true, pending.length);
  emit("done", done, todo.length);
  return result(false, games.filter((g) => g.total === null && !g.truncated).length);
}
