// Adapted from RoAvatar (GPL-3.0) src/react/itemCategory.tsx and marketplaceCategory.tsx@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
// The lists on the right: inventory, Marketplace, favorites. Each is a function that gives the next page. No page elements here.
import { count, id, item as itemRow, rows, text } from "../../../../core/lookups";
import { read, sleep, type Life } from "../../net";
import { isObj, type WAsset } from "../../look/types";

export type Card = {
  readonly key: string; readonly kind: "Asset" | "Bundle" | "Outfit" | "Look"; readonly id: number | string; readonly name: string;
  /** Asset type; for Outfit and Bundle Roblox's own number for its kind. */
  readonly type: number;
  readonly price?: number | null; readonly offSale?: boolean; readonly limited?: boolean; readonly creator?: number | null;
  /** The items in it, when the list says so. */
  readonly holds?: readonly number[]; readonly expires?: string; readonly headShapes?: boolean;
};
export type Page = { cards: Card[]; next: string | null };
export type Filter = { q: string; offSale: boolean; limited: boolean; creator: string; min: number | null; max: number | null; sort: number };
export const NO_FILTER: Filter = { q: "", offSale: false, limited: false, creator: "", min: null, max: null, sort: 0 };
/** Off sale items are shown in your own lists and hidden in the shop. */
export const baseFilter = (s: Source): Filter => ({ ...NO_FILTER, offSale: s !== "Marketplace" });
export const isFiltered = (f: Filter, s: Source): boolean => { const b = baseFilter(s); return (["offSale", "limited", "creator", "min", "max", "sort"] as const).some((k) => f[k] !== b[k]); };
export const SORTS = [{ v: 0, label: "Relevance" }, { v: 1, label: "Most favorited" }, { v: 2, label: "Bestselling" }, { v: 3, label: "Recently published" }, { v: 5, label: "Price, high to low" }, { v: 4, label: "Price, low to high" }] as const;

