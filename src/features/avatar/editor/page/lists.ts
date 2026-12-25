// What the lists on the right hold: which categories there are, where each list comes from, and Roblox's rows as cards. No page, and nothing is remembered here.
import { count, id, item as itemRow, rows, text } from "../../../../core/lookups";
import { iGrid, iHead, iPeople, iStar } from "../../../../ui/icons";
import { isObj } from "../../look/types";
import { read, sleep, type Life } from "../../net";
import { ICONS } from "../../staged/tabicons";
import { putsOn } from "./state";
import type { SetKind } from "./wear";

export type Card = {
  /** Kind, space, id. */
  readonly key: string; readonly kind: "Asset" | "Bundle" | "Outfit" | "Look"; readonly id: number | string; readonly name: string;
  /** Asset type; for outfits and bundles Roblox's own number of the kind; 0: a look, or not known. */
  readonly type: number;
  readonly price?: number | null; readonly offSale?: boolean; readonly limited?: boolean; readonly creator?: number | null;
  /** The items it puts on, when the list says so. */
  readonly holds?: readonly number[]; readonly expires?: string; readonly headShapes?: boolean;
};
export type Page = { cards: Card[]; /** null: that was all. */ next: string | null };
export type Filter = { q: string; offSale: boolean; limited: boolean; creator: string; min: number | null; max: number | null; sort: number };
export type Source = "Inventory" | "Marketplace" | "Favorites";
export type Tool = "device" | "looks" | "others" | "colors" | "scale" | "head" | "emotes";
type Want = readonly (readonly [Card["kind"], number])[];
/** `by`: Roblox's sort word, or "inventory" for the older list. */
export type Sub = { readonly name: string; readonly want?: Want; readonly by?: string; readonly tool?: Tool; readonly taxonomy?: string };
export type Category = { readonly name: string; readonly subs: readonly Sub[] };
/** The first page has the token "". */
export type Next = (life: Life, token: string) => Promise<Page>;
export type LookRow = { id: string; name: string; creator: number | null; price: number | null; offSale: boolean; limited: boolean; /** What it puts on. */ holds: number[]; /** Everything in it, also an emote. */ all: number[] };

// ── filters ──
export const NO_FILTER: Filter = { q: "", offSale: false, limited: false, creator: "", min: null, max: null, sort: 0 };
/** What is yours or your favorite shows up also when nobody can buy it any more. */
export const baseFilter = (s: Source): Filter => ({ ...NO_FILTER, offSale: s !== "Marketplace" });
/** How many are in use, without the search. The two prices are one. */
export const filtersOn = (f: Filter, s: Source): number => { const base = baseFilter(s); return [f.creator, f.min !== null || f.max !== null, f.offSale !== base.offSale, f.limited, f.sort !== base.sort].filter(Boolean).length; };
export const SORTS: readonly { v: number; label: string }[] = [
  { v: 0, label: "Best match" }, { v: 2, label: "Bestselling" }, { v: 1, label: "Most favorited" }, { v: 3, label: "Newest first" }, { v: 4, label: "Price: low to high" }, { v: 5, label: "Price: high to low" },
];
const low = (s: string) => s.trim().toLowerCase();
/** `creator`: the maker's name in lower case. */
function passes(c: Card, creator: string, f: Filter): boolean {
  if (!low(c.name).includes(low(f.q)) || !f.offSale && c.offSale || f.limited && !c.limited || f.creator && creator !== low(f.creator)) return false;
  return f.min === null && f.max === null || typeof c.price === "number" && c.price >= (f.min ?? 0) && c.price <= (f.max ?? Infinity);
}

// ── the menus. Kinds are grouped by what the user looks for, not by how Roblox builds them: classic and layered shirts are both "Shirts" ──
const of = (...types: number[]): Want => types.map((t) => ["Asset", t] as const), made = (kind: number): Want => [["Outfit", kind]];
const MOVES: readonly Sub[] = [{ name: "Idle", want: of(51) }, { name: "Walk", want: of(55) }, { name: "Run", want: of(53) }, { name: "Jump", want: of(52) }, { name: "Fall", want: of(50) }, { name: "Climb", want: of(48) }, { name: "Swim", want: of(54) }];
const CLOTHING: Category = { name: "Clothing", subs: [
  { name: "Shirts", want: of(11, 65) }, { name: "T-shirts", want: of(2, 64) }, { name: "Sweaters", want: of(68) }, { name: "Jackets", want: of(67) }, { name: "Pants", want: of(12, 66) }, { name: "Shorts", want: of(69) },
  { name: "Dresses and skirts", want: of(72) }, { name: "Shoes", want: [...made(4), ...of(70, 71)] }] };
