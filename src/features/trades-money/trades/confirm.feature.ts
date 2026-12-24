// Win or loss, inside Roblox's own "are you sure?" of a trade. Only text: sending stays Roblox's, and its buttons are never touched or held up.
import { h, type Feature, type Start } from "../../../core";
import { enter, mask, mount } from "../../../ui";
import { sleep } from "../net";
import { tradeSoon } from "./api";
import { judge, onPage, readOffer, recorded, sameTrades, type Both, type Judged, type Offer } from "./opened.shared";
import { openedTrade, type Opened } from "./page.shared";
import { gapsOf, gapWords, isAbort, isKnown, judgedOn, known, listing, more, price, prices, signed, values, valuesFrom, VERDICT, who } from "./store.shared";

export const feature: Feature = { on: "trades.confirm", pages: ["trades", "tradeWith"], when: { near: ".trade-list-detail-offer,.trade-request-window-offer" } };

const BOX = ".foundation-web-dialog-content";
/** Does it agree to a trade? By its place: Accept is the first of three, an outgoing trade has only Cancel; "Make Offer" is the one strong button on its page. */
const agrees = (b: Element): boolean => { const all = b.closest(".trade-buttons")?.children; return all ? all.length > 1 && all[0] === b : b.matches(".trade-request-react .bg-action-emphasis"); };
const LATEST = 30_000; // a slow computer opens the window within this
const MOST = 5; // trades read for one press, when no row says which one it is
const PAGES = 3; // readings of the list for one press: somebody waits

// 176 px: room for the result, so Roblox's buttons below don't move when it comes. A box under 370 px with the longest text still needs more
const CSS = `
.box{box-sizing:border-box;min-height:176px;margin:12px 0;padding:12px 16px;border-radius:var(--rx-r2);background:var(--rx-surface-1);text-align:start}
.box[data-verdict=loss]{background:var(--rx-neg-soft)}[data-verdict=loss] h3{color:var(--rx-neg)}
.two{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:8px 0}.two b{display:block}`;
const CHECK = "Check both sides yourself.";

/** `credit`: some of its numbers are from Rolimons. */
type Checked = Judged & { credit: boolean };
/** What was on the page at the press. */
type Press = { at: number; o: Opened; typed: Both<Offer> };

export const start: Start = (ctx) => {
  const making = ctx.page.name === "tradeWith";
  let press: Press | null = null;
  ctx.on(document, "click", (e) => {
    const b = e.target instanceof Element && !e.target.closest(BOX) ? e.target.closest("button") : null;
    if (!b) return;
    const o = agrees(b) ? openedTrade() : null; // another button opens another window
    press = o && { at: Date.now(), o, typed: { give: readOffer(o.give), get: readOffer(o.get) } };
  }, { capture: true, passive: true });

  ctx.each(`${BOX} .flex.gap-x-small>button+button`, (b) => {
    const p = press;
    press = null;
    if (p && Date.now() - p.at < LATEST) put(b.parentElement!, p);
  });

  function put(buttons: Element, p: Press): void {
    const host = h("div"), say = mask(h("div", { class: "box", role: "status" }, h("p", { class: "muted" }, "Checking both sides…")), "trades");
    buttons.before(host);
    mount(host, { signal: ctx.signal, css: CSS }).box.append(say);
    ctx.undo(() => host.remove());
    void enter(say, { from: "fade" });
    void verdict(p).then((j) => draw(say, j), (e: unknown) => {
      if (!isAbort(e) && !ctx.signal.aborted) say.replaceChildren(h("h3", null, "Not checked"), h("p", null, `This trade's result couldn't be worked out. ${CHECK}`));
    });
  }

  /** Roblox's record of the opened trade, never the short copy: Roblox's scripts can edit that. The page doesn't say how many Robux are offered. Only a
   *  received trade can be accepted, so no tab is asked for: on a phone the tabs are gone by now. When none fits, our list is too old or too short. */
  async function record({ o, at }: Press): Promise<Both<Offer>> {
    await who(ctx);
    for (let left = PAGES; ; left--) {
      const l = listing("Inbound");
      while (l.busy) await sleep(ctx, 100);
      const can = sameTrades(o, "Inbound"), read = await Promise.all(can.slice(0, MOST).map((t) => t.detail ?? tradeSoon(ctx, t.id))), fit = read.flatMap((d) => onPage(o, d) ?? []);
      const sure = can.length <= MOST && !read.includes(null), now = (l.got ?? 0) >= at;
      if (sure && fit.length === 1) return recorded(fit[0]!);
      if (!sure || fit.length || !left || (now && !l.cursor)) throw new Error("Nobody can say which trade this is");
      await more(ctx, "Inbound", !now);
      if (l.error) throw new Error(l.error);
    }
  }
  async function verdict(p: Press): Promise<Checked> {
    const both = making ? p.typed : await record(p);
    const items = [...both.give.items, ...both.get.items], ids = items.flatMap((i) => i.id ?? []);
    await price(ctx, ids);
    const bare = items.filter((i) => i.id && !i.rap && !values.items.get(i.id)?.rap), soon = { signal: AbortSignal.any([ctx.signal, AbortSignal.timeout(5000)]) };
    if (bare.length) { const { rapOf } = await import("./sales"); await Promise.all(bare.map(async (i) => { i.rap = await rapOf(soon, i.id!).catch(() => null); })); } // neither Roblox nor Rolimons said it
    // half of the values missing: all by RAP, never a mix. Else by what the list goes by: bundles alone wait for no values
    const j = judge(both, values.items, (ids.every(isKnown) && prices(ctx).basis) || "rap", ctx.get("trades.fairBand"), ctx.get("trades.robuxAfterTax"));
    return { ...j, credit: ids.length > 0 && values.state === "ok" };
  }

  function draw(say: HTMLElement, { out, give, get, credit }: Checked): void {
    if (ctx.signal.aborted) return;
    const unsure = out.verdict === "unknown", value = out.basis === "value";
    const side = (name: string, s: typeof give, total: number) =>
      h("div", { class: "num" }, h("span", { class: "small muted" }, name), h("b", null, known(total, gapsOf(s, out.basis))),
        value && h("span", { class: "small muted" }, `RAP ${known(s.rap + s.robuxNet, gapsOf(s, "rap")).replace("Unknown", "unknown")}`));
    const what = { win: "is a win for you", fair: "is fair", loss: "is a loss for you", unknown: "" }[out.verdict];
    say.dataset.verdict = out.verdict;
    say.replaceChildren(
      h("h3", { class: "num" }, unsure ? VERDICT.unknown : `This trade ${what}: ${signed(out.diff, out.pct)}`),
      h("div", { class: "two" }, side("You give", give, out.gave), side("You get", get, out.got)),
      h("p", { class: "small muted" }, unsure ? `Not judged: ${gapWords([give, get], out.basis)}. ${CHECK}` : judgedOn(out.basis, get.robux !== get.robuxNet), credit && ` ${valuesFrom()}`));
  }
};
