// The trade that is open on Roblox's page, or being made on /users/<id>/trade: what is on each side, as far as it can be read, and which trade of
// our lists it is. What can't be read is counted, so that nobody takes the rest for the whole trade.
import { pages, type Life } from "../../../core/net";
import { fits } from "../page/digits";
import { tabsIn, appOf, openedTrade, under, MARK, type Opened, type PageSide, type Tabs } from "./page.shared";
import { isWith, wholeNumber } from "./reading";
import { itemInfo, listing, myId, sidesOf, type Outcome, type Side, type Trade, type TradeDetail, type TradeList, type TradeOffer } from "./store.shared";
import { outcome, sideSum, type Price } from "../money/sum";
import type { Basis, RolimonsItem } from "../rolimons/table";

export type Both<T> = Record<"give" | "get", T>;
export const LISTS = ["Inbound", "Outbound", "Completed", "Inactive"] as const;
/** A trade's two sides when they are what the page shows: the same items, bundles and Robux, also where the page cuts them short ("10K+" is no 1,000).
 *  Else null, as for a bundle whose id the page doesn't give. */
export function onPage(o: Opened, d: TradeDetail | null): ReturnType<typeof sidesOf> {
  const s = d && sidesOf(d, myId()), key = (ids: number[]) => ids.sort((a, b) => a - b).join();
  const same = (p: PageSide, { userAssets, bundles, robux }: TradeOffer) => {
    const cut = p.robux === null && /\d+([.,]\d+)?\s*[kmb](?![a-z])/i.exec(p.says)?.[0].replace(",", "."); // "1,5K" in other languages
    return key(p.cards.map((c) => c.id)) === key(userAssets.map((a) => a.assetId)) && key(p.bundles.map((b) => b.id)) === key(bundles.map((b) => b.id)) && (cut ? robux !== null && fits(robux, cut) : p.robux === null || p.robux === robux);
  };
  return s && same(o.give, s.mine) && same(o.get, s.theirs) ? s : null;
}
/** The trades this can be: in the open tab (null: any), with the partner the page names. One that isn't read yet can be it too, so the page's trade is
 *  only known when there is exactly one. */
export function sameTrades(o: Opened, tab: TradeList | null | undefined): Trade[] {
  if (![o.give, o.get].some((s) => s.cards.length + s.bundles.length)) return [];
  return (tab ? [tab] : LISTS).flatMap((l) => listing(l).rows).filter((t) => isWith(t, o.who) && (!t.shown || !!onPage(o, t.shown)));
}

// ── an offer, before Roblox's confirm box ──
/** `copy`: the id of this one copy. Where a trade is made Roblox gives only that, no link to the item. */
export type OfferItem = { id: number | null; copy: string | null; rap: number | null; /** It never has an `id` here: Rolimons knows none. */ bundle?: true };
/** `unread`: pictures of something that is no item we know how to read. */
export type Offer = { items: OfferItem[]; robux: number | null; unread: number };
const COPY = "data-collectibleiteminstanceid";
export function readOffer({ box, cards, bundles, robux }: PageSide): Offer {
  const found = new Map<Element, OfferItem>(), copyOf = (el: Element) => (el.closest(`[${COPY}]`) ?? el.querySelector(`[${COPY}]`))?.getAttribute(COPY) ?? null;
  const known = (el: Element) => [...found.keys()].some((k) => k.contains(el) || el.contains(k));
  for (const c of cards) found.set(c.el, { id: c.id, copy: copyOf(c.el), rap: null });
  for (const b of bundles) if (!known(b.el)) found.set(b.el, { id: null, copy: copyOf(b.el), rap: null, bundle: true });
  for (const el of box.querySelectorAll(`[${COPY}]`)) if (!known(el)) found.set(el, { id: null, copy: el.getAttribute(COPY), rap: null });
  const typed = box.querySelector("input")?.value.trim(), pics = [...box.querySelectorAll<HTMLImageElement>("img[src*='rbxcdn.com/']")].filter((i) => !known(i) && !i.closest("a[href*='/users/']"));
  return { items: [...found.values()], robux: typed === undefined ? robux : typed ? wholeNumber(typed) : 0, unread: pics.length };
}
/** The same from Roblox's record of the trade. */
export function recorded({ mine, theirs }: NonNullable<ReturnType<typeof sidesOf>>): Both<Offer> {
  const offer = (o: TradeOffer): Offer => ({ items: [...o.userAssets.map((a) => ({ id: a.assetId, copy: null, rap: a.recentAveragePrice || null })), ...o.bundles.map((b): OfferItem => ({ id: null, copy: null, rap: b.recentAveragePrice || null, bundle: true }))], robux: o.robux, unread: 0 });
  return { give: offer(mine), get: offer(theirs) };
}

