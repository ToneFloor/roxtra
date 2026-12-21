// What the inventory and favourites pages can list, and where Roblox lists it.

/** prices: sold in the catalog. fav, inv: on the favourites and inventory pages. */
export type Category = { id: number; label: string; group: string; prices: boolean; fav: boolean; inv: boolean };
export type Mode = "inventory" | "favorites";
export type Order = "Asc" | "Desc";

// Asset types as Roblox's own category list has them (checked 2026-12-15). 0 is ours: the Limiteds list, which has RAP.
// A mark after the id: "-" not in the catalog, "i" only in inventories, "f" only in favourites.
const TABLE: [string, string][] = [
  ["Limiteds", "0i Limiteds (with RAP)"],
  ["Accessories", "8 Head accessories|42 Face accessories|43 Neck|44 Shoulder|45 Front|46 Back|47 Waist|19 Gear|41 Hair"],
  ["Clothing", "64 T-shirts (layered)|65 Shirts (layered)|68 Sweaters|67 Jackets|66 Pants (layered)|69 Shorts|72 Skirts|70 Left shoe|71 Right shoe"],
  ["Classic clothing", "2 Classic T-shirts|11 Classic shirts|12 Classic pants"],
  ["Makeup", "88 Faces (makeup)|90 Eyes|89 Lips|77 Eyelashes|76 Eyebrows"],
  ["Emotes and animations", "61 Emotes|48 Climb|50 Fall|51 Idle|52 Jump|53 Run|54 Swim|55 Walk"],
  ["Other", "92 Backgrounds|16f Avatars|24- Animations|3- Audio|13- Decals|10- Models and packages|38- Plugins|40- Meshes|62- Video|9- Places|34-i Game passes|21-i Badges"],
];
export const CATEGORIES: Category[] = TABLE.flatMap(([group, list]) => list.split("|").map((t) => {
  const [, id, marks = "", label = ""] = /^(\d+)(\S*) (.*)$/.exec(t) ?? [];
  return { id: Number(id), label, group, prices: !marks.includes("-"), fav: !marks.includes("i"), inv: !marks.includes("f") };
}));
export const categoriesFor = (mode: Mode): Category[] => CATEGORIES.filter((c) => (mode === "favorites" ? c.fav : c.inv));
export const DEFAULT_CATEGORY: Record<Mode, number> = { inventory: 0, favorites: 8 };

/** /users/{id}/inventory and /users/{id}/favorites, also behind a language. */
export function parsePath(pathname: string): { uid: number; mode: Mode } | null {
  const m = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?users\/(\d{1,15})\/(inventory|favorites)(?:\/|$)/i.exec(pathname), uid = Number(m?.[1]);
  return m && uid > 0 ? { uid, mode: m[2]!.toLowerCase() as Mode } : null;
}

/** An id goes into an address only when it is one. */
function id(n: number, what: string): number {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error(`bad ${what}: ${n}`);
  return n;
}
const from = (cursor?: string | null) => (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "");
const INV = "https://inventory.roblox.com/", FAV = "https://catalog.roblox.com/v1/favorites/users/";
export const canViewUrl = (uid: number): string => `${INV}v1/users/${id(uid, "user id")}/can-view-inventory`;
export const inventoryUrl = (uid: number, type: number, cursor?: string | null, order: Order = "Desc"): string =>
  `${INV}v2/users/${id(uid, "user id")}/inventory/${id(type, "asset type")}?limit=100&sortOrder=${order}${from(cursor)}`;
export const collectiblesUrl = (uid: number, cursor?: string | null, order: Order = "Desc"): string =>
  `${INV}v1/users/${id(uid, "user id")}/assets/collectibles?limit=100&sortOrder=${order}${from(cursor)}`;
export const favoritesUrl = (uid: number, type: number, cursor?: string | null): string =>
  `${FAV}${id(uid, "user id")}/favorites/${id(type, "asset type")}/assets?limit=100${from(cursor)}`;
/** DELETE. Only after a confirm. */
export const unfavoriteUrl = (uid: number, assetId: number): string => `${FAV}${id(uid, "user id")}/assets/${id(assetId, "asset id")}/favorite`;
export const requestUrl = (mode: Mode, uid: number, cat: Category, cursor: string | null, order: Order): string =>
  mode === "favorites" ? favoritesUrl(uid, cat.id, cursor) : cat.id ? inventoryUrl(uid, cat.id, cursor, order) : collectiblesUrl(uid, cursor, order);

const PAGE: Record<number, string> = { 34: "game-pass", 21: "badges", 9: "games" };
export const itemLink = (cat: Category, assetId: number): string => `https://www.roblox.com/${PAGE[cat.id] ?? (cat.prices ? "catalog" : "library")}/${assetId}`;

/** Only when the setting is on, on your own favourites. */
export const canUnfavorite = (enabled: boolean, myId: number | null, pageUid: number, mode: Mode): boolean => enabled && mode === "favorites" && myId !== null && myId === pageUid;
