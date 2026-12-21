// Discovery Roulette without page or requests: Roblox's own chart lists in, one random game out.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-207.js:2213-2280 (the endpoint), 3405-3445 (paging), 3876-3925 (depth steps, the pick)
export type RouletteGame = { universeId: number; rootPlaceId: number; name: string; playerCount?: number | undefined; up?: number | undefined; down?: number | undefined };
export type RouletteSort = { id: string; name: string; games: RouletteGame[] };
export const TOP_STEPS = [10, 25, 50, 100, 200, 300, 400, 500, 750, 1000, 2000, 3000, 4000, 5000, 7500, 10000], MAX_PAGES = 10;

type Obj = Record<string, unknown>;
const list = (v: unknown): Obj[] => Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : [];
const num = (v: unknown): number | undefined => typeof v === "number" && Number.isFinite(v) ? v : undefined, text = (v: unknown): string => typeof v === "string" ? v.trim() : "";

/** The game charts of one answer. Sponsored games are ads, not charts. */
export function parseSorts(page: unknown): RouletteSort[] {
  const out: RouletteSort[] = [];
  for (const s of list((page as Obj | null)?.["sorts"])) {
    const games = new Map<number, RouletteGame>();
    if (s["contentType"] === "Games") for (const g of list(s["games"])) {
      const universeId = num(g["universeId"]), rootPlaceId = num(g["rootPlaceId"]);
      if (universeId && rootPlaceId && g["isSponsored"] !== true && !games.has(universeId)) games.set(universeId, { universeId, rootPlaceId, name: text(g["name"]) || `Experience ${universeId}`, playerCount: num(g["playerCount"]), up: num(g["totalUpVotes"]), down: num(g["totalDownVotes"]) });
    }
    const id = text(s["sortId"]) || String(s["id"] ?? out.length);
    if (games.size) out.push({ id, name: text(s["sortDisplayName"]) || id, games: [...games.values()] });
  }
  return out;
}
export const mergeSorts = (into: readonly RouletteSort[], more: readonly RouletteSort[]): RouletteSort[] => [...into, ...more.filter((s) => !into.some((x) => x.id === s.id))];
/** "Top 10", "Top 25"... below the length, then all of them. */
export const topChoices = (len: number): number[] => len <= 0 ? [] : [...TOP_STEPS.filter((n) => n < len), len];
/** Not `last` again, when there is anything else. */
export function pick(sort: RouletteSort | undefined, top: number, rand: () => number = Math.random, last?: number): RouletteGame | null {
  const pool = sort?.games.slice(0, Math.max(1, Math.floor(top))) ?? [], fresh = pool.length > 1 ? pool.filter((g) => g.universeId !== last) : pool;
  return fresh[Math.min(fresh.length - 1, Math.floor(rand() * fresh.length))] ?? null;
}
/** The page's own device and country filters go along. */
export function sortsUrl(sessionId: string, search: string, pageToken = ""): string {
  const page = new URLSearchParams(search), q = new URLSearchParams({ sessionId }), device = page.get("device") ?? "", country = page.get("country") ?? "";
  if (/^[a-z_]{1,24}$/.test(device)) q.set("device", device);
  if (/^([a-z]{2,3}|all)$/.test(country)) q.set("country", country);
  if (pageToken) q.set("sortsPageToken", pageToken);
  return `https://apis.roblox.com/explore-api/v1/get-sorts?${q}`;
}
export const likePct = (g: RouletteGame): number | null => { const all = (g.up ?? 0) + (g.down ?? 0); return g.up === undefined || g.down === undefined || !all ? null : Math.round(g.up / all * 100); };
