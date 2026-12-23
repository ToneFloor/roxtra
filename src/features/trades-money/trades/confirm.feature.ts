// Win or loss, inside Roblox's own "are you sure?" of a trade. Only text: sending stays Roblox's, and its buttons are never touched or held up.
import { h, type Feature, type Start } from "../../../core";
import { enter, mask, mount } from "../../../ui";
import { tradeSoon } from "./api";
import { judge, nameCopies, onPage, readOffer, sameTrades, type Both, type Judged, type Offer } from "./opened.shared";
import { openedTrade, tabsIn, type Opened } from "./page.shared";
import { countedBy, isAbort, isKnown, known, price, signed, values, VERDICT, who, type Trade } from "./store.shared";

export const feature: Feature = { on: "trades.confirm", pages: ["trades", "tradeWith"], when: { near: '.trade-request-window-offer,[data-collectibleiteminstanceid],#content a[href*="/catalog/"]' } };

const BOXES = ".modal-window,.foundation-web-dialog-content,[role=dialog],[role=alertdialog]", BUTTONS = 'button,[role=button],a[class*="btn"]';
const WORDS = /^(make offer|send( (offer|trade|request|trade request))?|accept( trade)?)$/i;
const LATEST = 30_000; // a slow computer or connection opens the box within this
const SETTLE = 50; // three frames: the box's buttons don't all come in the same one

const CSS = `
.box{box-sizing:border-box;min-height:132px;margin:12px 0;padding:12px 16px;border-radius:var(--rx-r2);background:var(--rx-surface-1);text-align:start}
.box[data-verdict=loss]{background:var(--rx-neg-soft)}[data-verdict=loss] h3{color:var(--rx-neg)}
.two{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:8px 0}.two b{display:block}`;
const CHECK = "Check both sides yourself.";

/** What was on the page at the press. `trade`: the only one of our lists that it can be. */
type Press = { at: number; o: Opened; page: Both<Offer>; trade: Trade | null; open: Set<Element> };

