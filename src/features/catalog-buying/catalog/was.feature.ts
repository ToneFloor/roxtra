// A quiet "was R$ 75" behind Roblox's "Off Sale" on cards. The item's own page has items/previous.feature.ts.
import { h, type Feature, type Start } from "../../../core";
import { enter, pageCss } from "../../../ui";
import { robux } from "../buy/words";
import { onCards, signedIn } from "./cards.shared";

const PRICE = ".item-card-price", WAS = `${PRICE}:has(>.rx-was)`, CARDS = ".catalog-item-container,.item-card:not(.catalog-item-container .item-card)";
export const feature: Feature = { on: "items.previousPrice", pages: ["catalog", "item", "bundle"], when: { near: CARDS } };
export const start: Start = async (ctx) => {
  if (ctx.page.name === "catalog") await signedIn(); // so one answer also serves the Owned ticks
  if (ctx.signal.aborted) return;
  // Always the whole number: on a second line where the card is too narrow. 20 and 22 px are Roblox's own heights, so a card whose price fits keeps its size
  pageCss(`${WAS}{display:flex;flex-wrap:wrap;align-items:baseline;column-gap:6px;height:auto!important;min-height:20px;white-space:normal}.item-cards-stackable ${WAS}{min-height:22px}.rx-was{font:400 12px/16px var(--rx-font);color:var(--rx-text-muted)}`);
  onCards(ctx, () => "was", (list) => {
    for (const { card, facts: { was } } of list) {
      const line = card.querySelector(PRICE), old = card.querySelector(".rx-was"), text = was && line && !line.querySelector('[class*="icon-robux"]') ? `was ${robux(was)}` : null;
      if (old && old.textContent === text) continue;
      old?.remove();
      if (!text || !was) continue;
      const mark = h("span", { class: "rx-was", title: `It cost ${robux(was)} before it went off sale` }, text);
      line?.append(mark);
      void enter(mark, { from: "fade" });
    }
  }, (card) => card.querySelector(".rx-was")?.remove(), { cards: CARDS, part: PRICE });
};
