// Adapted from RoValra (GPL-3.0) content/features/catalog/{pricefloor,ownedSince,lastEquipped,recentlyViewed}.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// What the Details row says about an item. Every fact has a fixed place: a late answer fills its own place, or leaves it, and pushes nothing around.
import { h, report, type Ctx, type SettingId } from "../../core";
import { passes } from "../../core/again";
import { button, mask, type Child } from "../../ui";
import { collapse, reorder, rollingNumber, swap } from "../../ui/flow.shared";
import { textField } from "../../ui/forms.shared";
import { dateTime } from "../../core/format";
import { person } from "../../core/lookups";
import type { Ask } from "./ask";
import { fact, factWaiting } from "./bits";
import { bundleIds } from "./bundleIds";
import { bundlesOf, resaleOf } from "./data";
import { datedAs, since } from "./friendsSince";
import { cachedFriends, friendsNote, friendsHeadline, friendsOwn, ownerNames, type FriendOwners } from "./friends";
import { ownedSince } from "./owned";
import { statusOf } from "./ask";
import { marketShows } from "./page.shared";
import { afterFee, feeRows, floorStatus, gameHref, isLimitedItem, itemHref, listedPrice, ownedPrice, parseFloor, parseGames, parsePrice, priceFloorQuery, rapAfter, remainingText, resalePrice, robux, saleTimer, soldInUniverses, type ItemDetails, type ItemRef } from "./parse.shared";

export const CELLS: readonly SettingId[] = ["items.fee", "items.priceFloor", "items.saleTimer", "items.ownedPrice", "items.rapAfter", "items.friendsOwn", "items.friendsOwnSince", "items.soldIn", "items.owned", "items.bundles", "items.bundleIds"];
export type Need = { ctx: Ctx; ask: Ask; item: ItemRef; d: ItemDetails; me: number | null; /** Ends when the row is drawn again or the page changes. */ signal: AbortSignal };

/** The row's content. `onEmpty`: nothing (left) to say. */
export function cells(n: Need, onEmpty: () => void): Child {
  const { ctx, d, me, item } = n, on = (id: SettingId) => !!ctx.get(id);
  const grid = h("div", { class: "facts" }), more = h("div");
  const add = (el: HTMLElement | null) => { if (el) grid.append(el); };
  let late = 0;
  const check = () => { if (!late && !n.signal.aborted && !grid.childElementCount && ![...more.children].some((x) => !(x as HTMLElement).hidden)) onEmpty(); };
  /** Asked again after a lost answer. `lost`: still none after the last time, which is not "nothing to say". */
  const ask = (get: () => Promise<HTMLElement | null>, then: (got: HTMLElement | null, lost: boolean) => void) => {
    const o: { got: HTMLElement | null; lost: boolean } = { got: null, lost: false };
    late++;
    void ctx.again(async () => { if (n.signal.aborted) return; try { o.got = await get(); o.lost = false; } catch (e) { o.lost = passes(e); throw e; } }).then(() => { late--; if (n.signal.aborted) return; then(o.got, o.lost); check(); });
  };
  /** A fact that needs its own question: its place is kept until the answer. */
  const lateFact = (label: string, get: () => Promise<HTMLElement | null>) => {
    const el = factWaiting(label), go = () => ask(get, (got, lost) => {
      if (got) { void swap(el, [...got.childNodes]); if (got.title) el.title = got.title; }
      else if (lost) void swap(el, [...fact(label, button({ label: "Try again", size: "s", onPress: () => { void swap(el, [...factWaiting(label).childNodes]); go(); } }).el, "Couldn't load this.").childNodes]);
      else void reorder(grid, () => el.remove());
    });
    add(el); go();
  };
  /** A list under the facts: opens when it has something. */
  const lateList = (get: () => Promise<HTMLElement | null>) => {
    const el = h("div", { hidden: true });
    more.append(el);
    ask(get, (got) => { if (got) { el.append(got); void collapse(el, true); } });
  };

  if (on("items.priceFloor") && me) { const q = priceFloorQuery(d, item.type === "Bundle"); if (q) lateFact("Price floor", () => floor(n, q)); }
  if (on("items.fee")) for (const r of feeRows(d)) { const f = afterFee(r.price); add(fact(`You receive (${r.label.toLowerCase()})`, robux(f.receive), `after the 30% fee (${robux(f.fee)}) on ${robux(r.price)}`)); }
  if (on("items.saleTimer")) add(timer(n));
  if (on("items.ownedPrice") && me) add(mine(n));
  if (on("items.rapAfter") && item.type === "Asset" && isLimitedItem(d) && resalePrice(d)) lateFact("Estimated RAP if you buy", () => rap(n));
  if (on("items.friendsOwn") && me) add(friends(n, me));
  if (on("items.owned") && me && d.owned) add(owned(n));
  if (on("items.fee") && (isLimitedItem(d) || resalePrice(d) !== null)) more.append(sellAt(n)); // only what can be sold again
  if (on("items.soldIn")) lateList(() => games(n));
  if (on("items.bundles") && item.type === "Asset") lateList(() => bundles(n));
  if (on("items.bundleIds") && item.type === "Bundle") { const ids = bundleIds(d.bundledItems); if (ids) more.append(ids); }
  check();
  return [grid, more];
}

