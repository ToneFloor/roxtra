// The trade that is open on Roblox's page, or being made on /users/<id>/trade: what is on each side, as far as it can be read, and which trade of
// our lists it is. What can't be read is counted, so that nobody takes the rest for the whole trade.
import { pages, type Life } from "../../../core/net";
import { tabsIn, appOf, openedTrade, under, MARK, type PageSide, type Tabs } from "./page.shared";
import { wholeNumber } from "./reading";
import { itemInfo, listing, myId, outcome, sidesOf, sideSum, type Outcome, type Side, type Trade, type TradeList } from "./store.shared";
import type { Basis, RolimonsItem } from "../rolimons/table";

export type Both<T> = Record<"give" | "get", T>;
export const LISTS = ["Inbound", "Outbound", "Completed", "Inactive"] as const;
/** The trades with exactly these items, and these Robux where the page shows them. More than one: the page alone can't tell which it is. */
export function sameTrades(o: Both<PageSide>, lists: readonly TradeList[] = LISTS): Trade[] {
  const key = (ids: number[]) => ids.sort((a, b) => a - b).join(), give = key(o.give.cards.map((c) => c.id)), get = key(o.get.cards.map((c) => c.id));
  if (!give && !get) return [];
  return lists.flatMap((l) => listing(l).rows).filter((t) => {
    const s = t.shown && sidesOf(t.shown, myId());
    return s && key(s.mine.userAssets.map((a) => a.assetId)) === give && key(s.theirs.userAssets.map((a) => a.assetId)) === get
      && (o.give.robux === null || o.give.robux === s.mine.robux) && (o.get.robux === null || o.get.robux === s.theirs.robux);
  });
}

// ── an offer, before Roblox's confirm box ──
/** `copy`: the id of this one copy. Where a trade is made Roblox gives only that, no link to the item. */
export type OfferItem = { id: number | null; copy: string | null; rap: number | null };
/** `unread`: pictures of something that is no item we know how to read. */
export type Offer = { items: OfferItem[]; robux: number | null; unread: number };
const COPY = "data-collectibleiteminstanceid";
export function readOffer({ box, cards, robux }: PageSide): Offer {
  const found = new Map<Element, OfferItem>(), copyOf = (el: Element) => (el.closest(`[${COPY}]`) ?? el.querySelector(`[${COPY}]`))?.getAttribute(COPY) ?? null;
  const known = (el: Element) => [...found.keys()].some((k) => k.contains(el) || el.contains(k));
  for (const c of cards) found.set(c.el, { id: c.id, copy: copyOf(c.el), rap: null });
  for (const el of box.querySelectorAll(`[${COPY}]`)) if (!known(el)) found.set(el, { id: null, copy: el.getAttribute(COPY), rap: null });
  const typed = box.querySelector("input")?.value.trim(), unread = [...box.querySelectorAll<HTMLImageElement>("img[src*='rbxcdn.com/']")].filter((i) => !known(i) && !i.closest("a[href*='/users/']")).length;
  return { items: [...found.values()], robux: typed === undefined ? robux : typed ? wholeNumber(typed) : 0, unread };
}

type Copy = [copy: string, item: { id: number | null; rap: number | null }];
const num = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null);
/** What somebody can trade, copy by copy. A bundle has no asset id, only its RAP. */
export function parseCopies(raw: unknown): { items: Copy[]; next: string | null } {
  const r = raw as { items?: unknown; nextPageCursor?: unknown } | null;
  if (!Array.isArray(r?.items)) throw new Error("Not a list of items");
  const items = (r.items as { itemTarget?: { itemType?: unknown; targetId?: unknown }; instances?: unknown }[]).flatMap((it) => (Array.isArray(it?.instances) ? it.instances as Record<string, unknown>[] : []).flatMap((i): Copy[] =>
    typeof i?.["collectibleItemInstanceId"] === "string" ? [[i["collectibleItemInstanceId"], { id: it.itemTarget?.itemType === "Bundle" ? null : num(Number(it.itemTarget?.targetId)), rap: num(i["recentAveragePrice"]) }]] : []));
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

export type Judged = { out: Outcome; give: Side; get: Side; /** Items, pictures and Robux amounts without a price: then there is no verdict. */ missing: number };
export function judge(o: Both<Offer>, items: ReadonlyMap<number, RolimonsItem>, basis: Basis, band: number, afterTax: boolean): Judged {
  const side = (x: Offer, receiving: boolean) => sideSum([...x.items.map((i) => itemInfo(i.id ? items.get(i.id) : undefined, i.rap)), ...Array.from({ length: x.unread }, () => ({ rap: null, worth: 0 }))], x.robux, receiving, afterTax);
  const give = side(o.give, false), get = side(o.get, true), gaps = (s: Side) => (basis === "value" ? s.unknownValue : s.unknownRap) + (s.unknownRobux ? 1 : 0), empty = !give.items && !get.items;
  const out = outcome(give, get, basis, band);
  return { out: empty ? { ...out, verdict: "unknown" } : out, give, get, missing: gaps(give) + gaps(get) };
}

// ── where things go ──
export type Shown = { app: Element; tabs: Tabs; trade: Both<PageSide> };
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
