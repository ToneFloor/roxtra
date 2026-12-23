// One quiet line under Roblox's "not for sale": what the item cost, and until when.
import { h, type Feature, type Start } from "../../core";
import { date, dateTime } from "../../core/format";
import { pageCss } from "../../ui";
import { collapse } from "../../ui/flow.shared";
import { asker } from "./ask";
import { bundlesOf, detailsOf } from "./data";
import { itemOf } from "./page.shared";
import { lastOnSale, offSale, robux, wasPrice } from "./parse.shared";

const AT = ".price-container-text";
export const feature: Feature = { on: "items.previousPrice", pages: ["item", "bundle"], when: { near: AT } };
export const start: Start = async (ctx) => {
  const item = itemOf(ctx), ask = asker(ctx);
  if (!item) return;
  let d = await detailsOf(ask, item), bundle = "";
  if (!offSale(d)) return;
  if (wasPrice(d) === null && item.type === "Asset") { // a part of a bundle has no price of its own
    const [b] = await bundlesOf(ask, item.id);
    if (!b) return;
    d = await detailsOf(ask, { type: "Bundle", id: b.id }); bundle = b.name;
  }
  const price = wasPrice(d), until = lastOnSale(d);
  if (price === null) return;
  pageCss(`.rx-was-line{margin-top:4px;font:400 14px/20px var(--rx-font);color:var(--rx-text-muted)}.rx-was-line b{font-weight:600;color:var(--rx-text)}.rx-was-line[hidden]{display:none}`);
  const line = h("div", { class: "rx-was-line", hidden: true, title: until ? dateTime(until) : null }, "Was ", h("b", null, robux(price)), until && ` until ${date(until)}`, bundle && `, in the bundle ${bundle}`);
  ctx.place(line, { at: AT, where: "last" });
  void collapse(line, true);
};