// ── categories ──
export type Source = "Inventory" | "Marketplace" | "Favorites";
/** [kind, number] as Roblox's inventory names them. */
type Want = readonly [kind: "Asset" | "Outfit" | "Bundle" | "Look", type: number];
export type Tool = "device" | "looks" | "others" | "colors" | "scale" | "head" | "emotes";
export type Sub = { readonly name: string; readonly want?: readonly Want[]; /** Roblox's sort word; "inventory" uses the older list. */ readonly by?: string; readonly tool?: Tool; readonly taxonomy?: string };
export type Category = { readonly name: string; readonly subs: readonly Sub[] };
const a = (...t: number[]): Want[] => t.map((x) => ["Asset", x] as const), o = (...t: number[]): Want[] => t.map((x) => ["Outfit", x] as const), b = (...t: number[]): Want[] => t.map((x) => ["Bundle", x] as const);
const ACC = a(19, 8, 42, 43, 44, 45, 46, 47, 41), CLOTHES = a(12, 11, 2, 72, 67, 70, 71, 66, 65, 69, 68, 64), PARTS = a(18, 17, 29, 30, 28, 31, 27), MOVES = a(48, 50, 51, 52, 53, 54, 55), LOOK: Want = ["Look", 0];
const s = (name: string, want: readonly Want[], by?: string): Sub => ({ name, want, ...(by ? { by } : {}) }), t = (name: string, tool: Tool): Sub => ({ name, tool });
const clothing = [s("All", CLOTHES), s("Shirts", a(11)), s("Pants", a(12)), s("T-Shirts", a(2)), s("Tops", a(64, 65, 68)), s("Outerwear", a(67)), s("Bottoms", a(66, 69, 72)), s("Shoes", a(70, 71))];
const accessories = [s("All", ACC), s("Hair", a(41)), s("Head", a(8)), s("Face", a(42)), s("Neck", a(43)), s("Shoulders", a(44)), s("Front", a(45)), s("Back", a(46)), s("Waist", a(47)), s("Gear", a(19))];
const parts = [s("Torso", a(27)), s("Left arm", a(29)), s("Right arm", a(28)), s("Left leg", a(30)), s("Right leg", a(31))];
const moves = [s("Idle", a(51)), s("Walk", a(55)), s("Run", a(53)), s("Jump", a(52)), s("Fall", a(50)), s("Swim", a(54)), s("Climb", a(48))];
export const INVENTORY: readonly Category[] = [
  { name: "Recent", subs: [s("All", [], "recentAdded"), s("Recently worn", [], "2"), s("Accessories", ACC, "recentEquipped"), s("Clothing", CLOTHES, "recentEquipped"), s("Body", [...PARTS, ...a(41)], "recentEquipped"), s("Animations", MOVES, "recentEquipped"), s("Characters", o(1), "recentEquipped")] },
  { name: "Avatars", subs: [s("Creations", o(3)), t("On this device", "device"), t("Published", "looks"), s("Purchased", o(1, 5)), t("View others", "others")] },
  { name: "Clothing", subs: clothing }, { name: "Accessories", subs: accessories },
  { name: "Head", subs: [s("Dynamic heads", o(2)), t("Head options", "head"), s("Hair", a(41)), s("Classic heads", a(17), "inventory"), s("Classic faces", a(18), "inventory")] },
  { name: "Body", subs: [t("Skin colour", "colors"), t("Size", "scale"), ...parts] },
  { name: "Makeup", subs: [s("Looks", o(7)), s("Lip", a(89)), s("Face", a(88)), s("Eye", a(90)), s("Eyebrows", a(76), "inventory"), s("Eyelashes", a(77), "inventory")] },
  { name: "Animations", subs: [s("All", MOVES), t("Emotes", "emotes"), ...moves, s("Mood", a(78), "inventory")] },
  { name: "Special", subs: [s("Background", a(92)), s("Spawn effect", a(97))] },
];
export const FAVORITES: readonly Category[] = [
  { name: "All", subs: [s("All", [...ACC, ...CLOTHES, ...MOVES, ...PARTS, ...a(61, 76, 77, 78, 79, 88, 89, 90, 92), ...b(1, 2), LOOK])] },
  { name: "Avatars", subs: [s("All", [LOOK, ...b(1, 2)]), s("Looks", [LOOK]), s("Bundles", b(1)), s("Animation packs", b(2))] },
  { name: "Clothing", subs: clothing }, { name: "Accessories", subs: accessories },
  { name: "Head", subs: [s("All", a(79, 41, 17, 18)), s("Dynamic heads", a(79)), s("Hair", a(41)), s("Classic heads", a(17)), s("Classic faces", a(18))] },
  { name: "Body", subs: [s("All", a(27, 29, 28, 30, 31)), ...parts] },
  { name: "Makeup", subs: [s("All", a(89, 88, 90, 76, 77)), s("Lip", a(89)), s("Face", a(88)), s("Eye", a(90)), s("Eyebrows", a(76)), s("Eyelashes", a(77))] },
  { name: "Animations", subs: [s("All", [...MOVES, ...a(61, 78)]), s("Emotes", a(61)), ...moves, s("Mood", a(78))] },
  { name: "Special", subs: [s("Background", a(92)), s("Spawn effect", a(97))] },
];
export const AVATAR_TAB = "avatarTab";
/** Roblox's own shop menu, with classic clothing first and "Accessory" dropped from the names. */
export function readMenu(raw: unknown): Category[] {
  const out = rows(raw, "categories").flatMap((c): Category[] => {
    const name = text(c["name"], 60), taxonomy = text(c["taxonomy"], 100), kind = c["category"];
    if (!name || !taxonomy) return [];
    const subs = (Array.isArray(c["subcategories"]) ? rows(c, "subcategories") : []).flatMap((x): Sub[] => { const n = text(x["name"], 60), tx = text(x["taxonomy"], 100); return n && tx ? [{ name: kind === "Accessories" ? n.replace(/ Accessory$/, "") : n, taxonomy: tx }] : []; });
    if (kind === "Clothing") subs.reverse();
    return [{ name, subs: [{ name: "All", taxonomy }, ...subs.filter((x) => x.name !== "All")] }];
  });
  if (!out.length) throw new Error("No shop menu in the answer");
  return [...out, { name: "Avatars", subs: [{ name: "All", taxonomy: AVATAR_TAB }] }];
}
export const shopMenu = (life: Life): Promise<Category[]> => read(life, "https://catalog.roblox.com/v1/search/navigation-menu-items", { parse: readMenu, maxAge: 3_600_000 });