type Copy = [copy: string, item: Omit<OfferItem, "copy">];
const num = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null);
/** What somebody can trade, copy by copy. A bundle has no asset id, only its RAP. */
export function parseCopies(raw: unknown): { items: Copy[]; next: string | null } {
  const r = raw as { items?: unknown; nextPageCursor?: unknown } | null;
  if (!Array.isArray(r?.items)) throw new Error("Not a list of items");
  const items = (r.items as { itemTarget?: { itemType?: unknown; targetId?: unknown }; instances?: unknown }[]).flatMap((it) => (Array.isArray(it?.instances) ? it.instances as Record<string, unknown>[] : []).flatMap((i): Copy[] =>
    typeof i?.["collectibleItemInstanceId"] === "string" ? [[i["collectibleItemInstanceId"], { ...(it.itemTarget?.itemType === "Bundle" ? { id: null, bundle: true } : { id: num(Number(it.itemTarget?.targetId)) }), rap: num(i["recentAveragePrice"]) }]] : []));
  return { items, next: typeof r.nextPageCursor === "string" ? r.nextPageCursor : null };
}
/** Fills in what the page doesn't say about `owner`'s side. What stays without an id and a RAP is unknown. */
export async function nameCopies(life: Life, offer: Offer, owner: number | null): Promise<void> {
  if (!owner || offer.items.every((i) => i.id || !i.copy)) return;
  const { items, error } = await pages<Copy>(life, (c) => `https://trades.roblox.com/v2/users/${owner}/tradableitems?sortBy=CreationTime&sortOrder=Desc&limit=100&cursor=${encodeURIComponent(c)}`, { max: 5, private: true, maxAge: 60_000, retry: false, parse: parseCopies });
  const all = new Map(items);
  for (const i of offer.items) Object.assign(i, i.copy ? all.get(i.copy) : null);
  if (error && offer.items.some((i) => !i.id && !i.rap)) throw error;
}

export type Judged = { out: Outcome; give: Side; get: Side };
export function judge(o: Both<Offer>, items: ReadonlyMap<number, RolimonsItem>, basis: Basis, band: number, afterTax: boolean): Judged {
  // without an id nobody knows what Rolimons says of it, so its RAP can't stand in for a Value
  const priced = (i: OfferItem): Price => (i.id ? itemInfo(items.get(i.id), i.rap) : { rap: i.rap, worth: 0, bundle: i.bundle });
  const side = (x: Offer, receiving: boolean) => sideSum([...x.items.map(priced), ...Array.from({ length: x.unread }, () => ({ rap: null, worth: 0 }))], x.robux, receiving, afterTax);
  const give = side(o.give, false), get = side(o.get, true);
  return { out: outcome(give, get, basis, band), give, get };
}

// ── where things go ──
export type Shown = { app: Element; tabs: Tabs; trade: Opened };
export function shownTrade(): Shown | null {
  const tabs = tabsIn(document.querySelector("#content") ?? document), app = tabs && appOf(tabs), trade = app && openedTrade(app);
  return tabs && app && trade ? { tabs, app, trade } : null;
}
/** In our own result card, else under both sides. */
export function putUnder(el: HTMLElement, trade: Both<PageSide>): void {
  const card = document.querySelector(`[${MARK}=res]`), { at, where } = card ? { at: card, where: "last" } : under(trade);
  if (el.parentElement === (where === "last" ? at : at.parentElement)) return;
  if (where === "last") at.append(el); else at.after(el);
}