export const start: Start = (ctx) => {
  const making = ctx.page.name === "tradeWith";
  let press: Press | null = null;

  function read(): Press | null {
    const root = document.querySelector("#content") ?? document.body, o = openedTrade(root), same = o && !making ? sameTrades(o, tabsIn(root)?.open) : [];
    return o && { at: Date.now(), o, page: { give: readOffer(o.give), get: readOffer(o.get) }, trade: same.length === 1 ? same[0]! : null, open: new Set([...document.querySelectorAll(BOXES)].filter((b) => b.checkVisibility())) };
  }
  ctx.on(document, "click", (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (t?.closest(BOXES)) return;
    const text = t?.closest(BUTTONS)?.textContent?.replace(/\s+/g, " ").trim();
    if (text !== undefined) press = WORDS.test(text) ? read() : null; // another button may open another box. A click beside the buttons while a slow page thinks changes nothing
  }, { capture: true, passive: true });

  ctx.each(`:is(${BOXES}) :is(${BUTTONS})`, (b) => {
    const box = b.closest<HTMLElement>(BOXES)!, p = press;
    if (!p || p.open.has(box)) return;
    press = null;
    if (Date.now() - p.at < LATEST) ctx.after(SETTLE, () => put(box, p));
  });

  function put(dialog: HTMLElement, p: Press): void {
    let row: Element | undefined = [...dialog.querySelectorAll(BUTTONS)].at(-1);
    if (!row || !dialog.isConnected) return;
    // up to the row of the buttons. A spinner or a divider in it is no reason to stop; words, a field or a picture above them are
    const { top, bottom } = row.getBoundingClientRect(), beside = (i: Element) => { const r = i.getBoundingClientRect(), y = (r.top + r.bottom) / 2; return i.matches("img") && y >= top && y <= bottom; };
    const inRow = (c: Element) => c.matches(BUTTONS) || !!c.querySelector(BUTTONS) || (!c.textContent?.trim() && [c, ...c.querySelectorAll("img,input")].every((x) => !x.matches("img,input") || beside(x)));
    for (let up = row.parentElement; up && up !== dialog && [...up.children].every(inRow); up = up.parentElement) row = up;
    const host = h("div"), say = mask(h("div", { class: "box", role: "status" }, h("p", { class: "muted" }, "Checking both sides…")), "trades");
    row.before(host);
    mount(host, { signal: ctx.signal, css: CSS }).box.append(say);
    ctx.undo(() => host.remove());
    void enter(say, { from: "fade" });
    void verdict(p).then((j) => draw(say, j), (e: unknown) => {
      if (!isAbort(e) && !ctx.signal.aborted) say.replaceChildren(h("h3", null, "Not checked"), h("p", null, `The values couldn't be read. ${CHECK}`));
    });
  }

  async function verdict({ o, page, trade }: Press): Promise<Judged> {
    const me = await who(ctx);
    let both = page;
    const record = trade && (trade.detail ?? await tradeSoon(ctx, trade.id)); // never the short copy: Roblox's scripts can edit that
    const s = onPage(o, record); // null: what the page showed has to do
    if (s) {
      const side = (o: typeof s.mine): Offer => ({ items: o.userAssets.map((a) => ({ id: a.assetId || null, copy: null, rap: a.recentAveragePrice || null })), robux: o.robux, unread: 0 });
      both = { give: side(s.mine), get: side(s.theirs) };
    } else await Promise.all([nameCopies(ctx, both.give, me), nameCopies(ctx, both.get, making ? ctx.page.id : null)]);
    const items = [...both.give.items, ...both.get.items], ids = items.flatMap((i) => i.id ?? []);
    await price(ctx, ids);
    const bare = items.filter((i) => i.id && !i.rap && !values.items.get(i.id)?.rap), soon = { signal: AbortSignal.any([ctx.signal, AbortSignal.timeout(5000)]) };
    if (bare.length) { const { rapOf } = await import("./sales"); await Promise.all(bare.map(async (i) => { i.rap = await rapOf(soon, i.id!).catch(() => null); })); } // neither the page nor Rolimons said it
    // half of the values missing: all by RAP, never a mix
    const byValue = ctx.get("trades.rolimons") && values.state === "ok" && ctx.get("trades.valueBasis") !== "rap" && ids.every(isKnown);
    const j = judge(both, values.items, byValue ? "value" : "rap", ctx.get("trades.fairBand"), ctx.get("trades.robuxAfterTax"));
    if (trade && !record && j.out.verdict === "unknown") throw new Error("The trade couldn't be read");
    return j;
  }

  function draw(say: HTMLElement, { out, give, get, missing }: Judged): void {
    if (ctx.signal.aborted) return;
    const unsure = out.verdict === "unknown", value = out.basis === "value", nothing = !give.items && !get.items;
    const side = (name: string, s: typeof give, total: number) => {
      const gap = (n: number) => n || s.unknownRobux || nothing;
      return h("div", { class: "num" }, h("span", { class: "small muted" }, name), h("b", null, known(total, gap(value ? s.unknownValue : s.unknownRap))),
        value && h("span", { class: "small muted" }, `RAP ${known(s.rap + s.robuxNet, gap(s.unknownRap)).replace("Unknown", "unknown")}`));
    };
    const what = { win: "is a win for you", fair: "is fair", loss: "is a loss for you", unknown: "" }[out.verdict];
    say.dataset.verdict = out.verdict;
    say.replaceChildren(
      h("h3", { class: "num" }, unsure ? VERDICT.unknown : `This trade ${what}: ${signed(out.diff, out.pct)}`),
      h("div", { class: "two" }, side("You give", give, out.gave), side("You get", get, out.got)),
      h("p", { class: "small muted" }, unsure ? `${missing === 1 ? "One item or amount" : missing ? `${missing} items or amounts` : "Some items or amounts"} couldn't be read. ${CHECK}`
        : `Judged on ${countedBy(out.basis)}${get.robux !== get.robuxNet ? ", Robux after Roblox's 30% fee" : ""}.`));
  }
};