const ACCESSORIES: Category = { name: "Accessories", subs: [
  { name: "Hats", want: of(8) }, { name: "Hair", want: of(41) }, { name: "Face", want: of(42) }, { name: "Neck", want: of(43) }, { name: "Shoulders", want: of(44) }, { name: "Front", want: of(45) }, { name: "Back", want: of(46) }, { name: "Waist", want: of(47) }] };
/** The newer list leaves these out. */
const OLDER: readonly Sub[] = [{ name: "Classic heads", want: of(17), by: "inventory" }, { name: "Classic faces", want: of(18), by: "inventory" }, { name: "Brows and lashes", want: of(76, 77), by: "inventory" }, { name: "Moods", want: of(78), by: "inventory" }];
const PARTS: readonly Sub[] = [{ name: "Torsos", want: of(27) }, { name: "Arms", want: of(28, 29) }, { name: "Legs", want: of(30, 31) }];
const EXTRAS: Category = { name: "Extras", subs: [{ name: "Gear", want: of(19) }, { name: "Backgrounds", want: of(92) }, { name: "Spawn effects", want: of(97) }] };

export const INVENTORY: readonly Category[] = [
  { name: "Everything", subs: [{ name: "All", by: "recentAdded" }, { name: "Recently worn", by: "2" }] },
  { name: "Avatars", subs: [{ name: "Creations", want: made(3) }, { name: "Characters", want: made(1) }, { name: "On this device", tool: "device" }, { name: "Published", tool: "looks" }, { name: "View others", tool: "others" }] },
  CLOTHING, ACCESSORIES,
  { name: "Head", subs: [{ name: "Dynamic heads", want: made(2) }, { name: "Single heads", want: of(79) }, ...OLDER, { name: "Makeup", want: [...made(7), ...of(88, 89, 90)] }, { name: "Head options", tool: "head" }] },
  { name: "Body", subs: [{ name: "Skin color", tool: "colors" }, { name: "Size", tool: "scale" }, ...PARTS] },
  { name: "Animations", subs: [{ name: "Packs", want: made(5) }, ...MOVES, { name: "Emotes", tool: "emotes" }] },
  EXTRAS,
];
const SOME: readonly Category[] = [
  { name: "Avatars", subs: [{ name: "Looks", want: [["Look", 0]] }, { name: "Bundles", want: [["Bundle", 1]] }] },
  CLOTHING, ACCESSORIES,
  { name: "Head", subs: [{ name: "Dynamic heads", want: of(79) }, ...OLDER, { name: "Makeup", want: of(88, 89, 90) }] },
  { name: "Body", subs: PARTS },
  { name: "Animations", subs: [{ name: "Packs", want: [["Bundle", 2]] }, ...MOVES, { name: "Emotes", want: of(61) }] },
  EXTRAS,
];
export const FAVORITES: readonly Category[] = [{ name: "Everything", subs: [{ name: "All", want: SOME.flatMap((c) => c.subs.flatMap((s) => s.want ?? [])).sort((a, b) => Number(a[0] === "Look") - Number(b[0] === "Look")) }] }, ...SOME];

/** The Marketplace's names come from Roblox, so a picture is found by a word in the name. The first that fits counts: "Avatar animations" are animations. */
const PICTURES: readonly (readonly [RegExp, string])[] = [[/^every|^all\b/i, iGrid], [/look|communit/i, iPeople], [/anim/i, ICONS.animations], [/emote/i, ICONS.emotes], [/access/i, ICONS.accessories], [/cloth/i, ICONS.clothing], [/make.?up/i, ICONS.makeup], [/background/i, ICONS.backgrounds],
  [/head|face|hair/i, iHead], [/body|bodies/i, ICONS.body], [/avatar|character|outfit/i, ICONS.avatars]];