async function floor({ ask, d }: Need, query: string): Promise<HTMLElement | null> {
  // signed out or not allowed: Roblox refuses, and the fact goes away
  const least = await ask(`https://itemconfiguration.roblox.com/v1/items/price-floor?${query}`, { parse: parseFloor, private: true, maxAge: 600_000, retry: false }).catch((e: unknown) => { if ([401, 403].includes(statusOf(e))) return null; throw e; });
  if (least === null) return null;
  const price = listedPrice(d), s = price === null ? null : floorStatus(price, least);
  return fact("Price floor", robux(least), !s ? "the lowest price Roblox lets creators set" : s.status === "at" ? h("span", { class: "pos" }, "Sells at the floor") : `${robux(s.diff)} ${s.status} the floor`, "Roblox's lowest price for this kind of item");
}

function timer({ ctx, d, signal }: Need): HTMLElement | null {
  const t = saleTimer(d);
  if (!t) return null;
  const text = h("span", null, t.text), end = Date.now() + t.ms;
  const stop = ctx.every(30_000, () => { const left = end - Date.now(); text.textContent = left > 0 ? remainingText(left) : "now"; if (left <= 0) stop(); });
  signal.addEventListener("abort", stop, { once: true });
  return fact("Leaves sale in", text, dateTime(t.at), "Roblox does not show the end of a limited-time sale. This is its exact time.");
}

function mine({ d }: Need): HTMLElement | null {
  const price = ownedPrice(d);
  return price === null ? null : fact("Price (you own this)", price === 0 ? "Free" : robux(price), price === resalePrice(d) ? "Lowest resale" : null);
}

/** "Price (you own this)" already says the lowest resale: then the other facts don't say that number again. */
const saidResale = ({ ctx, me, d }: Need): boolean => !!me && !!ctx.get("items.ownedPrice") && ownedPrice(d) !== null && ownedPrice(d) === resalePrice(d);

async function rap(n: Need): Promise<HTMLElement | null> {
  const { ctx, ask, item, d } = n, said = saidResale(n);
  const price = resalePrice(d), now = (await resaleOf(ask, item.id, d)).rap, after = now && price ? rapAfter(now, price) : null;
  if (after === null) return null;
  const note = h("span"), words = (low: number | null, shown: number | null) => `at the lowest resale${said || low === price ? "" : `, ${robux(price!)}`}.${shown === now ? "" : ` RAP now ${robux(now!)}.`}`;
  note.textContent = words(null, null);
  marketShows.hear(ctx, (m) => { note.textContent = words(m.low, m.rap); });
  return fact("Estimated RAP if you buy", robux(after), note, "An estimate: it assumes RAP moves a tenth of the way to each sale price. Roblox does not publish how RAP moves.");
}

function sellAt(n: Need): HTMLElement {
  const { ctx, d } = n;
  const base = resalePrice(d), out = rollingNumber(0, robux), none = h("span", null, "-"), fee = h("span", { class: "small muted" }), basis = base === null || saidResale(n) ? null : h("span", { class: "small muted" }, `Lowest resale: ${robux(base)}`);
  const show = (typed: string) => {
    const price = typed.trim() ? parsePrice(typed) : base, f = price === null ? null : afterFee(price);
    if (f) out.set({ value: f.receive });
    out.el.hidden = !f; none.hidden = !!f;
    fee.textContent = f ? `after the 30% fee of ${robux(f.fee)}` : "after the 30% fee";
  };
  const field = textField({ label: "Sell at", hideLabel: true, placeholder: base === null ? "Your price" : "Lowest resale", type: "number", maxLength: 14 });
  field.input.addEventListener("input", () => show(field.input.value)); // not the kit's onInput: that skips what is typed while the row fades in, and this only does a sum
  field.input.setAttribute("inputmode", "numeric");
  show("");
  if (basis) marketShows.hear(ctx, (m) => { basis.hidden = m.low === base; });
  return h("div", { class: "sell" }, h("b", null, "Sell at"), field.el, basis, h("span", { role: "status" }, "You receive ", h("b", { class: "num" }, out.el, none)), fee);
}
export const SELL_CSS = `.sell{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin-top:16px}.sell>.k-fd{width:144px}`;

