// The same as one short line under the price on catalog and avatar shop cards. No request per card: a reseller's price is known by the
// card's own Limited mark, and the percentage is the viewer's.
import { h, type Feature, type Start } from "../../../core";
import { enter } from "../../../ui";
import { robux } from "../money/format";
import { parseRobuxAmount } from "../money/fiat";
import { looksResale, plusQuote } from "../money/plus";
import { tierFor } from "./tier";

const CARD = ".item-card-container,ul.item-cards-stackable>li.list-item", PRICE = ".item-card-container .text-robux-tile,ul.item-cards-stackable>li.list-item .text-robux-tile";
export const feature: Feature = { on: "plus.tier", pages: ["catalog", "avatar"], when: { near: PRICE } };
export const start: Start = async (ctx) => {
  const tier = await tierFor(ctx, null, true);
  if (!tier || ctx.signal.aborted) return;
  ctx.style(`.rx-plus-card{font:600 12px/16px var(--rx-font);color:var(--rx-pos);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`);
  ctx.each<HTMLElement>(PRICE, (el) => {
    const card = el.closest(CARD), line = h("div", { class: "rx-plus-card" });
    let gone = false;
    const draw = () => {
      const p = parseRobuxAmount(el.textContent), q = p && !p.approx ? plusQuote({ price: p.value, resale: !!card?.querySelector('.restriction-icon[class*="limited"]') || looksResale(card?.textContent ?? ""), tier }) : null;
      if (!q) return line.remove();
      const text = `${tier.assumed ? "About " : ""}${robux(q.plus)} with Plus`;
      if (line.textContent !== text) { line.textContent = text; line.title = `${tier.label}: saves ${robux(q.save)}`; }
      if (!line.isConnected) { (el.closest(".item-card-price") ?? el).after(line); void enter(line, { from: "fade" }); }
    };
    const seen = new MutationObserver(draw); // Roblox puts another item into the same card
    ctx.near(el, () => { // the catalog holds many more cards than the screen shows
      if (gone) return;
      seen.observe(el, { childList: true, characterData: true, subtree: true });
      draw();
    });
    return () => { gone = true; seen.disconnect(); line.remove(); };
  });
};
