// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. Roxtra-ref/rogold-deob/src/main-deferred/chunk-129.js:175-259 (obtainable rule v/x, per-game figure F/H/Pe), 528-733 (ae walker: 100 per page, 15000 cap, group by place, 2 retry rounds x 5 s), 734-772 (te sort), 391-412 (ve badge sort), 796-806 (7 day cache, 24 h stale); chunk-276.js:3370-3420 (sort names, obtainable switch)
// Game completion: pure logic (no DOM, no fetch), unit-tested in test/unit/completion.test.mjs.
// RoGold took each game's badge totals from its own backend (games/badge-completion): NOT ported. Roxtra reads the public
// badges.roblox.com/v1/universes/{id}/badges list instead, so these functions take that list.

export const PER_PAGE = 100;          // badges.roblox.com page size
export const MAX_OWNED = 15_000;      // RoGold Y: stop reading a user's badges after this many
export const MAX_UNIVERSE_PAGES = 10; // Roxtra: a game with more than 1000 badges is shown without a total (RoGold: backend "truncated")
export const RETRY_ROUNDS = 2;        // RoGold _: failed games are tried again this many rounds
export const RETRY_DELAY = 5_000;     // RoGold Z: wait Z x round before a retry round
export const CACHE_MS = 7 * 86_400_000; // RoGold R: a finished scan is reused for 7 days
export const STALE_MS = 86_400_000;   // RoGold W: after a day the card offers Refresh more strongly
export const MIN_AWARDED = 2;         // RoGold q: a badge counts as obtainable when enabled and won by more than 2 players
export const CACHE_USERS = 10;        // Roxtra: keep scans of at most 10 profiles

export type Badge = {
  id: number; name: string; desc: string; enabled: boolean; iconId: number;
  awarded: number; rate: number; created?: string;
};
export type OwnedBadge = Badge & { placeId: number; order: number }; // order: position in the user's newest-first list
export type Game = {
  placeId: number; universeId: number | null; name: string;
  owned: number[];            // owned badge ids, newest first
  ownedObtainable: number;    // owned badges that are obtainable (when the total is known)
  total: number | null;       // every badge of the game (null: unknown or too many)
  obtainable: number | null;  // enabled badges won by more than MIN_AWARDED players
  recent: number;             // smallest `order` of an owned badge: lower = earned more recently
};
export type Mode = "obtainable" | "all";
export type SortBy = "completion" | "badges" | "name" | "recent";
export type Figure = { owned: number; total: number | null; percent: number | null };

const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** One badge row from either badges list. null when it has no usable id. */
export function parseBadge(r: unknown): Badge | null {
  const o = r as Record<string, unknown> | null;
  if (!o || typeof o !== "object") return null;
  const id = num(o.id);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const st = (o.statistics ?? {}) as Record<string, unknown>;
  return {
    id, name: str(o.displayName) || str(o.name) || `Badge ${id}`, desc: str(o.displayDescription) || str(o.description),
    enabled: o.enabled !== false, iconId: num(o.displayIconImageId, num(o.iconImageId)),
    awarded: Math.max(0, num(st.awardedCount)), rate: Math.max(0, num(st.winRatePercentage)), created: str(o.created) || undefined,
  };
}

/** A page of badges.roblox.com/v1/users/{id}/badges: owned badges with the place that awards them. `start` = rows already read. */
export function parseOwnedPage(r: unknown, start: number): { rows: OwnedBadge[]; next: string | null } {
  const o = r as { data?: unknown; nextPageCursor?: unknown } | null;
  const rows: OwnedBadge[] = [];
  if (Array.isArray(o?.data)) {
    for (const d of o.data) {
      const b = parseBadge(d);
      const aw = (d as { awarder?: { id?: unknown; type?: unknown } })?.awarder;
      const placeId = num(aw?.id);
      if (!b || !Number.isSafeInteger(placeId) || placeId <= 0) continue;
      rows.push({ ...b, placeId, order: start + rows.length });
    }
  }
  const next = typeof o?.nextPageCursor === "string" && o.nextPageCursor ? o.nextPageCursor : null;
  return { rows, next };
}

/** A page of badges.roblox.com/v1/universes/{id}/badges. */
export function parseUniversePage(r: unknown): { rows: Badge[]; next: string | null } {
  const o = r as { data?: unknown; nextPageCursor?: unknown } | null;
  const rows = Array.isArray(o?.data) ? o.data.map(parseBadge).filter((b): b is Badge => !!b) : [];
  const next = typeof o?.nextPageCursor === "string" && o.nextPageCursor ? o.nextPageCursor : null;
  return { rows, next };
}

/** games/v1/games/multiget-place-details rows -> placeId -> { universeId, name }. */
export function parsePlaceDetails(r: unknown): Map<number, { universeId: number; name: string }> {
  const out = new Map<number, { universeId: number; name: string }>();
  if (!Array.isArray(r)) return out;
  for (const p of r) {
    const placeId = num(p?.placeId), universeId = num(p?.universeId);
    if (placeId > 0 && universeId > 0) out.set(placeId, { universeId, name: str(p?.name) });
  }
  return out;
}

/** RoGold v: a badge you can still get. */
export const isObtainable = (b: Pick<Badge, "enabled" | "awarded">) => b.enabled && b.awarded > MIN_AWARDED;