export const pictureOf = (name: string): string => PICTURES.find(([word]) => word.test(name))?.[1] ?? iStar;

// ── the shop's menu ──
/** Stands where a category of Roblox's has its code: the looks people published. Roblox's menu does not have them. */
export const PUBLISHED = "roxtra:looks";
/** Filters that can say nothing about a list of one kind. Looks: the answer has no name of the maker, and the Marketplace's come in one order, off sale or not. Outfits have no price and no maker. */
export const idle = (sub?: Sub): readonly (keyof Filter)[] => {
  const only = (kind: Card["kind"]) => !!sub?.want?.length && sub.want.every(([k]) => k === kind);
  return sub?.taxonomy === PUBLISHED ? ["creator", "offSale", "sort"] : only("Look") ? ["creator"] : only("Outfit") ? ["creator", "offSale", "limited", "min", "max"] : [];
};
/** Roblox's own menu, names and order as they send it, so what they add shows up by itself. "All" is the whole category, which they have no entry for. */
export function readMenu(raw: unknown): Category[] {
  const named = (list: unknown) => (Array.isArray(list) ? list as unknown[] : []).flatMap((r) => { const name = isObj(r) ? text(r["name"]) : null; return isObj(r) && name ? [{ r, name, taxonomy: text(r["taxonomy"]) }] : []; });
  const menu = named(isObj(raw) ? raw["categories"] : null).flatMap(({ r, name, taxonomy }): Category[] => {
    const parts = named(r["subcategories"]).flatMap((s): Sub[] => s.taxonomy ? [{ name: s.name, taxonomy: s.taxonomy }] : []), subs = taxonomy && !parts.some((s) => s.name === "All") ? [{ name: "All", taxonomy }, ...parts] : parts;
    return subs.length ? [{ name, subs }] : [];
  });
  if (!menu.length) throw new Error("No shop menu in the answer");
  return [{ name: "Looks", subs: [{ name: "All", taxonomy: PUBLISHED }] }, ...menu];
}
export const shopMenu = (life: Life): Promise<Category[]> => read(life, "https://catalog.roblox.com/v1/search/navigation-menu-items", { parse: readMenu, maxAge: 3_600_000 });

