// What Plus would cost, as one short line under the price on catalog and avatar shop cards, for someone without Plus: a member's cards show that price
// already. No request per card: a reseller's price is known by the card's own Limited mark.
import { h, type Feature, type Start } from "../../../core";
import { robux } from "../../../core/format";
import { enter } from "../../../ui";
import { parseRobuxAmount } from "../money/fiat";
import { looksResale, plusQuote } from "../money/plus";
import { tierFor } from "./tier";

const CARD = ".item-card-container,ul.item-cards-stackable>li.list-item", PRICE = ".item-card-container .text-robux-tile,ul.item-cards-stackable>li.list-item .text-robux-tile";
export const feature: Feature = { on: "plus.tier", pages: ["catalog", "avatar"], when: { near: PRICE } };
export const start: Start = async (ctx) => {
  const ask = async () => ctx.get("plus.showFor") === "always" ? tierFor(ctx, true) : null; // else nobody gets a line
  let tier = await ask(), turn = 0, going = false;
  const lines = new Set<() => void>();
  const go = () => {
    if (!tier || tier.member || going || ctx.signal.aborted) return;
    going = true;
    ctx.style(`.rx-plus-card{font:600 12px/16px var(--rx-font);color:var(--rx-pos);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`);
    ctx.each<HTMLElement>(PRICE, (el) => {
      const card = el.closest(CARD), line = h("div", { class: "rx-plus-card" });
      const draw = () => {
        const p = tier && parseRobuxAmount(el.textContent), q = tier && p && !p.approx ? plusQuote({ price: p.value, resale: !!card?.querySelector('.restriction-icon[class*="limited"]') || looksResale(card?.textContent ?? ""), tier }) : null;
        if (!q || !tier) return line.remove();
        const text = `${tier.assumed ? "~" : ""}${robux(q.plus)} with Plus`;
        if (line.textContent !== text) { line.textContent = text; line.title = `Saves ${robux(q.save)}: ${tier.label}`; }
        if (!line.isConnected) { (el.closest(".item-card-price") ?? el).after(line); void enter(line, { from: "fade" }); }
      };
      const seen = new MutationObserver(draw); // Roblox puts another item into the same card
      const off = ctx.near(el, () => { // the catalog holds many more cards than the screen shows
        seen.observe(el, { childList: true, characterData: true, subtree: true });
        lines.add(draw); draw();
      });
      return () => { off(); lines.delete(draw); seen.disconnect(); line.remove(); };
    });
  };
  go();
  ctx.watch(["plus.tier", "plus.showFor"], () => {
    const mine = ++turn;
    void ctx.again(async () => {
      let lost: unknown;
      const t = await ask().catch((e: unknown) => { lost = e; return null; });
      if (mine !== turn || ctx.signal.aborted) return;
      tier = t; go(); for (const draw of lines) draw(); // not known: no price, not the old one
      if (lost) throw lost;
    });
  });
};