// ── rows to cards ──
type Row = Readonly<Record<string, unknown>>;
const LIMITED = ["Limited", "LimitedUnique", "Collectible"], list = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const holds = (v: unknown): number[] => list(v).flatMap((x) => isObj(x) && x["type"] === "Asset" && id(x["id"]) ? [id(x["id"])!] : []);
/** A Marketplace row: search, item details and favorite items share this shape. */
export function shopCard(r: Row): Card | null {
  const n = id(r["id"]), kind = r["itemType"] === "Bundle" ? "Bundle" : "Asset", name = text(r["name"]);
  if (!n || !name) return null;
  const resale = r["hasResellers"] === true, low = count(r["lowestPrice"]), again = count(r["lowestResalePrice"]), own = count(r["price"]), price = resale ? (again || low) ?? own : own;
  const offSale = !resale && (r["isOffSale"] === true || r["priceStatus"] === "Off Sale" || price === null), type = r[kind === "Asset" ? "assetType" : "bundleType"];
  return { key: `${kind} ${n}`, kind, id: n, name, type: typeof type === "number" ? type : 0, price: offSale ? null : price, offSale, limited: list(r["itemRestrictions"]).some((x) => LIMITED.includes(x as string)), creator: id(r["creatorTargetId"]),
    ...(r["bundledItems"] ? { holds: holds(r["bundledItems"]) } : {}), ...(r["supportsHeadShapes"] === true ? { headShapes: true } : {}) };
}
const creatorOf = (r: Row) => String(r["creatorName"] ?? "").toLowerCase();
/** Our own lists are filtered here; the shop filters by itself. */
export function passes(c: Card, creator: string, f: Filter): boolean {
  const price = c.price ?? null;
  return (!f.q || c.name.toLowerCase().includes(f.q.toLowerCase())) && (f.offSale || !c.offSale) && (!f.limited || !!c.limited) && (!f.creator || creator === f.creator.toLowerCase())
    && (f.min === null || price !== null && price >= f.min) && (f.max === null || price !== null && price <= f.max);
}

// ── addresses ──
export function inventoryUrl(sub: Sub, token: string): string {
  const q = new URLSearchParams();
  if (token) q.set("pageToken", token);
  q.set("sortOption", sub.by ?? "1");
  (sub.want ?? []).forEach(([kind, n], i) => { q.set(`itemCategories[${i}].ItemSubType`, String(n)); q.set(`itemCategories[${i}].ItemType`, kind); });
  return `https://avatar.roblox.com/v1/avatar-inventory?${q}`;
}
export function searchUrl(taxonomy: string, f: Filter, cursor: string, everything: boolean): string {
  const q = new URLSearchParams({ taxonomy, salesTypeFilter: f.limited ? "2" : "1", limit: "120" }), put = (k: string, v: unknown) => { if (v !== null && v !== "" && v !== 0) q.set(k, String(v)); };
  put("sortType", f.sort); put("keyword", f.q); put("creatorName", f.creator);
  if (f.min !== null) q.set("minPrice", String(f.min));
  if (f.max !== null) q.set("maxPrice", String(f.max));
  if (f.offSale) q.set("includeNotForSale", "true");
  if (everything && !f.q && !isFiltered(f, "Marketplace")) q.set("categoryFilter", "6"); // "All" without filters is made for you
  put("cursor", cursor);
  return `https://catalog.roblox.com/v2/search/items/details?${q}`;
}

// ── sources ──
export type Next = (life: Life, token: string) => Promise<Page>;
const cursor = (v: unknown): string | null => typeof v === "string" && v ? v : null;
const once = (cards: readonly (Card | null)[]): Card[] => { const seen = new Set<string>(); return cards.filter((c): c is Card => !!c && !seen.has(c.key) && !!seen.add(c.key)); };

