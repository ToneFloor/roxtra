// Adapted from RoValra (GPL-3.0) src/content/features/sitewide/PreviousPrice.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// "was R$ 75" next to "Off Sale" on Marketplace and recommendation cards, from the same answer as the Owned ticks and the stock. It stands on the
// price's own line, so no card grows. The line on the item's page is items/previous.feature.ts.
import { h, type Feature, type Start } from "../../../core";
import { enter, pageCss } from "../../../ui";
import { robux } from "../buy/words";
import { onCards, signedIn } from "./cards.shared";

const PRICE = ".item-card-price", CARDS = ".catalog-item-container, .item-card:not(.catalog-item-container .item-card)";
export const feature: Feature = { on: "items.previousPrice", pages: ["catalog", "item", "bundle"], when: { near: CARDS } };

function mark(card: HTMLElement, was: number | null | undefined): void {
  const line = card.querySelector(PRICE), old = card.querySelector(".rx-was"), text = was && line && !line.querySelector("[class*=icon-robux]") ? `was ${robux(was)}` : "";
  if (old && old.textContent === text) return;
  old?.remove();
  if (!text) return;
  const el = h("span", { class: "rx-was", title: `It cost ${robux(was!)} before it went off sale` }, text);
  line!.append(el);
  void enter(el, { from: "fade" });
}
export const start: Start = async (ctx) => {
  if (ctx.page.name === "catalog") await signedIn(); // so one answer also serves the Owned ticks. Item pages have none: there nobody asks what you own
  if (ctx.signal.aborted) return;
  pageCss(`.rx-was{margin-left:6px;font:500 12px/16px var(--rx-font);color:var(--rx-text-muted)}${PRICE}:has(>.rx-was){overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`);
  onCards(ctx, () => "was", (list) => { for (const { card, facts } of list) mark(card, facts.was); }, (card) => mark(card, null), { cards: CARDS, part: PRICE });
};
