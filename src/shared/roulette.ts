// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-207.js:2213-2280 (get-sorts endpoint + schema), 3405-3445 (sort paging, max 10 pages), 3876-3925 (W: Games sorts with games, "Top N" steps, random pick, 1.2 s spin), 3926-3990 (banner + entry wording)
// Discovery Roulette, pure half: read Roblox's chart sorts (apis.roblox.com/explore-api/v1/get-sorts, the list /charts itself shows),
// keep the game sorts, offer "Top N" depths and pick one random game. No RoGold backend is involved.

export type RouletteGame = { universeId: number; rootPlaceId: number; name: string; playerCount?: number; up?: number; down?: number };
export type RouletteSort = { id: string; name: string; games: RouletteGame[] };

/** RoGold's depth steps; the full length of the chart is always the last choice. */
export const TOP_STEPS = [10, 25, 50, 100, 200, 300, 400, 500, 750, 1000, 2000, 3000, 4000, 5000, 7500, 10000];
export const SPIN_MS = 1200;
export const MAX_PAGES = 10;

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** One get-sorts page -> the game sorts that have playable entries (sponsored rows dropped). Tolerant of missing fields. */
export function parseSorts(page: unknown): RouletteSort[] {
  const sorts = (page as { sorts?: unknown[] } | null)?.sorts;
  if (!Array.isArray(sorts)) return [];
  const out: RouletteSort[] = [];
  for (const s of sorts as Record<string, unknown>[]) {
    if (!s || s.contentType !== "Games" || !Array.isArray(s.games)) continue;
    const games: RouletteGame[] = [];
    const seen = new Set<number>();
    for (const g of s.games as Record<string, unknown>[]) {
      const universeId = num(g?.universeId), rootPlaceId = num(g?.rootPlaceId);
      if (!universeId || !rootPlaceId || g.isSponsored === true || seen.has(universeId)) continue;
      seen.add(universeId);
      games.push({ universeId, rootPlaceId, name: typeof g.name === "string" && g.name.trim() ? g.name.trim() : `Experience ${universeId}`,
        playerCount: num(g.playerCount), up: num(g.totalUpVotes), down: num(g.totalDownVotes) });
    }
    if (!games.length) continue;
    const id = typeof s.sortId === "string" && s.sortId ? s.sortId : String(s.id ?? out.length);
    out.push({ id, name: typeof s.sortDisplayName === "string" && s.sortDisplayName.trim() ? s.sortDisplayName.trim() : id, games });
  }
  return out;
}

/** Add a later page's sorts; a sort id that repeats keeps the first one. */
export function mergeSorts(into: RouletteSort[], more: RouletteSort[]): RouletteSort[] {
  const ids = new Set(into.map((s) => s.id));
  return [...into, ...more.filter((s) => !ids.has(s.id))];
}

/** "Top N" choices for a chart of `len` games: every step below len, then len itself. */
export function topChoices(len: number): number[] {
  if (len <= 0) return [];
  return [...TOP_STEPS.filter((n) => n < len), len];
}

/** A random game among the first `top` of `sort` (`rand` in [0,1)); avoids repeating `last` when there is another choice. */
export function pick(sort: RouletteSort | undefined, top: number, rand: () => number = Math.random, last?: number): RouletteGame | null {
  const pool = sort?.games.slice(0, Math.max(1, Math.floor(top))) ?? [];
  if (!pool.length) return null;
  const choices = pool.length > 1 && last !== undefined ? pool.filter((g) => g.universeId !== last) : pool;
  return choices[Math.min(choices.length - 1, Math.floor(rand() * choices.length))];
}

/** get-sorts URL. sessionId is a fresh random id per open (as Roblox's page does); device/country follow the page's own filters. */
export function sortsUrl(sessionId: string, search: string, pageToken = ""): string {
  const q = new URLSearchParams(search);
  const p = new URLSearchParams({ sessionId });
  const device = q.get("device"), country = q.get("country");
  if (device && /^[a-z_]{1,24}$/.test(device)) p.set("device", device);
  if (country && /^[a-z]{2,3}$|^all$/.test(country)) p.set("country", country);
  if (pageToken) p.set("sortsPageToken", pageToken);
  return "https://apis.roblox.com/explore-api/v1/get-sorts?" + p.toString();
}

export const likePct = (g: RouletteGame): number | null => (g.up !== undefined && g.down !== undefined && g.up + g.down > 0 ? Math.round((g.up / (g.up + g.down)) * 100) : null);
