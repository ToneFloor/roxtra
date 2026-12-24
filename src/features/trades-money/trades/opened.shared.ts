// The trade that is open on Roblox's page, or being made on /users/<id>/trade: what is on each side, and which trade of our lists it is.
import { MARK, openedTrade, ROW, tabsIn, type Opened, type PageSide, type Tabs } from "./page.shared";
import { LISTS, type TradeList } from "./reading";
import { itemInfo, listing, myId, sidesOf, tradeOf, type Outcome, type Side, type Trade, type TradeDetail, type TradeOffer } from "./store.shared";
import { outcome, robuxAfterTax, sideSum, type Price } from "../money/sum";
import type { Basis, RolimonsItem } from "../rolimons/table";

export type Both<T> = Record<"give" | "get", T>;
/** A trade's two sides when they are what the page shows, else null: the same items and bundles, copy for copy, and the Robux that Roblox shows without its
 *  fee. An amount in digits we can't read only says that there are some. */
export function onPage(o: Opened, d: TradeDetail | null): ReturnType<typeof sidesOf> {
  const s = d && sidesOf(d, myId()), key = (ids: number[]) => ids.sort((a, b) => a - b).join();
  const same = (p: PageSide, { userAssets, bundles, robux }: TradeOffer) => key(p.cards.map((c) => c.id)) === key(userAssets.map((a) => a.assetId)) && key(p.bundles.map((b) => b.id)) === key(bundles.map((b) => b.id))
    && (p.robux === null ? robux !== 0 : robux !== null && robuxAfterTax(robux) === p.robux);
  return s && same(o.give, s.mine) && same(o.get, s.theirs) ? s : null;
}
/** The trades this can be: the one its row was matched with, else all with this partner in the open tab (null: in any). One that isn't read yet can be it
 *  too, so the page's trade is only known when there is exactly one. */
export function sameTrades(o: Opened, tab: TradeList | null | undefined): Trade[] {
  const its = tradeOf(Number(o.row?.getAttribute(ROW)));
  return (its ? [its] : (tab ? [tab] : LISTS).flatMap((l) => listing(l).rows)).filter((t) => t.user.id === o.who && (!t.shown || !!onPage(o, t.shown)));
}

// ── an offer, before Roblox's confirm window ──
export type OfferItem = { id: number | null; rap: number | null; /** It never has an `id` here: Rolimons knows none. */ bundle?: true };
export type Offer = { items: OfferItem[]; robux: number | null };
/** Where an offer is made: what the page says. */
export const readOffer = ({ cards, bundles, robux }: PageSide): Offer => ({ items: [...cards.map((c) => ({ id: c.id || null, rap: c.rap })), ...bundles.map((b): OfferItem => ({ id: null, rap: b.rap, bundle: true }))], robux });
/** The same from Roblox's record of the trade. */
export function recorded({ mine, theirs }: NonNullable<ReturnType<typeof sidesOf>>): Both<Offer> {
  const offer = (o: TradeOffer): Offer => ({ items: [...o.userAssets.map((a) => ({ id: a.assetId, rap: a.recentAveragePrice || null })), ...o.bundles.map((b): OfferItem => ({ id: null, rap: b.recentAveragePrice || null, bundle: true }))], robux: o.robux });
  return { give: offer(mine), get: offer(theirs) };
}

export type Judged = { out: Outcome; give: Side; get: Side };
export function judge(o: Both<Offer>, items: ReadonlyMap<number, RolimonsItem>, basis: Basis, band: number, afterTax: boolean): Judged {
  // without an id nobody knows what Rolimons says of it, so its RAP can't stand in for a Value
  const priced = (i: OfferItem): Price => (i.id ? itemInfo(items.get(i.id), i.rap) : { rap: i.rap, worth: 0, bundle: i.bundle });
  const give = sideSum(o.give.items.map(priced), o.give.robux, false, afterTax), get = sideSum(o.get.items.map(priced), o.get.robux, true, afterTax);
  return { out: outcome(give, get, basis, band), give, get };
}

// ── where things go ──
export type Shown = { tabs: Tabs; trade: Opened };
export function shownTrade(): Shown | null {
  const trade = openedTrade();
  return trade && { tabs: tabsIn(), trade };
}
/** In our own result card, else under both sides. */
export function putUnder(el: HTMLElement, trade: Both<PageSide>): void {
  const at = document.querySelector(`[${MARK}=res]`) ?? trade.get.box.parentElement!;
  if (el.parentElement !== at) at.append(el);
}
