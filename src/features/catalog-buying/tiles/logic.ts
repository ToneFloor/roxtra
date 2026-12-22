// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:203858-203880
// (hover button set, one switch per button), src/main-1.js:144774-144789 (random server), src/main-deferred/chunk-169.js (rows of the hover controls).
// The rules of the buttons on game tiles. Pure.

/** Classic card, wide card, Roblox's newer tile (on a profile also items and communities), the row item around a community's game, a place under Favorites or Inventory, the rows at the end of a game's page (Roblox's and ours). */
export const TILE = 'li.game-card, li.grid-tile, div[id="collection-carousel-item"], li.list-item:has(>.game-tile), li.place-item, .game-carousel>.game-card-container';
/** The picture the buttons sit on. A tile without one gets none; Quick play keeps it. */
export const THUMB = '.game-card-thumb-container, [data-testid="sdui-tile-image-container"], .featured-game-icon-container, .thumbnail-2d-container';

export const TILE_KEYS = {
  on: "discover.tileButtons", playlist: "discover.tilePlaylist", hide: "discover.tileHide", random: "discover.tileRandom",
  play: "discover.tilePlay", info: "discover.tileInfo", servers: "discover.tileServers", friends: "discover.tileFriends",
} as const;
export type TileCfg = Record<keyof typeof TILE_KEYS, boolean>;
/** Every button is off while the master switch is; no button at all counts as off. */
export function tileCfg(s: Readonly<Record<string, unknown>>): TileCfg {
  const on = s[TILE_KEYS.on] === true, out = Object.fromEntries(Object.entries(TILE_KEYS).map(([k, id]) => [k, on && s[id] === true])) as TileCfg;
  out.on = on && Object.entries(out).some(([k, v]) => k !== "on" && v);
  return out;
}

const posId = (v: unknown): number => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
/** From the tile's link: the query, the path, or the id of the logged-out card's link (a universe). 0: unknown. */
export function tileIds(href: string | null | undefined, linkId?: string | null): { placeId: number; universeId: number } {
  const h = href ?? "", q = (k: string) => posId(new RegExp(`[?&]${k}=(\\d+)(?:&|#|$)`).exec(h)?.[1]);
  return { placeId: q("placeId") || posId(/\/games\/(\d+)(?:[/?#]|$)/.exec(h)?.[1]), universeId: q("universeId") || (linkId && /^\d+$/.test(linkId) ? posId(linkId) : 0) };
}

/** Presence as core and Home give it. */
type Where = { readonly userId: number; readonly kind: string; readonly placeId: number | null; readonly rootPlaceId: number | null; readonly universeId: number | null; readonly gameId: string | null };
/** Friends in this game: same universe, or the same place when Roblox hides the universe. Joinable ones first, then by id, so the row never shuffles. */
export const friendsInGame = <P extends Where>(all: Iterable<P>, g: { placeId: number; universeId: number }): P[] => [...all]
  .filter((p) => p.kind === "ingame" && ((g.universeId && p.universeId === g.universeId) || (g.placeId && (p.rootPlaceId === g.placeId || p.placeId === g.placeId))))
  .sort((a, b) => Number(!!b.gameId) - Number(!!a.gameId) || a.userId - b.userId);
export const stackOf = <T>(list: readonly T[], max = 3): { shown: T[]; more: number } => ({ shown: list.slice(0, max), more: Math.max(0, list.length - max) });

/** Older than this: asked again on the next hover, never on a timer. */
export const PRESENCE_STALE_MS = 120_000;
export const isStale = (at: number | undefined, now: number): boolean => !at || now - at > PRESENCE_STALE_MS;

/** The game page with Roblox's server list open. */
export const serversUrl = (placeId: number): string => `https://www.roblox.com/games/${placeId}/#!/game-instances`;
/** 1234 is "1.2K". "-" when unknown. */
export function shortCount(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n) || n < 0) return "-";
  if (n < 1000) return String(Math.floor(n));
  const [d, s] = n < 1e6 ? [1e3, "K"] : n < 1e9 ? [1e6, "M"] : [1e9, "B"], v = n / (d as number);
  return `${v < 100 ? Math.floor(v * 10) / 10 : Math.floor(v)}${s}`;
}

/** Hide and Undo for one game, one save at a time. Whatever was pressed last is what ends up stored. Rejects when the last wish could not be saved. */
export function lastWins(save: (hidden: boolean) => Promise<unknown>, stored = false): (hidden: boolean) => Promise<void> {
  let want = stored, now = stored, run: Promise<void> | null = null;
  const work = async () => {
    while (now !== want) {
      const next = want;
      try { await save(next); now = next; } catch (e) { if (want === next) { want = now; throw e; } } // not saved, and already unwanted: nothing to do
    }
  };
  return (hidden) => { want = hidden; return run ??= work().finally(() => { run = null; }); };
}