function friends({ ctx, ask, item, d, signal }: Need, me: number): HTMLElement {
  const box = h("div", { class: "fact" }), stop = AbortSignal.any([signal, ctx.signal]), nameOf = async (id: number) => (await person({ signal: stop }, id))?.displayName ?? null;
  const answer = (f: FriendOwners): Child => {
    const names = ownerNames(f), note = friendsNote(f), part = f.owners.length && ctx.get("items.friendsOwnSince") ? datedAs(item, d) : null;
    return [...fact("Who owns this", friendsHeadline(f), [names ? mask(h("span", null, names), "friends") : null, names && note ? " " : null, note]).childNodes, part && since(ask, stop, f.owners, part, nameOf)];
  };
  const kept = cachedFriends(me, item);
  if (kept) { box.append(...(answer(kept) as (Node | null)[]).filter((x) => x !== null)); return box; }
  const say = h("div", { class: "small", role: "status" });
  const b = button({ label: "Check friends", size: "s", onPress: async () => {
    b.set({ busy: true }); say.textContent = "";
    try { const f = await friendsOwn(ask, me, item, stop, nameOf); void swap(box, answer(f)); }
    catch (e) { if (signal.aborted) return; report("items", e); b.set({ busy: false, label: "Try again" }); say.textContent = "Roblox did not answer."; }
  } });
  b.el.title = "Asks Roblox about up to 100 of your friends, a few at a time";
  box.append(h("div", { class: "small" }, "Who owns this"), h("div", { class: "v" }, b.el), say);
  return box;
}

function owned({ ask, item, d, signal }: Need): HTMLElement {
  const say = h("div", { class: "small", role: "status" }), box = h("div", { class: "fact" });
  const b = button({ label: "When did I get it?", size: "s", onPress: async () => {
    b.set({ busy: true }); say.textContent = "";
    try { const text = await ownedSince(ask, item, d); if (signal.aborted) return;
      const m = /^(Owned since .+?) \((.+?)\)\. (.*)$/.exec(text), f = m && fact("You own this", m[1], `${m[2]}. ${m[3]}`);
      void swap(box, f ? [f.firstElementChild, ...[...f.children].slice(1).map((x) => mask(x as HTMLElement, "roxtra"))] : [h("div", { class: "small" }, "You own this"), mask(h("div", { role: "status" }, text), "roxtra")]); }
    catch (e) { if (signal.aborted) return; report("items", e); b.set({ busy: false, label: "Try again" }); say.textContent = [401, 403].includes(statusOf(e)) ? "Roblox would not share your inventory here." : "Couldn't look this up right now."; }
  } });
  box.append(h("div", { class: "small" }, "You own this"), h("div", { class: "v" }, b.el), say);
  return box;
}

const links = (title: string, all: readonly { label: string; href: string; tip: string }[]): HTMLElement =>
  h("div", { style: { paddingTop: "16px" } }, h("div", { class: "small muted" }, title), h("div", { class: "links" }, all.map((l) => { const b = button({ label: l.label, href: l.href, size: "s" }).el; b.title = l.tip; return b; })));

async function games({ ask, d }: Need): Promise<HTMLElement | null> {
  let ids = soldInUniverses(d);
  if (!ids.length && d.collectibleItemId) { // the item's own page data often leaves the games out; the marketplace record has them
    const first = (json: unknown) => (Array.isArray(json) ? json[0] : (json as { data?: unknown[] } | null)?.data?.[0]) as Parameters<typeof soldInUniverses>[0];
    ids = soldInUniverses(await ask("https://apis.roblox.com/marketplace-items/v1/items/details", { parse: first, body: { itemIds: [d.collectibleItemId] }, maxAge: 600_000 }));
  }
  if (!ids.length) return null;
  const list = await ask(`https://games.roblox.com/v1/games?universeIds=${ids.join(",")}`, { parse: (j) => parseGames(j, ids), maxAge: 600_000 });
  return list.length ? links("Also sold in these games", list.map((g) => ({ label: g.name, href: gameHref(g.placeId, g.name), tip: g.name }))) : null;
}
async function bundles({ ask, item }: Need): Promise<HTMLElement | null> {
  const list = await bundlesOf(ask, item.id);
  return list.length ? links(`Comes in ${list.length} bundle${list.length === 1 ? "" : "s"}`, list.map((b) => {
    const price = b.price === null ? "" : ` · ${robux(b.price)}`;
    return { label: b.name + price, href: itemHref({ type: "Bundle", id: b.id }, b.name), tip: `${b.name}: ${b.count} items${price}` };
  })) : null;
}