/** RoGold Q: rarity word for a win rate given as a fraction (0..1), as Roblox sends winRatePercentage. */
export function rarity(rate: number): string {
  const p = rate * 100;
  return p < 1 ? "Impossible" : p < 5 ? "Extreme" : p < 10 ? "Hard" : p < 25 ? "Challenging" : p < 50 ? "Moderate" : "Easy";
}

/** Group owned badges by the place that awards them (RoGold Ie), most owned first. */
export function groupGames(owned: OwnedBadge[], places: Map<number, { universeId: number; name: string }>): Game[] {
  const by = new Map<number, Game>();
  for (const b of owned) {
    let g = by.get(b.placeId);
    if (!g) {
      const p = places.get(b.placeId);
      g = { placeId: b.placeId, universeId: p?.universeId ?? null, name: p?.name || "Unknown game", owned: [], ownedObtainable: 0, total: null, obtainable: null, recent: b.order };
      by.set(b.placeId, g);
    }
    if (!g.owned.includes(b.id)) g.owned.push(b.id);
    g.recent = Math.min(g.recent, b.order);
  }
  return [...by.values()].sort((a, b) => b.owned.length - a.owned.length);
}

/** RoGold x + H: fill a game's totals from its full badge list. `all` null = the list was too long (total unknown). */
export function withTotals(g: Game, all: Badge[] | null): Game {
  if (!all) return { ...g, total: null, obtainable: null, ownedObtainable: 0 };
  const mine = new Set(g.owned);
  let obtainable = 0, ownedObtainable = 0;
  for (const b of all) {
    if (!isObtainable(b)) continue;
    obtainable++;
    if (mine.has(b.id)) ownedObtainable++;
  }
  return { ...g, total: all.length, obtainable, ownedObtainable };
}

/** RoGold F: the owned / total / percent a row shows in a mode. A game with no obtainable badges falls back to every badge. */
export function figure(g: Game, mode: Mode): Figure {
  if (mode === "obtainable" && g.obtainable !== null && g.obtainable > 0) {
    const owned = Math.min(g.ownedObtainable, g.obtainable);
    return { owned, total: g.obtainable, percent: (owned / g.obtainable) * 100 };
  }
  if (g.total === null || g.total <= 0) return { owned: g.owned.length, total: null, percent: null };
  const owned = Math.min(g.owned.length, g.total);
  return { owned, total: g.total, percent: (owned / g.total) * 100 };
}

/** RoGold te: sort a copy of the games. Ties fall back to badge count. */
export function sortGames(games: Game[], by: SortBy, mode: Mode): Game[] {
  const n = [...games];
  const count = (a: Game, b: Game) => b.owned.length - a.owned.length;
  if (by === "completion") {
    n.sort((a, b) => {
      const x = figure(a, mode).percent, y = figure(b, mode).percent;
      if (x !== null && y === null) return -1;
      if (x === null && y !== null) return 1;
      if (x !== null && y !== null && x !== y) return y - x;
      return count(a, b);
    });
  } else if (by === "badges") n.sort(count);
  else if (by === "name") n.sort((a, b) => a.name.localeCompare(b.name));
  else n.sort((a, b) => a.recent - b.recent);
  return n;
}

/** RoGold ve: owned first (newest award first when dates are known), then the rest from rarest to easiest. */
export function sortBadges<T extends Badge & { owned: boolean; awardedAt?: string }>(list: T[]): T[] {
  const t = (s?: string) => (s ? Date.parse(s) || 0 : 0);
  return [...list].sort((a, b) => {
    if (a.owned !== b.owned) return a.owned ? -1 : 1;
    if (a.owned) return t(b.awardedAt) - t(a.awardedAt);
    return a.rate - b.rate;
  });
}

/** Totals line for the whole scan, in the chosen mode. */
export function overall(games: Game[], mode: Mode): { games: number; badges: number; complete: number; percent: number | null } {
  let owned = 0, total = 0, complete = 0, badges = 0;
  for (const g of games) {
    badges += g.owned.length;
    const f = figure(g, mode);
    if (f.total === null) continue;
    owned += f.owned; total += f.total;
    if (f.total > 0 && f.owned >= f.total) complete++;
  }
  return { games: games.length, badges, complete, percent: total > 0 ? (owned / total) * 100 : null };
}

/** Progress 0..100 across the phases (RoGold weights: badges 0-15, places 15-30, totals 40-95, done 100). */
export function progress(phase: "badges" | "places" | "totals" | "done", done = 0, of = 0): number {
  if (phase === "done") return 100;
  if (phase === "badges") return Math.min(15, 5 + Math.min(10, done / 500));
  if (phase === "places") return 30;
  return 40 + (of > 0 ? Math.round((55 * done) / of) : 0);
}

export type Cached = { t: number; uid: number; badges: number; games: Game[] };

/** A stored scan, or null when it is missing, malformed or older than CACHE_MS. */
export function readCache(v: unknown, uid: number, now: number): Cached | null {
  const c = v as Cached | null;
  if (!c || typeof c !== "object" || c.uid !== uid || !Array.isArray(c.games) || typeof c.t !== "number") return null;
  if (now - c.t > CACHE_MS || c.t > now + 60_000) return null;
  return c;
}

/** Keep the newest CACHE_USERS scans: returns the storage keys to drop. */
export function evict(index: Record<string, number>, keep = CACHE_USERS): string[] {
  return Object.entries(index).sort((a, b) => b[1] - a[1]).slice(keep).map(([k]) => k);
}
