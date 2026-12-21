// Where the full editor's items come from: the tabs, Roblox's addresses, and its answers into cards. Pure: no page, no requests.
// Adapted from RoAvatar (GPL-3.0) src/react/itemCategory.tsx and roavatar-renderer's sorts, https://github.com/steinann/RoAvatar. Modified for Roxtra.
import { classify, isLimitedInfo, type PriceInfo } from "../look/cost";
import { UnreadableError } from "../look/read";
import { isObj, needId, posInt } from "../look/types";

export type CardKind = "Asset" | "Bundle" | "Outfit" | "Look" | "Avatar";
/** `type`: Roblox's number for the kind of asset, bundle or outfit. `id` of a look is a text. */
export type Card = { kind: CardKind; id: number | string; name: string; type: number; /** What is inside, when Roblox says it. */ items?: number[]; /** undefined: not told. */ price?: PriceInfo; creator?: string; /** ms. */ expires?: number };
export const cardKey = (c: Pick<Card, "kind" | "id">): string => `${c.kind}:${c.id}`;
/** Outfit kinds (avatar inventory) and bundle kinds (catalog) have different numbers. */
export const OUTFIT = { character: 1, head: 2, creation: 3, shoes: 4, animations: 5, makeup: 7 } as const;

type Fav = readonly [type: number, kind: "Asset" | "Bundle" | "Look"];
export type Tool = "colors" | "scale" | "head" | "emotes" | "device" | "looks" | "others";
/** One tab. own: Roblox's avatar inventory. list: the older inventory, one kind only. fav: one kind after the other. shop: the Marketplace. */
export type Tab = { label: string; own?: { types: readonly number[]; outfit?: true; sort: string }; list?: number; fav?: readonly Fav[]; shop?: string; tool?: Tool };
export type Group = { label: string; tabs: readonly Tab[] };

