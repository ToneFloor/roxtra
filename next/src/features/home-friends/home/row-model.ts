// The friends row on Home: places inside games, the order by status, and "Games you develop". Rules only.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:112157-112182 (friends order), src/main-deferred/chunk-153.js:296-345 (place names)
import { subplaceId, type Kind, type Presence } from "../data/presence";
import { isObj, list, num, text } from "../data/read";

/** `/users/123/profile`, any host and language, -> 123. */
export const userIdFromHref = (href: string): number | null => num(/\/users\/(\d+)(?:\/|$|\?)/.exec(href)?.[1]) || null;

// ── places inside a game ──
export const subplaceIds = (who: ReadonlyMap<number, Presence>): number[] => [...new Set([...who.values()].map(subplaceId).filter(Boolean))].sort((a, b) => a - b);
export const parsePlaceNames = (raw: unknown): Map<number, string> => new Map(list(raw).filter(isObj).map((r) => [num(r["placeId"]), text(r["name"]).trim()] as const).filter(([place, name]) => place && name));
export const PLACE_TTL = 600_000, PLACE_MAX = 1000;
/** Names for 10 minutes, 1000 at most, oldest out first. A place without a name is remembered as "", so it is not asked again. */
export class PlaceNames {
  private m = new Map<number, { n: string; t: number }>();
  get(place: number, now: number): string | undefined { const e = this.m.get(place); return e && now - e.t < PLACE_TTL ? e.n : undefined; }
  missing(places: readonly number[], now: number): number[] { return [...new Set(places)].filter((p) => num(p) && this.get(p, now) === undefined); }
  put(asked: readonly number[], found: ReadonlyMap<number, string>, now: number): void {
    for (const p of asked) { this.m.delete(p); this.m.set(p, { n: found.get(p) ?? "", t: now }); }
    for (const p of this.m.keys()) { if (this.m.size <= PLACE_MAX) break; this.m.delete(p); }
  }
  get size() { return this.m.size; }
}
export const subNamesByUser = (who: ReadonlyMap<number, Presence>, names: PlaceNames, now: number): Map<number, string> =>
  new Map([...who].map(([user, p]) => [user, names.get(subplaceId(p), now) ?? ""] as const).filter(([, n]) => n));

// ── order by status ──
export const FRIEND_ORDERS = ["studio,game,online,offline", "game,studio,online,offline", "game,online,studio,offline", "online,game,studio,offline"];
/** 1 to 4 by status, 5 when it is not known yet, 0 to leave Roblox's order. */
export function friendRank(order: unknown, kind: Kind | undefined): number {
  if (typeof order !== "string" || !FRIEND_ORDERS.includes(order)) return 0;
  const i = kind ? order.split(",").indexOf(kind === "ingame" ? "game" : kind) : -1;
  return i < 0 ? 5 : i + 1;
}
/** The wheel over the row belongs to the page when it is mostly vertical. */
export const wheelIsVertical = (dx: number, dy: number): boolean => Math.abs(dy) > Math.abs(dx);

// ── games you develop ──
/** `visits` null: Roblox did not say. */
export type DevGame = { universeId: number; placeId: number; name: string; visits: number | null; updated: string };
export function normalizeDevGames(rows: unknown): DevGame[] {
  const all = list(rows).filter(isObj).map((r) => ({ universeId: num(r["id"]), placeId: isObj(r["rootPlace"]) ? num(r["rootPlace"]["id"]) : 0, name: text(r["name"]).trim(), visits: typeof r["placeVisits"] === "number" && r["placeVisits"] >= 0 ? r["placeVisits"] : null, updated: text(r["updated"]) }));
  const at = (g: DevGame) => Date.parse(g.updated) || 0;
  return [...new Map(all.filter((g) => g.universeId && g.name).reverse().map((g) => [g.universeId, g])).values()].sort((a, b) => at(b) - at(a) || a.universeId - b.universeId);
}
/** 1234 -> "1.2K". Rounded down, so it never says more than there is. */
export function compact(n: number): string {
  const [size, unit] = ([[1e9, "B"], [1e6, "M"], [1e3, "K"]] as const).find(([s]) => n >= s) ?? [1, ""];
  return `${unit ? Math.floor((n / size) * 10) / 10 : Math.floor(n)}${unit}`;
}
/** Roblox Studio's own link. Only numbers go in; the browser asks before it opens Studio. */
export const studioUrl = (place: unknown, universe?: unknown): string | null => num(place) ? `roblox-studio:1+launchmode:edit+task:EditPlace+placeId:${num(place)}${num(universe) ? `+universeId:${num(universe)}` : ""}` : null;
/** Only the listed widths reach the page's CSS. */
export const homeWidth = (v: unknown): string | null => ({ wide: "1600px", wider: "1920px", fill: "none" } as Record<string, string>)[String(v)] ?? null;

/** "12.3K playing". Short, the same in every language. */
export function playingText(n: number): string {
  if (!(n >= 0) || !Number.isFinite(n)) return "";
  const [size, unit] = n >= 1e6 ? [1e6, "M"] : n >= 1e3 ? [1e3, "K"] : [1, ""];
  return `${unit ? (n / Number(size)).toFixed(n >= 10 * Number(size) ? 0 : 1).replace(/\.0$/, "") : Math.trunc(n)}${unit} playing`;
}
/** The game id in a tile's link. */
export function universeFromHref(href: string | null | undefined): number | null { try { return href ? num(new URL(href, "https://www.roblox.com").searchParams.get("universeId")) || null : null; } catch { return null; } }