/** Your own items. With a filter on, prices and makers are looked up first. */
function inventory(sub: Sub, f: Filter): Next {
  return async (life, token) => {
    const page = await read(life, inventoryUrl(sub, token), { private: true, maxAge: token ? 300_000 : 0, parse: (raw) => ({ next: cursor((raw as Row)["nextPageToken"]), list: rows(raw, "avatarInventoryItems").flatMap((r) => {
      const c = r["itemCategory"], n = id(r["itemId"]), name = text(r["itemName"]);
      if (!isObj(c) || !n || !name) return [];
      const asset = c["itemType"] === 1, type = Number(c["itemSubType"]) || 0, d = r["outfitDetail"];
      const card: Card = { key: `${asset ? "Asset" : "Outfit"} ${n}`, kind: asset ? "Asset" : "Outfit", id: n, name, type, ...(typeof r["expirationTime"] === "string" ? { expires: r["expirationTime"] } : {}),
        ...(isObj(d) ? { holds: list(d["assets"]).flatMap((x) => isObj(x) && id(x["id"]) ? [id(x["id"])!] : []) } : {}) };
      return [card];
    }) }) });
    if (!isFiltered(f, "Inventory")) return { next: page.next, cards: once(page.list.filter((c) => !f.q || c.name.toLowerCase().includes(f.q.toLowerCase()))) };
    const known = await Promise.all(page.list.map(async (c) => c.kind === "Asset" ? { c, r: await itemRow(life, `Asset:${c.id as number}`) } : null));
    return { next: page.next, cards: once(known.map((k) => { if (!k?.r) return null; const s2 = shopCard(k.r); return s2 && passes(s2, creatorOf(k.r), f) ? { ...k.c, ...s2 } : null; })) };
  };
}
/** Kinds the newer list does not have. */
function olderInventory(me: number, sub: Sub, f: Filter): Next {
  const type = sub.want![0]![1];
  return (life, token) => read(life, `https://inventory.roblox.com/v2/users/${me}/inventory/${type}?sortOrder=Desc&limit=100${token ? `&cursor=${encodeURIComponent(token)}` : ""}`, { private: true, maxAge: 60_000, parse: (raw) => ({ next: cursor((raw as Row)["nextPageCursor"]),
    cards: once(rows(raw).map((r) => { const n = id(r["assetId"]), name = text(r["assetName"]); return n && name && (!f.q || name.toLowerCase().includes(f.q.toLowerCase())) ? { key: `Asset ${n}`, kind: "Asset", id: n, name, type } : null; })) }) });
}
export type LookRow = { id: string; name: string; creator: number | null; price: number | null; offSale: boolean; limited: boolean; holds: number[] };
export function readLookRow(raw: unknown): LookRow {
  const l = isObj(raw) && isObj(raw["look"]) ? raw["look"] : raw;
  if (!isObj(l) || typeof l["lookId"] !== "string" && typeof l["lookId"] !== "number") throw new Error("No look in the answer");
  const its = list(l["items"]).filter(isObj);
  return { id: String(l["lookId"]), name: text(l["name"]) ?? "Look", creator: isObj(l["curator"]) ? id(l["curator"]["id"]) : null, price: count(l["totalValue"]), offSale: its.some((i) => i["isPurchasable"] !== true),
    limited: its.some((i) => list(i["itemRestrictions"]).some((x) => LIMITED.includes(x as string))),
    holds: its.flatMap((i) => i["itemType"] === "Asset" ? (id(i["id"]) ? [id(i["id"])!] : []) : list(i["assetsInBundle"]).flatMap((x) => isObj(x) && x["isIncluded"] === true && id(x["id"]) ? [id(x["id"])!] : [])) };
}
export const lookUrl = (look: string | number): string => `https://apis.roblox.com/look-api/v2/looks/${encodeURIComponent(String(look))}`;
export const lookCard = (l: LookRow): Card => ({ key: `Look ${l.id}`, kind: "Look", id: l.id, name: l.name, type: 0, price: l.offSale ? null : l.price, offSale: l.offSale, limited: l.limited, creator: l.creator, holds: l.holds });
/** Looks come as bare ids: their details four at a time. A look that is gone is left out. */
async function lookDetails(life: Life, ids: readonly string[]): Promise<LookRow[]> {
  const out: LookRow[] = [];
  for (let i = 0; i < ids.length; i += 4) out.push(...(await Promise.all(ids.slice(i, i + 4).map((l) => read(life, lookUrl(l), { parse: readLookRow, maxAge: 60_000 }).catch((e: unknown) => { if ((e as { status?: number }).status === 404) return null; throw e; })))).filter((l) => l !== null));
  return out;
}
/** Roblox answers favorites slowly when asked quickly: one page a second. One kind after the other; the token carries which kind we are at. */
function favorites(me: number, sub: Sub, f: Filter): Next {
  const want = sub.want ?? [];
  return async (life, token) => {
    const at = Number(token.split(" ")[0] || 0), cur = token.slice(token.indexOf(" ") + 1 || token.length), w = want[at];
    if (!w) return { cards: [], next: null };
    const [kind, n] = w, base = `https://catalog.roblox.com/v1/favorites/users/${me}/favorites/${n}`, o2 = { private: true, maxAge: 60_000, gap: 1000 } as const;
    const step = (c: string | null) => c ? `${at} ${c}` : at + 1 < want.length ? `${at + 1} ` : null;
    if (kind === "Look") {
      const p = await read(life, `https://apis.roblox.com/look-api/v1/looks/favorites?cursor=${encodeURIComponent(cur)}&isPrevious=false&limit=20&lookType=Avatar&userId=${me}`, { ...o2, parse: (raw) => ({ next: cursor((raw as Row)["nextPageCursor"]), ids: list((raw as Row)["lookIds"]).map(String) }) });
      return { next: step(p.next), cards: once((await lookDetails(life, p.ids)).map(lookCard).filter((c) => passes(c, "", { ...f, creator: "" }))) };
    }
    if (kind === "Bundle") return read(life, `${base}/bundles?cursor=${encodeURIComponent(cur)}&itemsPerPage=100&isPrevious=false`, { ...o2, parse: (raw) => ({ next: step(cursor((raw as Row)["nextCursor"])), cards: once(rows(raw, "favorites").map((r) => {
      const c = isObj(r["collectibleItemDetail"]) ? r["collectibleItemDetail"] : null, p = isObj(r["product"]) ? r["product"] : null, m = isObj(r["creator"]) ? r["creator"] : {};
      const card = shopCard({ id: r["id"], itemType: "Bundle", bundleType: n, name: r["name"], creatorTargetId: m["id"], bundledItems: r["items"], price: p?.["isFree"] === true ? 0 : c?.["price"] ?? p?.["priceInRobux"], lowestPrice: c?.["lowestPrice"], lowestResalePrice: c?.["lowestResalePrice"],
        hasResellers: c?.["hasResellers"], isOffSale: c ? c["saleStatus"] === "OffSale" : p?.["isForSale"] !== true && p?.["isFree"] !== true, itemRestrictions: c?.["collectibleItemType"] === "Limited" ? ["Collectible"] : [] });
      return card && passes(card, String(m["name"] ?? "").toLowerCase(), f) ? card : null;
    })) }) });
    return read(life, `${base}/assets?cursor=${encodeURIComponent(cur)}&limit=100`, { ...o2, parse: (raw) => ({ next: step(cursor((raw as Row)["nextPageCursor"])), cards: once(rows(raw).map((r) => { const c = shopCard({ ...r, itemType: "Asset" }); return c && c.type === n && passes(c, creatorOf(r), f) ? c : null; })) }) });
  };
}
function shop(sub: Sub, f: Filter, everything: boolean): Next {
  if (sub.taxonomy !== AVATAR_TAB) return (life, token) => read(life, searchUrl(sub.taxonomy!, f, token, everything), { maxAge: 120_000, parse: (raw) => ({ next: cursor((raw as Row)["nextPageCursor"]), cards: once(rows(raw).map(shopCard)) }) });
  return async (life) => {
    const ids = await read(life, `https://apis.roblox.com/marketplace-widgets/v1/widgets${f.q ? `/search?query=${encodeURIComponent(f.q)}` : "?context=avatarTab"}`, { maxAge: 300_000, parse: (raw) => {
      const w = isObj(raw) ? raw["widgets"] : null;
      if (!w || typeof w !== "object") throw new Error("No looks in the answer");
      return [...new Set(Object.values(w).flatMap((x) => isObj(x) ? list(x["content"]) : []).flatMap((x) => isObj(x) && (!f.q || x["type"] === "Look") && x["id"] ? [String(x["id"])] : []))].slice(0, 40);
    } });
    return { next: null, cards: once((await lookDetails(life, ids)).map(lookCard)) };
  };
}
export const listOf = (me: number, src: Source, cat: Category, sub: Sub, f: Filter): Next => src === "Marketplace" ? shop(sub, f, cat.name === "All") : src === "Favorites" ? favorites(me, sub, f) : sub.by === "inventory" ? olderInventory(me, sub, f) : inventory(sub, f);
/** Pages until there is something to show, five at most: a strict filter can leave whole pages empty. */
export async function nextFilled(life: Life, next: Next, token: string): Promise<Page> {
  let p = await next(life, token);
  for (let i = 0; i < 4 && !p.cards.length && p.next; i++) { await sleep(life, 250); p = await next(life, p.next); }
  return p;
}

/** The outfit behind a card's kind, as Roblox numbers them in the inventory. */
export const OUTFIT_KIND: Readonly<Record<number, "Character" | "DynamicHead" | "Outfit" | "Shoes" | "AnimationPack" | "MakeupLook">> = { 1: "Character", 2: "DynamicHead", 3: "Outfit", 4: "Shoes", 5: "AnimationPack", 7: "MakeupLook" };
export const asAsset = (c: Card, typeName: string): WAsset => ({ id: Number(c.id), name: c.name, assetType: { id: c.type, name: typeName } });