const CLOTHES = [11, 12, 2, 64, 65, 68, 67, 66, 69, 72, 70, 71], WORN = [8, 41, 42, 43, 44, 45, 46, 47, 19], LIMBS = [27, 29, 28, 30, 31], MOVES = [48, 50, 51, 52, 53, 54, 55];
const own = (label: string, types: readonly number[], sort = "1"): Tab => ({ label, own: { types, sort } });
const set = (label: string, types: readonly number[], sort = "1"): Tab => ({ label, own: { types, sort, outfit: true } });
const BY_KIND: readonly (readonly [string, readonly (readonly [string, readonly number[]])[]])[] = [
  ["Clothing", [["All", CLOTHES], ["Shirts", [11]], ["Pants", [12]], ["T-Shirts", [2]], ["Tops", [64, 65, 68]], ["Outerwear", [67]], ["Bottoms", [66, 69, 72]], ["Shoes", [70, 71]]]],
  ["Accessories", [["All", WORN], ["Hair", [41]], ["Head", [8]], ["Face", [42]], ["Neck", [43]], ["Shoulders", [44]], ["Front", [45]], ["Back", [46]], ["Waist", [47]], ["Gear", [19]]]],
];
const LIMB: readonly (readonly [string, number])[] = [["Torso", 27], ["Left arm", 29], ["Right arm", 28], ["Left leg", 30], ["Right leg", 31]];
const MOVE: readonly (readonly [string, number])[] = [["Idle", 51], ["Walk", 55], ["Run", 53], ["Jump", 52], ["Fall", 50], ["Swim", 54], ["Climb", 48]];
export const INVENTORY: readonly Group[] = [
  { label: "Recent", tabs: [own("Added", [], "recentAdded"), own("Worn", [], "2"), own("Accessories", WORN, "recentEquipped"), own("Clothing", CLOTHES, "recentEquipped"), own("Body", [...LIMBS, 17, 18, 79], "recentEquipped"), own("Animations", MOVES, "recentEquipped"), set("Characters", [OUTFIT.character], "recentEquipped")] },
  { label: "Avatars", tabs: [set("Creations", [OUTFIT.creation]), { label: "On this device", tool: "device" }, { label: "Published", tool: "looks" }, set("Purchased", [OUTFIT.character, OUTFIT.animations]), { label: "View others", tool: "others" }] },
  ...BY_KIND.map(([label, tabs]) => ({ label, tabs: tabs.map(([l, t]) => own(l, t)) })),
  { label: "Head", tabs: [set("Dynamic heads", [OUTFIT.head]), { label: "Shape", tool: "head" }, own("Hair", [41]), { label: "Heads", list: 17 }, { label: "Faces", list: 18 }] },
  { label: "Body", tabs: [{ label: "Skin colour", tool: "colors" }, { label: "Scale", tool: "scale" }, ...LIMB.map(([l, t]) => own(l, [t]))] },
  { label: "Makeup", tabs: [set("Looks", [OUTFIT.makeup]), own("Lip", [89]), own("Face", [88]), own("Eye", [90]), { label: "Eyebrows", list: 76 }, { label: "Eyelashes", list: 77 }] },
  { label: "Animations", tabs: [own("All", MOVES), { label: "Emotes", tool: "emotes" }, ...MOVE.map(([l, t]) => own(l, [t])), { label: "Mood", list: 78 }] },
  { label: "Special", tabs: [own("Background", [92]), own("Spawn effect", [97])] },
];
const fav = (label: string, types: readonly number[]): Tab => ({ label, fav: types.map((t) => [t, "Asset"] as const) });
const LOOKS: Fav = [0, "Look"], CHARACTERS: Fav = [1, "Bundle"], PACKS: Fav = [2, "Bundle"];
export const FAVORITES: readonly Group[] = [
  { label: "All", tabs: [{ label: "All", fav: [LOOKS, CHARACTERS, PACKS, ...[...WORN, ...CLOTHES, ...MOVES, 18, 17, ...LIMBS, 61, 76, 77, 78, 79, 88, 89, 90, 92].map((t) => [t, "Asset"] as const)] }] },
  { label: "Avatars", tabs: [{ label: "All", fav: [LOOKS, CHARACTERS, PACKS] }, { label: "Looks", fav: [LOOKS] }, { label: "Bundles", fav: [CHARACTERS] }, { label: "Animation packs", fav: [PACKS] }] },
  ...BY_KIND.map(([label, tabs]) => ({ label, tabs: tabs.map(([l, t]) => fav(l, t)) })),
  { label: "Head", tabs: [fav("All", [79, 41, 17, 18]), fav("Dynamic heads", [79]), fav("Hair", [41]), fav("Heads", [17]), fav("Faces", [18])] },
  { label: "Body", tabs: [fav("All", LIMBS), ...LIMB.map(([l, t]) => fav(l, [t]))] },
  { label: "Makeup", tabs: [fav("All", [89, 88, 90, 76, 77]), fav("Lip", [89]), fav("Face", [88]), fav("Eye", [90]), fav("Eyebrows", [76]), fav("Eyelashes", [77])] },
  { label: "Animations", tabs: [fav("All", [...MOVES, 61, 78]), fav("Emotes", [61]), ...MOVE.map(([l, t]) => fav(l, [t])), fav("Mood", [78])] },
  { label: "Special", tabs: [fav("Background", [92]), fav("Spawn effect", [97])] },
];
export const isPlain = (types: readonly number[]): boolean => types.length > 0;

