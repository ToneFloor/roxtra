// "12 left" or "Sold out" on limited Marketplace items. Works logged out too.
import type { Feature, Start } from "../../../core";
import { number } from "../../../core/format";
import { leftText } from "./facts";
import { onCards, signedIn } from "./cards.shared";
import { pill, styles } from "./marks.shared";

export const feature: Feature = { on: "catalog.leftCount", pages: ["catalog"], when: { near: ".catalog-item-container" } };

export const start: Start = async (ctx) => {
  await signedIn(); // so one answer also serves the Owned ticks
  if (ctx.signal.aborted) return;
  styles();
  onCards(ctx, () => "left", (list) => {
    for (const { card, facts: { left } } of list) pill(card, "rx-left", left ? leftText(left) : null, left ? { out: left.left === 0, title: `${number(left.left)} of ${number(left.total)} copies left` } : {});
  }, (card) => pill(card, "rx-left", null));
};