// ── rows into cards ──
type Row = Readonly<Record<string, unknown>>;
const LIMITED = ["Limited", "LimitedUnique", "Collectible"], limitedBy = (v: unknown) => Array.isArray(v) && v.some((x) => LIMITED.includes(x as string));
const idsOf = (list: readonly unknown[]): number[] => [...new Set(list.flatMap((x) => (isObj(x) && id(x["id"])) || []))];
/** Only what a press puts on, or a set with an emote or two heads in it would never look worn. */
const holdsOf = (list: readonly unknown[]): number[] => idsOf(putsOn(list.filter(isObj), (x) => id(x["assetType"]) ?? id(obj(x["assetType"])["id"]) ?? 0));
const obj = (v: unknown): Row => isObj(v) ? v : {};
/** A row of the shop, of its details, or of the favorites once favorite() has put it in the same shape. null: no id or no name. */
export function shopCard(r: Row): Card | null {
  const n = id(r["id"]), name = text(r["name"]), kind = r["itemType"] === "Bundle" ? "Bundle" : "Asset";
  if (!n || !name) return null;
  const own = r["priceStatus"] === "Free" ? 0 : count(r["price"]), resold = r["hasResellers"] === true, no = r["isOffSale"] === true || /^off ?sale$/i.test(String(r["priceStatus"])), inside = r["bundledItems"];
  const price = resold ? count(r["lowestResalePrice"]) || count(r["lowestPrice"]) || own : no ? null : own; // without resellers the lowest price is an old one, or 0
  return { key: `${kind} ${n}`, kind, id: n, name, type: id(r[kind === "Bundle" ? "bundleType" : "assetType"]) ?? 0, price, offSale: !resold && price === null, limited: limitedBy(r["itemRestrictions"]), creator: id(r["creatorTargetId"]),
    ...(Array.isArray(inside) ? { holds: holdsOf(inside.filter((x) => isObj(x) && x["type"] === "Asset")) } : {}), ...(r["supportsHeadShapes"] === true ? { headShapes: true } : {}) };
}
const makerOf = (r: Row): string => low(text(r["creatorName"]) ?? "");
/** The favorites say price and maker in other words. What is sold as a collectible says so in a part of its own, and that part counts. */
function favorite(r: Row, kind: "Asset" | "Bundle", type: number): Row {
  const p = obj(r["product"]), c = r["collectibleItemDetail"], who = obj(r["creator"]), field = kind === "Bundle" ? "bundleType" : "assetType", free = p["isFree"] === true && !(isObj(c) && c["price"]), price = free ? 0 : p["priceInRobux"], off = !free && p["isForSale"] === false;
  return { price, isOffSale: off, creatorName: who["name"], creatorTargetId: who["id"], bundledItems: r["items"], ...r, itemType: kind, [field]: r[field] ?? type,
    ...(isObj(c) ? { price: c["price"] ?? price, lowestPrice: c["lowestPrice"], lowestResalePrice: c["lowestResalePrice"], hasResellers: c["hasResellers"], isOffSale: !free && c["saleStatus"] ? c["saleStatus"] === "OffSale" : off, itemRestrictions: c["collectibleItemType"] === "Limited" ? ["Limited"] : r["itemRestrictions"] } : {}) };
}
const page = (cards: readonly (Card | null | undefined | false)[], next: unknown): Page => ({ cards: [...new Map(cards.flatMap((c) => c ? [[c.key, c] as const] : [])).values()], next: typeof next === "string" && next ? next : null });
/** An address with its questions. What is empty stays out; 0 is an answer. */
const url = (base: string, q: Readonly<Record<string, string | number | boolean | null | undefined>>): string => `${base}?${new URLSearchParams(Object.entries(q).flatMap(([k, v]) => v === null || v === undefined || v === "" ? [] : [[k, String(v)]]))}`;
const whole = (raw: unknown): Row => { if (!isObj(raw)) throw new Error("This list couldn't be read"); return raw; };

/** The kinds one after another, each to its end. The token holds the place in `want`, then Roblox's own mark. */
function chain(want: Want, ask: (life: Life, kind: Want[number], cursor: string, i: number) => Promise<Page>): Next {
  return async (life, token) => {
    const cut = token.indexOf(":"), i = Number(token.slice(0, Math.max(cut, 0))), kind = want[i];
    if (!kind) return { cards: [], next: null };
    const cursor = token.slice(cut + 1), p = await ask(life, kind, cursor, i);
    return { cards: p.cards, next: p.next && p.next !== cursor ? `${i}:${p.next}` : i + 1 < want.length ? `${i + 1}:` : null };
  };
}

// ── looks ──
export const lookUrl = (look: string | number): string => `https://apis.roblox.com/look-api/v2/looks/${encodeURIComponent(look)}`;
export function readLookRow(raw: unknown): LookRow {
  const l = isObj(raw) && isObj(raw["look"]) ? raw["look"] : raw, n = isObj(l) ? l["lookId"] : null;
  if (!isObj(l) || !id(n) && !text(n)) throw new Error("No look in the answer");
  const items = Array.isArray(l["items"]) ? l["items"].filter(isObj) : [], all = items.flatMap((i): unknown[] => { const parts = i["assetsInBundle"]; return Array.isArray(parts) ? parts.filter((x) => isObj(x) && x["isIncluded"] === true) : i["itemType"] === "Bundle" ? [] : [i]; });
  return { id: String(n), name: text(l["name"]) ?? "Look", creator: id(obj(l["curator"])["id"]), price: count(l["totalValue"]), offSale: items.some((i) => i["isPurchasable"] !== true), limited: items.some((i) => limitedBy(i["itemRestrictions"])),
    holds: holdsOf(all), all: idsOf(all) };
}
export const lookCard = (l: LookRow): Card => ({ key: `Look ${l.id}`, kind: "Look", id: l.id, name: l.name, type: 0, price: l.offSale ? null : l.price, offSale: l.offSale, limited: l.limited, creator: l.creator, holds: l.holds });
/** Six at a time, as many as a browser keeps open to one address. One that is gone is left out; any other fault is the page's, or the list would be short without a word. */
async function looks(life: Life, ids: readonly (string | number)[], f: Filter): Promise<Card[]> {
  const out: (Card | null)[] = [];
  let at = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (at < ids.length) {
      const i = at++;
      try { out[i] = lookCard(await read(life, lookUrl(ids[i]!), { parse: readLookRow, maxAge: 300_000 })); } catch (e) { if ((e as { status?: unknown }).status !== 404) { at = ids.length; throw e; } }
    }
  }));
  return out.filter((c): c is Card => !!c && passes(c, "", f)); // no name of the maker: among other things, a look can't pass a filter on it
}
const lookIds = (list: readonly unknown[]): (string | number)[] => [...new Set(list.flatMap((x) => id(x) ?? text(x) ?? []))];

