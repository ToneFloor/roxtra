// Adapted from RoValra (GPL-3.0) src/content/features/sitewide/PreviousPrice.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Under "not for sale" on an item page: what it cost, and until when. Uses the details the ROXTRA card asks for anyway.
import { h, type Feature, type Start } from "../../core";
import { date } from "../../core/format";
import { pageCss } from "../../ui";
import { collapse } from "../../ui/flow.shared";
import { asker } from "./ask";
import { bundlesOf, detailsOf } from "./data";
import { itemOf } from "./page.shared";
import { fullDate, lastOnSale, offSale, robux, wasPrice } from "./parse.shared";

const PRICE = ".price-container-text";
export const feature: Feature = { on: "items.previousPrice", pages: ["item", "bundle"], when: { near: PRICE } };
export const start: Start = async (ctx) => {
  const item = itemOf(ctx), ask = asker(ctx);
  if (!item) return;
  let d = await detailsOf(ask, item), of = "";
  if (!offSale(d)) return;
  if (item.type === "Asset" && wasPrice(d) === null) { // a part of a bundle has no price of its own
    const [bundle] = await bundlesOf(ask, item.id);
    if (!bundle) return;
    d = await detailsOf(ask, { type: "Bundle", id: bundle.id }); of = bundle.name;
  }
  const price = wasPrice(d), at = lastOnSale(d);
  if (price === null) return;
  pageCss(`.rx-was-line{margin-top:4px;font:400 14px/20px var(--rx-font);color:var(--rx-text-muted)}.rx-was-line[hidden]{display:none}.rx-was-line b{font-weight:600;color:var(--rx-text-strong)}`);
  const line = h("div", { class: "rx-was-line", hidden: true, title: at && fullDate(new Date(at).toISOString()) }, at ? `Last on sale ${date(at)} for ` : "Previous price: ", h("b", null, robux(price)), of && `, in the bundle ${of}`);
  ctx.place(line, { at: PRICE, where: "last" });
  void collapse(line, true);
};
