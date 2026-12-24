// What counts as a game card, and the small rules of its buttons. Only computes.
import type { Presence } from "../../../core/lookups";

/** Roblox's game cards: classic, wide, the newer tile (many share that id), a community's game, Favorites and Inventory, and the rows, full lists and first
 *  hit of a search, where the container itself is the card. */
export const TILE = "li.game-card,li.hover-game-tile,[id=collection-carousel-item],li:has(>.game-tile),li.place-item,.game-carousel>.game-card-container,.game-grid>.game-card-container";
/** The picture on one. */
export const THUMB = '.game-card-thumb-container,[data-testid="sdui-tile-image-container"],.featured-game-icon-container,.thumbnail-2d-container';

type Ids = { placeId: number; universeId: number };
const digits = (v: string | null | undefined): number => { const n = /^\d+$/.test(v ?? "") ? Number(v) : 0; return Number.isSafeInteger(n) ? n : 0; };
/** `linkId`: the link's own id, on classic cards the universe. 0: unknown. */
export function tileIds(href: string | null | undefined, linkId?: string | null): Ids {
  const [, path = "", query = ""] = /^([^?#]*)(?:\?([^#]*))?/.exec(href ?? "") ?? [], q = new URLSearchParams(query);
  return { placeId: digits(q.get("placeId")) || digits(/\/games\/(\d+)(?:\/|$)/i.exec(path)?.[1]), universeId: digits(q.get("universeId")) || digits(linkId) };
}

type Who = Pick<Presence, "userId" | "kind" | "placeId" | "rootPlaceId" | "universeId" | "gameId">;
/** Who plays this game now. A server you can join comes first; ids keep the rest in place, so no face jumps. */
export function friendsInGame<P extends Who>(all: Iterable<P>, game: Ids): P[] {
  const joinable: P[] = [], others: P[] = [];
  for (const p of all) {
    if (p.kind !== "ingame") continue;
    // the place counts too: Roblox can hide the universe, and a card can link to a place inside a game
    const here = game.universeId > 0 && game.universeId === p.universeId || game.placeId > 0 && [p.placeId, p.rootPlaceId].includes(game.placeId);
    if (here) (p.gameId ? joinable : others).push(p);
  }
  return [joinable, others].flatMap((group) => group.sort((a, b) => a.userId - b.userId));
}

const FACES = 4; // with "+N" about 100 px, as they overlap: fits on the smallest cards
export function stackOf<T>(list: readonly T[], max = FACES): { shown: T[]; more: number } {
  const shown = list.slice(0, max);
  return { shown, more: list.length - shown.length };
}

/** The setting's description promises two minutes. */
export const PRESENCE_STALE_MS = 120_000;
/** Never asked counts as asked endlessly long ago. */
export const isStale = (at = -Infinity, now: number): boolean => now > at + PRESENCE_STALE_MS;

export const serversUrl = (placeId: number): string => `https://www.roblox.com/games/${placeId}/#!/game-instances`;

/** One save at a time, and what was pressed last is what ends up stored. Rejects when the save of the last wish fails; then the wish is what is stored again. */
export function lastWins(save: (on: boolean) => Promise<unknown>, stored = false): (on: boolean) => Promise<void> {
  let want = stored, busy = false, run = Promise.resolve();
  const go = async () => {
    busy = true;
    try {
      while (want !== stored) {
        const on = want;
        try { await save(on); stored = on; } catch (e) { if (want === on) { want = stored; throw e; } }
      }
    } finally { busy = false; }
  };
  return (on) => { want = on; if (!busy) run = go(); return run; };
}
