// "You would lose ...": both sides' Value and RAP inside Roblox's own box that asks to send or accept a trade. It adds text and nothing else: it
// presses nothing, stops nothing, and an item without a price means "no verdict", never "fair". Roblox's words are read in English.
// Adapted from RoValra (GPL-3.0) src/content/features/trading/confirmtrade.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../../core";
import { enter, mask, mount } from "../../../ui";
import { judge, nameCopies, readOffer, sameTrades, type Both, type Judged, type Offer } from "./opened.shared";
import { openedTrade } from "./page.shared";
import { isAbort, isKnown, price, robux, sidesOf, signed, values, who } from "./store.shared";

export const feature: Feature = { on: "trades.confirm", pages: ["trades", "other"], when: { near: ".trade-request-window-offer,[data-collectibleiteminstanceid],#content a[href*='/catalog/']" } };

const DIALOG = ":is(.modal-window,.foundation-web-dialog-content,[role=dialog],[role=alertdialog])", PRESS = "button,[role=button],a", WORDS = /^(make offer|send( offer| trade| request| trade request)?|accept( trade)?)$/i;
const said = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
const CSS = `.box{box-sizing:border-box;min-height:132px;margin:12px 0;padding:12px 16px;border-radius:var(--rx-r2);background:var(--rx-surface-3);text-align:start}
.box[data-verdict=loss]{background:var(--rx-neg-soft)}h3{margin:0 0 8px}[data-verdict=loss] h3{color:var(--rx-neg)}
.two{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:8px}.two b{display:block}`;

export const start: Start = async (ctx) => {
  const making = /^\/users\/\d+\/trade(\/|$)/i.test(ctx.page.path);
  if (ctx.page.name === "other" && !making) return;
  let asked: { at: number; offers: Both<Offer>; known: ReturnType<typeof sameTrades>[0] | null } | null = null;
  ctx.on(document, "click", (e) => {
    const b = (e.target as Element | null)?.closest?.(PRESS);
    if (!b || b.closest(DIALOG) || !WORDS.test(said(b))) return;
    const o = openedTrade(document.querySelector("#content") ?? document.body), same = o && !making ? sameTrades(o) : [];
    asked = o && { at: Date.now(), offers: { give: readOffer(o.give), get: readOffer(o.get) }, known: same.length === 1 ? same[0]! : null };
  }, { capture: true, passive: true });
  ctx.each(`${DIALOG} :is(button,[role=button])`, (b) => {
    if (!asked || Date.now() - asked.at > 5000) return;
    const { offers, known } = asked;
    asked = null; // one press, one box
    ctx.after(30, () => { const d = b.closest(DIALOG); if (d) void warn(d, offers, known); }); // its other buttons are there by then
  });

  async function warn(dialog: Element, offers: Both<Offer>, known: ReturnType<typeof sameTrades>[0] | null): Promise<void> {
    const host = mask(h("div"), "trades"), box = h("div", { class: "box", role: "status" }, h("p", { class: "muted" }, "Checking both sides…"));
    footer(dialog).before(host);
    ctx.undo(() => host.remove());
    mount(host, { signal: ctx.signal, css: CSS }).box.append(box);
    void enter(box);
    try {
      const me = await who(ctx), sides = known?.shown ? sidesOf(known.shown, me) : null;
      if (sides) for (const [side, from] of [["give", sides.mine], ["get", sides.theirs]] as const) { // Roblox's own record of this trade, not the page
        offers[side] = { items: from.userAssets.map((a) => ({ id: a.assetId, copy: null, rap: a.recentAveragePrice || null })), robux: from.robux, unread: 0 };
      } else await Promise.all([nameCopies(ctx, offers.give, me), nameCopies(ctx, offers.get, making ? ctx.page.id : null)]);
      const ids = [...offers.give.items, ...offers.get.items].flatMap((i) => i.id ?? []);
      await price(ctx, ids);
      const basis = ctx.get("trades.rolimons") && values.state === "ok" && ids.every(isKnown) && ctx.get("trades.valueBasis") !== "rap" ? "value" : "rap";
      paint(box, judge(offers, values.items, basis, ctx.get("trades.fairBand"), ctx.get("trades.robuxAfterTax")));
    } catch (e) { if (!isAbort(e)) box.replaceChildren(h("h3", null, "Not checked"), h("p", null, "The values could not be read. Check both sides yourself.")); }
  }
};

const TITLE = { win: "In your favour", fair: "About even", loss: "You would lose on this trade", unknown: "Can't judge this trade" } as const;
function paint(box: HTMLElement, { out, give, get, missing }: Judged): void {
  const unknown = out.verdict === "unknown", all = (s: typeof give) => (s.unknownRobux || (out.basis === "value" ? s.unknownValue : s.unknownRap) ? "at least " : "");
  const side = (name: string, s: typeof give, total: number) => h("div", { class: "num" }, h("span", { class: "muted small" }, name), h("b", null, all(s) + robux(total)), out.basis === "value" && h("span", { class: "muted small" }, `RAP ${s.unknownRap ? "at least " : ""}${robux(s.rap + s.robuxNet)}`));
  box.dataset["verdict"] = out.verdict;
  box.replaceChildren(h("h3", { class: "num" }, unknown ? TITLE.unknown : `${TITLE[out.verdict]}: ${signed(out.diff, out.pct)}`), h("div", { class: "two" }, side("You give", give, out.gave), side("You get", get, out.got)),
    h("p", { class: "small muted" }, unknown ? `${missing || "Some"} ${missing === 1 ? "thing has" : "things have"} no price we can read. Check both sides yourself.` : `By ${out.basis === "value" ? "Rolimons Value, or RAP where there is none" : "RAP"}${get.robuxNet !== get.robux ? ", Robux after Roblox's 30% fee" : ""}.`));
}
/** The row of buttons, so that our box stands right above it; the last button itself when there is no such row. */
function footer(dialog: Element): Element {
  const press = (el: Element) => [...el.querySelectorAll("button,[role=button]")], bare = (s: string) => s.replace(/\s/g, "");
  let el = press(dialog).at(-1)!;
  while (el.parentElement && el.parentElement !== dialog && bare(el.parentElement.textContent ?? "") === bare(press(el.parentElement).map((b) => b.textContent).join(""))) el = el.parentElement;
  return el;
}
