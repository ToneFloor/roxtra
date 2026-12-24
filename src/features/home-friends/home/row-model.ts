// Small rules of the Home page: ids in links, names of places, friends by status, the wheel, the width. No page and no network.
import { subplaceId, type Kind, type Presence } from "../data/presence";
import { isObj, list, num, text } from "../data/read";

// only the path counts: a query can hold the address of another profile
export const userIdFromHref = (href: string): number | null => num(/^[^?#]*\/users\/(\d+)(?=[/?#]|$)/.exec(href)?.[1]) || null;
export function universeFromHref(href: string | null | undefined): number | null {
  if (!href) return null;
  try { return num(new URL(href, "https://www.roblox.com").searchParams.get("universeId")) || null; } catch { return null; }
}

/** The places inside games these people are in: each once, ascending. */
export function subplaceIds(who: ReadonlyMap<number, Presence>): number[] {
  const ids = new Set<number>();
  who.forEach((p) => ids.add(subplaceId(p)));
  ids.delete(0); // in no place of their own
  return [...ids].sort((a, b) => a - b);
}
/** Roblox's answer about places, as place id to name. */
export const parsePlaceNames = (raw: unknown): Map<number, string> => new Map(list(raw).flatMap((row) => {
  const id = isObj(row) ? num(row["placeId"]) : 0, name = isObj(row) ? text(row["name"]).trim() : "";
  return id && name ? [[id, name] as const] : [];
}));

/** ms. The description of `home.subplace` promises it. */
export const PLACE_TTL = 600_000;
/** Far more than one row of friends needs: only a page that stays open for days gets here. */
export const PLACE_MAX = 1000;
export class PlaceNames {
  #known = new Map<number, { name: string; at: number }>(); // put in longest ago first
  get size(): number { return this.#known.size; }
  /** "": Roblox has no name for it. undefined: not known, or too old. */
  get(place: number, now: number): string | undefined {
    const k = this.#known.get(place);
    return k && now - k.at < PLACE_TTL ? k.name : undefined;
  }
  missing(places: readonly number[], now: number): number[] {
    const ask = new Set<number>();
    for (const id of places) if (id > 0 && this.get(id, now) === undefined) ask.add(id);
    return [...ask];
  }
  put(asked: readonly number[], found: ReadonlyMap<number, string>, now: number): void {
    const fresh = new Map(asked.map((id) => [id, { at: now, name: found.get(id) ?? "" }])), older = [...this.#known].filter(([id]) => !fresh.has(id));
    this.#known = new Map([...older, ...fresh].slice(-PLACE_MAX));
  }
}

/** Saved values of `home.friendsOrder`, besides "" for Roblox's order. */
export const FRIEND_ORDERS: string[] = ["studio,game,online,offline", "game,studio,online,offline", "game,online,studio,offline", "online,game,studio,offline"];
/** For CSS `order`: 1 to 4, 5 while the status is not known, 0 for Roblox's order. */
export function friendRank(order: unknown, kind: Kind | undefined): number {
  const kinds = FRIEND_ORDERS.find((known) => known === order)?.replace("game", "ingame").split(",");
  if (!kinds) return 0;
  const before = kinds.findIndex((k) => k === kind);
  return before < 0 ? kinds.length + 1 : before + 1;
}

/** Fingers on a touchpad never move quite straight, so a slanted turn stays with the row. */
export const wheelIsVertical = (dx: number, dy: number): boolean => Math.abs(dy) > Math.abs(dx) * 1.5;
/** Goes into the page's CSS, so only these three words give anything. */
export const homeWidth = (v: unknown): string | null => v === "wide" ? "1600px" : v === "wider" ? "1920px" : v === "fill" ? "none" : null;
