// Beside Roblox's "not for sale", on its line: what the item cost, and until when.
import { h, type Feature, type Start } from "../../core";
import { date, dateTime, robux } from "../../core/format";
import { enter, pageCss } from "../../ui";
import { asker } from "./ask";
import { bundlesOf, detailsOf } from "./data";
import { itemOf } from "./page.shared";
import { lastOnSale, offSale, wasPrice } from "./parse.shared";

const AT = ".price-container-text", PRICE = ".item-price-value";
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
  // It comes late, so it only takes what is free on that line, in Roblox's own font: the row never wraps or grows. The gap is an indent, because a margin would take room.
  // Only a line of plain text becomes a flex box. A resold Limited has a row with label, price and Buy there: beside its price, as the Plus price does, and Roblox's boxes keep their layout
  const text = `:is(${AT},${AT}>*):not(:has(>:not(.rx-was-line)))`;
  pageCss(`${text}:has(>.rx-was-line){display:flex;align-items:baseline}.rx-was-line{display:inline-block;margin-left:8px;font-size:14px;line-height:1;white-space:nowrap;color:var(--rx-text-muted)}${text}>.rx-was-line{flex:1 1 0;min-width:0;margin:0;font:inherit;overflow:hidden;text-overflow:ellipsis;text-indent:8px}.rx-was-line b{font-weight:600;color:var(--rx-text)}`);
  const of = bundle && `, in the bundle ${bundle}`;
  const line = h("div", { class: "rx-was-line", title: `Was ${robux(price)}${until ? ` until ${dateTime(until)}` : ""}${of}` }, "Was ", h("b", null, robux(price)), until && ` until ${date(until)}`, of);
  ctx.place(line, { at: () => { const box = document.querySelector(AT), last = box?.querySelector(PRICE) ?? box?.lastElementChild; return last && last !== line ? last : box; }, where: "last" });
  void enter(line, { from: "fade" });
};