// ── what the user looks for ──
export const SORTS = [["", "Relevance"], ["2", "Most popular"], ["1", "Most favorited"], ["3", "Recently published"], ["4", "Price, low to high"], ["5", "Price, high to low"]] as const;
export type Filter = { q: string; offSale: boolean; limited: boolean; creator: string; min: number | null; max: number | null; sort: string };
export const noFilter = (shop: boolean): Filter => ({ q: "", offSale: !shop, limited: false, creator: "", min: null, max: null, sort: "" });
/** Only a price, a sale state or a creator needs the catalog's row of an item. */
export const needsPrice = (f: Filter): boolean => !f.offSale || f.limited || !!f.creator.trim() || f.min !== null || f.max !== null;
export const isFiltered = (f: Filter, shop: boolean): boolean => !!f.q.trim() || needsPrice({ ...f, offSale: shop ? !f.offSale : f.offSale }) || !!f.sort;
/** An item whose price nobody told passes only when no price is asked for. */
export function passes(c: Card, f: Filter): boolean {
  const q = f.q.trim().toLowerCase(), by = f.creator.trim().toLowerCase();
  if (q && !c.name.toLowerCase().includes(q)) return false;
  if (by && (c.creator ?? "").toLowerCase() !== by) return false;
  if (f.limited && !isLimitedInfo(c.price)) return false;
  const { kind, price } = classify(c.price);
  if (!f.offSale && kind === "offsale") return false;
  return (f.min === null && f.max === null) || (price !== null && (f.min === null || price >= f.min) && (f.max === null || price <= f.max));
}

// ── addresses ──
const from = (base: string, p: Record<string, string | number | null | undefined>): string => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v !== null && v !== undefined && v !== "") s.set(k, String(v));
  return `${base}?${s}`;
};
export function ownUrl(o: NonNullable<Tab["own"]>, token: string): string {
  const s = new URLSearchParams({ sortOption: o.sort });
  if (token) s.set("pageToken", token);
  o.types.forEach((t, i) => { s.set(`itemCategories[${i}].ItemSubType`, String(t)); s.set(`itemCategories[${i}].ItemType`, o.outfit ? "Outfit" : "Asset"); });
  return `https://avatar.roblox.com/v1/avatar-inventory?${s}`;
}
export const HEAD_SHAPES_URL = "https://avatar.roblox.com/v1/avatar-inventory?sortOption=1&itemCategories%5B0%5D.ItemSubType=1&itemCategories%5B0%5D.ItemType=headshape";
export const listUrl = (uid: number, type: number, cursor: string): string => from(`https://inventory.roblox.com/v2/users/${needId(uid, "user")}/inventory/${needId(type, "asset type")}`, { sortOrder: "Desc", limit: 100, cursor });
export const favUrl = (uid: number, [type, kind]: Fav, cursor: string): string => kind === "Look" ? from("https://apis.roblox.com/look-api/v1/looks/favorites", { cursor, isPrevious: "false", limit: 20, lookType: "Avatar", userId: needId(uid, "user") })
  : from(`https://catalog.roblox.com/v1/favorites/users/${needId(uid, "user")}/favorites/${needId(type, "type")}/${kind === "Bundle" ? "bundles" : "assets"}`, kind === "Bundle" ? { cursor, itemsPerPage: 100, isPrevious: "false" } : { cursor, limit: 100 });
export const MENU_URL = "https://catalog.roblox.com/v1/search/navigation-menu-items";
/** The Marketplace's own "Avatars" page: looks other people published. */
export const AVATAR_TAB = "avatarTab";
export function shopUrl(taxonomy: string, f: Filter, cursor: string, all: boolean): string {
  if (taxonomy === AVATAR_TAB) return f.q.trim() ? from("https://apis.roblox.com/marketplace-widgets/v1/widgets/search", { query: f.q.trim() }) : from("https://apis.roblox.com/marketplace-widgets/v1/widgets", { context: AVATAR_TAB });
  return from("https://catalog.roblox.com/v2/search/items/details", { taxonomy, salesTypeFilter: f.limited ? 2 : 1, sortType: f.sort, categoryFilter: all && !isFiltered(f, true) ? 6 : null, keyword: f.q.trim(), creatorName: f.creator.trim(),
    minPrice: f.min, maxPrice: f.max, includeNotForSale: String(f.offSale), cursor, limit: 120 });
}
export const lookUrl = (id: string): string => `https://apis.roblox.com/look-api/v2/looks/${encodeURIComponent(id)}`;
export const myLooksUrl = (uid: number, cursor: string): string => from(`https://apis.roblox.com/look-api/v1/users/${needId(uid, "user")}/looks`, { limit: 50, cursor });

