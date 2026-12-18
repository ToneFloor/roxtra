// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:203858-203880 (hover button set + per-button switches), src/main-1.js:144774-144789 (random server: open servers, random pick), src/main-deferred/chunk-169.js:3121-3135 + 3380-3480 (hover controls layout: top row, bottom row)
// Pure helpers for the game tile hover buttons (src/content/tileHover.ts gate, src/content/tileButtons.ts overlay). No DOM, no network,
// no chrome.*: unit tested (test/unit/tiles.test.mjs).
import type { Presence } from "./home";

/** Game tiles (same set as quick play): classic `li.game-card`, signed-in SDUI `div#collection-carousel-item`, wide `li.grid-tile`. */
export const TILE = 'li.game-card, li.grid-tile, div[id="collection-carousel-item"]';
/** The picture the overlay sits on (first match inside the tile). A tile without one gets no overlay (quick play keeps it). */
export const THUMB = '.game-card-thumb-container, [data-testid="sdui-tile-image-container"], .featured-game-icon-container, .thumbnail-2d-container';

/** Settings: the master switch and one switch per button. Every sub-switch is off while the master is off. */
export const TILE_KEYS = {
  on: "discover.tileButtons", playlist: "discover.tilePlaylist", hide: "discover.tileHide", random: "discover.tileRandom",
  play: "discover.tilePlay", info: "discover.tileInfo", servers: "discover.tileServers", friends: "discover.tileFriends",
} as const;
export type TileCfg = Record<keyof typeof TILE_KEYS, boolean>;

export function tileCfg(s: Record<string, unknown>): TileCfg {
  const on = s[TILE_KEYS.on] === true;
  const out = {} as TileCfg;
  for (const [k, id] of Object.entries(TILE_KEYS) as [keyof TileCfg, string][]) out[k] = on && s[id] === true;
  // nothing to show: behave as off (no listener work, quick play keeps every card)
  out.on = on && Object.entries(out).some(([k, v]) => k !== "on" && v);
  return out;
}
/** Changes only when what the overlay draws changes (the overlay is rebuilt then). */
export const cfgKey = (c: TileCfg) => (Object.keys(TILE_KEYS) as (keyof TileCfg)[]).map((k) => (c[k] ? 1 : 0)).join("");

const posId = (v: unknown): number => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };

/** Place and universe of a tile from its link. Logged-out cards carry the universe as the link id (`a.game-card-link#<universeId>`),
 *  SDUI tiles carry both as query parameters; a plain `/games/<placeId>/name` link gives the place only. 0 = unknown. */
export function tileIds(href: string | null | undefined, linkId?: string | null): { placeId: number; universeId: number } {
  const h = href ?? "";
  const q = (k: string) => posId(new RegExp(`[?&]${k}=(\\d+)(?:&|#|$)`).exec(h)?.[1]);
  const placeId = q("placeId") || posId(/\/games\/(\d+)(?:[/?#]|$)/.exec(h)?.[1]);
  const universeId = q("universeId") || (linkId && /^\d+$/.test(linkId) ? posId(linkId) : 0);
  return { placeId, universeId };
}

/** Friends whose presence says they are in this game (same universe, or the same root/start place when Roblox hid the universe).
 *  In-game friends with a joinable server first, then by id (stable order, so the stack does not shuffle between hovers). */
export function friendsInGame(presence: Iterable<Presence>, g: { placeId: number; universeId: number }): Presence[] {
  const out: Presence[] = [];
  for (const p of presence) {
    if (p.kind !== "ingame") continue;
    const hit = (g.universeId && p.universeId === g.universeId) || (g.placeId && (p.rootPlaceId === g.placeId || p.placeId === g.placeId));
    if (hit) out.push(p);
  }
  return out.sort((a, b) => Number(!!b.gameId) - Number(!!a.gameId) || a.userId - b.userId);
}

/** At most `max` avatars, then "+N". */
export function stackOf<T>(list: T[], max = 3): { shown: T[]; more: number } {
  return { shown: list.slice(0, max), more: Math.max(0, list.length - max) };
}

/** Presence older than this is asked again on the next hover (never on a timer). */
export const PRESENCE_STALE_MS = 120_000;
export const isStale = (at: number | undefined, now: number) => !at || now - at > PRESENCE_STALE_MS;

/** Hidden universes -> one CSS rule that hides their tiles in both markups (classic card and SDUI tile). The most recently hidden
 *  `cap` only: each id is two `:has()` selectors, and an old hide is the least likely to be on screen. */
export function hiddenTileCss(items: { universeId: number; at?: number }[], cap = 400): string {
  const ids = [...items].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).map((i) => posId(i.universeId)).filter(Boolean).slice(0, cap);
  if (!ids.length) return "";
  const sel = ids.flatMap((u) => [
    `li.game-card:has(a.game-card-link[id="${u}"])`,
    `:is(div[id="collection-carousel-item"],li.grid-tile):has(a[href*="universeId=${u}&"],a[href$="universeId=${u}"])`,
  ]);
  return `${sel.join(",")}{display:none!important}`;
}

/** The game page with Roblox's server list open (ROXTRA's server browser mounts in that tab). */
export const serversUrl = (placeId: number) => `https://www.roblox.com/games/${placeId}/#!/game-instances`;
export const startUrl = (placeId: number) => `roblox://experiences/start?placeId=${placeId}`;

/** Short counts for the player card: 1234 -> "1.2K". */
export function shortCount(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n) || n < 0) return "-";
  if (n < 1000) return String(Math.floor(n));
  const [d, s] = n < 1e6 ? [1e3, "K"] : n < 1e9 ? [1e6, "M"] : [1e9, "B"];
  const v = n / d;
  return (v < 100 ? Math.floor(v * 10) / 10 : Math.floor(v)).toString() + s;
}
