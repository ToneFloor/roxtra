// Pages of cards for one tab, asked one at a time. A failure stops here and is shown; nothing asks again by itself.
import { item } from "../../../core/lookups";
import { isObj } from "../look/types";
import { ApiError, read, type Life } from "../net";
import { toPrice } from "../view.shared";
import { favUrl, listUrl, lookUrl, needsPrice, ownUrl, parseCatalog, parseFavBundles, parseFavLooks, parseList, parseOwn, parseWidgets, passes, shopUrl, AVATAR_TAB, cardKey, type Card, type Filter, type Page, type Tab } from "./sources";

export type Pager = { /** The next cards that fit the filter; can be none. */ next(): Promise<Card[]>; readonly done: boolean };
const mine = { private: true, maxAge: 60_000, retry: false } as const;

/** Name, creator and price of a published look. null: it is gone. */
export async function lookCard(life: Life, id: string): Promise<Card | null> {
  return read(life, lookUrl(id), { maxAge: 60_000, retry: false, parse: (raw): Card => {
    const l = isObj(raw) ? raw["look"] : null;
    if (!isObj(l)) throw new Error("This look could not be read");
    const items = Array.isArray(l["items"]) ? l["items"].filter(isObj) : [], by = isObj(l["curator"]) ? l["curator"]["name"] : null, total = l["totalValue"];
    const inside = items.flatMap((x) => (x["itemType"] === "Bundle" ? (Array.isArray(x["assetsInBundle"]) ? x["assetsInBundle"].filter(isObj).filter((a) => a["isIncluded"] === true) : []) : [x])).flatMap((x) => (typeof x["id"] === "number" ? [x["id"]] : []));
    return { kind: "Look", id, name: typeof l["name"] === "string" && l["name"].trim() ? l["name"].trim().slice(0, 200) : "Look", type: 0, items: inside, ...(typeof by === "string" ? { creator: by.slice(0, 60) } : {}),
      price: { ...(typeof total === "number" ? { price: total } : {}), isOffSale: items.some((x) => x["isPurchasable"] === false), itemRestrictions: items.flatMap((x) => (Array.isArray(x["itemRestrictions"]) ? x["itemRestrictions"].filter((r): r is string => typeof r === "string") : [])) } };
  } }).catch((e: unknown) => { if (e instanceof ApiError && e.status === 404) return null; throw e; });
}

export function makePager(life: Life, uid: number, tab: Tab, f: Filter, all = false): Pager {
  let cursor = "", at = 0, done = false;
  const seen = new Set<string>();
  /** The catalog's row for each item, only when a price or a creator is asked for. Sets have no price of their own. */
  async function priced(cards: Card[]): Promise<Card[]> {
    if (!needsPrice(f)) return cards;
    const found = await Promise.all(cards.map((c) => (c.kind === "Asset" ? item(life, `Asset:${Number(c.id)}`) : null)));
    return cards.flatMap((c, i): Card[] => { const r = found[i]; return c.kind !== "Asset" ? [] : [r ? { ...c, price: toPrice(r), ...(typeof r["creatorName"] === "string" ? { creator: r["creatorName"] } : {}) } : c]; });
  }
  async function page(): Promise<Page> {
    if (tab.own) { const p = await read(life, ownUrl(tab.own, cursor), { ...mine, parse: parseOwn }); return { ...p, cards: await priced(p.cards) }; }
    if (tab.list) { const p = await read(life, listUrl(uid, tab.list, cursor), { ...mine, parse: parseList(tab.list) }); return { ...p, cards: await priced(p.cards) }; }
    if (tab.shop) return read(life, shopUrl(tab.shop, f, cursor, all), { maxAge: 60_000, retry: false, parse: tab.shop === AVATAR_TAB ? parseWidgets : parseCatalog });
    const kind = tab.fav?.[at];
    if (!kind) return { cards: [], next: "" };
    const o = { ...mine, gap: 1000 }; // Roblox allows about one of these a second
    if (kind[1] !== "Look") {
      const p = await read(life, favUrl(uid, kind, cursor), { ...o, parse: kind[1] === "Bundle" ? parseFavBundles(kind[0]) : parseCatalog });
      return { ...p, cards: p.cards.filter((c) => c.type === kind[0]) };
    }
    const p = await read(life, favUrl(uid, kind, cursor), { ...o, parse: parseFavLooks }), cards: Card[] = [];
    for (let i = 0; i < p.ids.length; i += 4) cards.push(...(await Promise.all(p.ids.slice(i, i + 4).map((id) => lookCard(life, id)))).filter((c) => c !== null));
    return { cards, next: p.next };
  }
  return {
    get done() { return done; },
    async next() {
      if (done) return [];
      const p = await page(), stuck = p.next === cursor;
      if (p.next && !stuck) cursor = p.next;
      else { cursor = ""; at++; done = !tab.fav || at >= tab.fav.length; }
      // the Marketplace has filtered already; its looks have no names here
      return p.cards.filter((c) => { const k = cardKey(c), fresh = !seen.has(k); seen.add(k); return fresh && (!!tab.shop || passes(c, f)); });
    },
  };
}