// ── your things ──
const NEWER = "https://avatar.roblox.com/v1/avatar-inventory";
export const inventoryUrl = (sub: Sub, token: string): string => url(NEWER, { pageToken: token, sortOption: sub.by ?? "1",
  ...Object.fromEntries((sub.want ?? []).flatMap(([kind, n], i) => [[`itemCategories[${i}].ItemSubType`, n], [`itemCategories[${i}].ItemType`, kind]])) });
function ownCard(r: Row): Card | null {
  const n = id(r["itemId"]), name = text(r["itemName"]), what = obj(r["itemCategory"]), kind = what["itemType"] === 1 ? "Asset" : "Outfit", expires = text(r["expirationTime"]), inside = obj(r["outfitDetail"])["assets"];
  return n && name ? { key: `${kind} ${n}`, kind, id: n, name, type: id(what["itemSubType"]) ?? 0, ...(expires ? { expires } : {}), ...(Array.isArray(inside) ? { holds: holdsOf(inside) } : {}) } : null;
}
/** Names are here already. Price and maker are in the shop: what the shop does not know, like an outfit between items, can't pass a filter on them. */
async function sift(life: Life, p: Page, f: Filter): Promise<Page> {
  if (!filtersOn(f, "Inventory")) return { ...p, cards: p.cards.filter((c) => passes(c, "", f)) };
  const cards = await Promise.all(p.cards.map(async (c) => {
    if (c.kind !== "Asset") return passes(c, "", f) ? c : null;
    const r = low(c.name).includes(low(f.q)) ? await itemRow(life, `Asset:${Number(c.id)}`) : null, shop = r && shopCard(r);
    return shop && passes({ ...shop, ...c }, makerOf(r), f) ? { ...shop, ...c } : null;
  }));
  return page(cards, p.next);
}
function inventory(me: number, sub: Sub, f: Filter): Next {
  const ask: Next = sub.by !== "inventory"
    ? (life, token) => read(life, inventoryUrl(sub, token), { private: true, fresh: true, parse: (raw) => page(rows(raw, "avatarInventoryItems").map(ownCard), whole(raw)["nextPageToken"]) }) // fresh, every page: the user may have bought, renamed or deleted something just now
    : chain(sub.want ?? [], (life, [, type], cursor) => read(life, url(`https://inventory.roblox.com/v2/users/${me}/inventory/${type}`, { sortOrder: "Desc", limit: 100, cursor }), { private: true, fresh: true,
      parse: (raw) => page(rows(raw).map((r) => ownCard({ itemId: r["assetId"], itemName: r["assetName"], itemCategory: { itemType: 1, itemSubType: type } })), whole(raw)["nextPageCursor"]) }));
  return async (life, token) => sift(life, await ask(life, token), f);
}