// ── answers ── a list that is not there is an error; a row we can't read is left out
export type Page = { cards: Card[]; next: string };
const bad = (what: string): never => { throw new UnreadableError(what); };
const rows = (raw: unknown, key: string): Record<string, unknown>[] => { const l = isObj(raw) ? raw[key] : null; return Array.isArray(l) ? l.filter(isObj) : bad("item list"); };
const word = (v: unknown, max = 200): string => (typeof v === "string" ? v.trim().slice(0, max) : ""), cursorOf = (raw: unknown, key: string): string => { const v = isObj(raw) ? raw[key] : null; return typeof v === "string" ? v : ""; };
const idsIn = (v: unknown): number[] | undefined => { const l = Array.isArray(v) ? v.filter(isObj).filter((x) => x["type"] === undefined || x["type"] === "Asset").flatMap((x) => posInt(x["id"]) ?? []) : []; return l.length ? l : undefined; };
const opt = <K extends string, V>(k: K, v: V | undefined) => (v === undefined || v === "" ? {} : { [k]: v } as Record<K, V>);
const numb = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

export function parseOwn(raw: unknown): Page {
  return { next: cursorOf(raw, "nextPageToken"), cards: rows(raw, "avatarInventoryItems").flatMap((x): Card[] => {
    const id = posInt(x["itemId"]), c = isObj(x["itemCategory"]) ? x["itemCategory"] : {}, type = numb(c["itemSubType"]) ?? 0, asset = c["itemType"] === 1, d = isObj(x["outfitDetail"]) ? idsIn(x["outfitDetail"]["assets"]) : undefined, until = Date.parse(word(x["expirationTime"]));
    return id ? [{ kind: asset ? "Asset" : "Outfit", id, name: word(x["itemName"]) || `#${id}`, type, ...opt("items", d), ...(Number.isFinite(until) ? { expires: until } : {}) }] : [];
  }) };
}
/** The head shapes the user owns. */
export const parseShapes = (raw: unknown): string[] => rows(raw, "avatarInventoryItems").flatMap((x) => word(x["headShape"], 60) || []);
export const parseList = (type: number) => (raw: unknown): Page => ({ next: cursorOf(raw, "nextPageCursor"), cards: rows(raw, "data").flatMap((x): Card[] => { const id = posInt(x["assetId"]); return id ? [{ kind: "Asset", id, name: word(x["assetName"]) || `#${id}`, type }] : []; }) });
/** Rows of the Marketplace and of favorite assets have the same fields. */
export function priceOf(x: Record<string, unknown>): PriceInfo {
  const r = x["itemRestrictions"], status = word(x["priceStatus"], 40);
  return { ...opt("price", numb(x["price"])), ...opt("lowestPrice", numb(x["lowestPrice"])), ...opt("lowestResalePrice", numb(x["lowestResalePrice"])), ...opt("priceStatus", status), ...(typeof x["isOffSale"] === "boolean" ? { isOffSale: x["isOffSale"] } : {}),
    ...(Array.isArray(r) ? { itemRestrictions: r.filter((s): s is string => typeof s === "string") } : {}) };
}
export function parseCatalog(raw: unknown): Page {
  return { next: cursorOf(raw, "nextPageCursor"), cards: rows(raw, "data").flatMap((x): Card[] => {
    const id = posInt(x["id"]), bundle = x["itemType"] === "Bundle";
    return id ? [{ kind: bundle ? "Bundle" : "Asset", id, name: word(x["name"]) || `#${id}`, type: numb(x[bundle ? "bundleType" : "assetType"]) ?? 0, price: priceOf(x), ...opt("creator", word(x["creatorName"], 60)), ...opt("items", idsIn(x["bundledItems"])) }] : [];
  }) };
}
export const parseFavBundles = (type: number) => (raw: unknown): Page => ({ next: cursorOf(raw, "nextCursor"), cards: rows(raw, "favorites").flatMap((x): Card[] => {
  const id = posInt(x["id"]), p = isObj(x["product"]) ? x["product"] : null, c = isObj(x["collectibleItemDetail"]) ? x["collectibleItemDetail"] : null;
  if (!id) return [];
  const price: PriceInfo = c ? { ...opt("price", numb(c["price"])), ...opt("lowestPrice", numb(c["lowestPrice"])), ...opt("lowestResalePrice", numb(c["lowestResalePrice"])), isOffSale: c["saleStatus"] === "OffSale", ...(c["collectibleItemType"] === "Limited" ? { itemRestrictions: ["Collectible"] } : {}) }
    : p ? { ...opt("price", p["isFree"] === true ? 0 : numb(p["priceInRobux"])), ...(p["isFree"] === true ? { priceStatus: "Free" } : {}), isOffSale: p["isForSale"] !== true && p["isFree"] !== true } : {};
  return [{ kind: "Bundle", id, name: word(x["name"]) || `#${id}`, type, price, ...opt("creator", isObj(x["creator"]) ? word(x["creator"]["name"], 60) : ""), ...opt("items", idsIn(x["items"])) }];
}) });
export const parseFavLooks = (raw: unknown): { ids: string[]; next: string } => ({ next: cursorOf(raw, "nextPageCursor"), ids: isObj(raw) && Array.isArray(raw["lookIds"]) ? raw["lookIds"].flatMap((x) => (typeof x === "string" || typeof x === "number" ? String(x).slice(0, 60) : [])) : bad("favorites") });
const lookCard = (id: string, name = ""): Card => ({ kind: "Look", id, name: name || "Look", type: 0 });
export const parseWidgets = (raw: unknown): Page => {
  const w = isObj(raw) ? raw["widgets"] : null;
  if (!isObj(w) && !Array.isArray(w)) return bad("looks");
  const all = Object.values(w).filter(isObj).flatMap((x) => (Array.isArray(x["content"]) ? x["content"].filter(isObj) : [])).filter((x) => x["type"] === "Look" && (typeof x["id"] === "string" || typeof x["id"] === "number"));
  return { next: "", cards: [...new Set(all.map((x) => String(x["id"]).slice(0, 60)))].map((id) => lookCard(id)) };
};
export const parseMyLooks = (raw: unknown): Page => ({ next: cursorOf(raw, "nextCursor"), cards: rows(raw, "data").flatMap((x) => (word(x["lookId"], 60) ? [lookCard(word(x["lookId"], 60), word(x["name"]))] : [])) });