// ── your favorites ──
function favorites(me: number, sub: Sub, f: Filter): Next {
  const want = (sub.want ?? []).filter(([kind]) => kind !== "Outfit"), slow = { private: true, maxAge: 60_000, gap: 1000 } as const; // Roblox refuses when these are asked for quickly
  return chain(want, async (life, [kind, type], cursor, i) => {
    if (i && !cursor && want[i - 1]![0] !== kind) await sleep(life, slow.gap); // another address: `gap` does not know about the one before
    if (kind === "Look") {
      const p = await read(life, url("https://apis.roblox.com/look-api/v1/looks/favorites", { cursor, isPrevious: false, limit: 20, lookType: "Avatar", userId: me }), { ...slow, parse: (raw) => { const r = whole(raw), l = r["lookIds"]; if (!Array.isArray(l)) throw new Error("No lookIds in the answer"); return { ids: lookIds(l), next: r["nextPageCursor"] }; } });
      return page(await looks(life, p.ids, f), p.next);
    }
    const base = `https://catalog.roblox.com/v1/favorites/users/${me}/favorites/${type}`, bundle = kind === "Bundle";
    return read(life, bundle ? url(`${base}/bundles`, { cursor, itemsPerPage: 100, isPrevious: false }) : url(`${base}/assets`, { cursor, limit: 100 }), { ...slow, parse: (raw) => page(rows(raw, bundle ? "favorites" : "data").map((x) => {
      const r = favorite(x, bundle ? "Bundle" : "Asset", type), c = shopCard(r);
      return c && (bundle || c.type === type) && passes(c, makerOf(r), f) && c;
    }), whole(raw)[bundle ? "nextCursor" : "nextPageCursor"]) });
  });
}

// ── the shop ──
/** `everything`: the shop as a whole. Roblox picks things for you there, until you ask for something. */
export const searchUrl = (taxonomy: string, f: Filter, cursor: string, everything: boolean): string => url("https://catalog.roblox.com/v2/search/items/details", {
  taxonomy, salesTypeFilter: f.limited ? 2 : 1, limit: 120, sortType: f.sort || null, keyword: f.q.trim(), creatorName: f.creator.trim(), minPrice: f.min, maxPrice: f.max, includeNotForSale: f.offSale || null,
  categoryFilter: everything && !f.q.trim() && !filtersOn(f, "Marketplace") ? 6 : null, cursor });
/** Each look costs a request. Forty fill the screen a few times. */
const SHOP_LOOKS = 40;
async function shopLooks(life: Life, f: Filter): Promise<Page> {
  const q = f.q.trim(), base = "https://apis.roblox.com/marketplace-widgets/v1/widgets";
  const ids = await read(life, q ? url(`${base}/search`, { query: q }) : url(base, { context: "avatarTab" }), { private: true, maxAge: 300_000, parse: (raw) => {
    const blocks = whole(raw)["widgets"];
    if (!isObj(blocks)) throw new Error("No widgets in the answer");
    return lookIds(Object.values(blocks).flatMap((b) => isObj(b) && Array.isArray(b["content"]) ? b["content"].filter(isObj).filter((r) => !q || r["type"] === "Look").map((r) => r["id"]) : [])).slice(0, SHOP_LOOKS);
  } });
  return page(await looks(life, ids, { ...f, q: "", offSale: true }), null); // Roblox has searched: it finds more than the name. One item off sale must not hide a whole look: its card says so
}

export function listOf(me: number, src: Source, cat: Category, sub: Sub, f: Filter): Next {
  if (src === "Inventory") return inventory(me, sub, f);
  if (src === "Favorites") return favorites(me, sub, f);
  if (sub.taxonomy === PUBLISHED) return (life) => shopLooks(life, f);
  return (life, cursor) => read(life, searchUrl(sub.taxonomy ?? "", f, cursor, cat.name === "All"), { private: true, maxAge: 120_000, parse: (raw) => page(rows(raw).map(shopCard), whole(raw)["nextPageCursor"]) });
}
/** Past pages with nothing on them: five at most, then the user says if we go on. */
export async function nextFilled(life: Life, next: Next, token: string): Promise<Page> {
  for (let i = 1; ; i++) {
    const p = await next(life, token);
    if (p.cards.length || p.next === null || p.next === token || i === 5) return p;
    token = p.next;
    await sleep(life, 250);
  }
}
/** Roblox's numbers of what an outfit can be. "own": one the user made. */
export const OUTFIT_KIND: Readonly<Record<number, SetKind | "own">> = { 1: "character", 2: "head", 3: "own", 4: "shoes", 5: "moves", 7: "makeup" };