/** Roblox's Marketplace menu as our tabs: hair goes with the accessories, classic clothing first, and the looks page at the end. */
export function parseMenu(raw: unknown): Group[] {
  type Sub = { id: string; label: string; taxonomy: string };
  const subs = (v: unknown): Sub[] => (Array.isArray(v) ? v.filter(isObj) : []).flatMap((s) => (word(s["taxonomy"]) && word(s["name"]) ? [{ id: word(s["subcategory"]), label: word(s["name"], 60), taxonomy: word(s["taxonomy"]) }] : []));
  const all = rows(raw, "categories").flatMap((c) => (word(c["name"]) && word(c["taxonomy"]) ? [{ id: word(c["category"]), label: word(c["name"], 60), taxonomy: word(c["taxonomy"]), subs: subs(c["subcategories"]) }] : []));
  if (!all.length) return bad("Marketplace menu");
  const body = all.find((c) => c.id === "Body"), extra = all.find((c) => c.id === "Accessories"), hair = body?.subs.find((s) => s.id === "HairAccessories");
  if (body && extra && hair) { body.subs = body.subs.filter((s) => s !== hair); extra.subs = [hair, ...extra.subs]; }
  return [...all.map((c) => {
    const list = (c.id === "Clothing" ? [...c.subs].reverse() : c.subs).map((s) => ({ label: c.id === "Accessories" ? s.label.replace(/ Accessory$/, "") : s.label, shop: s.taxonomy }));
    return { label: c.label, tabs: list.some((t) => t.shop === c.taxonomy) ? list : [{ label: "All", shop: c.taxonomy }, ...list] };
  }), { label: "Avatars", tabs: [{ label: "All", shop: AVATAR_TAB }] }];
}
