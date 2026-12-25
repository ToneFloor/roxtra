// Roblox's own item card, drawn by us: picture, name, price line and Limited label. For Currently Wearing and the Inventory below it.
import { h, type Ctx } from "../../core";
import { number } from "../../core/format";
import { thumb } from "../../core/lookups";
import { read } from "../../core/net";
import { pageCss } from "./page.shared";
import { offersUrl, parseOffers, priceOf, type Offer } from "./price";
import { picture } from "./row.shared";

const IN = ":is(#rx-wear,#rx-pinv)";
const CSS = `
${IN} .rx-cats{margin-bottom:12px}
${IN} .item-card{width:auto;height:auto;margin:0;padding:0;float:none}
${IN} :is(.item-card-container,.item-card-thumb-container){width:100%;max-width:none;height:auto;max-height:none;margin:0;padding:0}
${IN} .thumbnail-2d-container{position:relative;display:block;width:100%;height:auto;aspect-ratio:1}
${IN} .thumbnail-2d-container img{display:block;width:100%;height:100%}
${IN} .item-card-price{min-height:20px;padding:0}
${IN} .icon-robux-16x16{margin-left:0}
${IN} .rx-wr-limited{position:absolute;bottom:0;left:0;display:flex;padding:0 9px 0 4px;border-bottom-left-radius:8px;clip-path:polygon(0 0,calc(100% - 8px) 0,100% 100%,0 100%);background:#008542;color:#fff;font:700 10px/14px var(--rx-font);pointer-events:none}
${IN} .rx-wr-limited b{margin:0 -9px 0 1px;padding:0 10px;clip-path:polygon(0 0,100% 0,100% 100%,8px 100%);background:#ffe600;color:#171717}`;

export type Cards = Map<number, HTMLElement>;
export const itemCard = (ctx: Ctx, i: { id: number; name: string }, title: string, href = `https://www.roblox.com/catalog/${i.id}`): HTMLElement => {
  pageCss(CSS);
  return h("div", { class: "item-card profile-item-card" }, h("div", { class: "item-card-container" },
    h("a", { class: "item-card-link", href },
      h("div", { class: "item-card-thumb-container" }, h("div", { class: "item-card-thumb-container-inner" }, h("span", { class: "thumbnail-2d-container" }, picture(thumb(ctx, "assets", i.id))))),
      h("div", { class: "item-card-caption" },
        h("div", { class: "item-card-name-link" }, h("div", { class: "item-card-name", title }, i.name)),
        h("div", { class: "text-overflow item-card-price font-header-2 text-subheader margin-top-none" })))));
};

export const askOffers = (ctx: Ctx, ids: readonly number[]): Promise<Map<number, Offer>> => read(ctx, offersUrl, { body: { items: ids.map((id) => ({ itemType: "Asset", id })) }, parse: parseOffers });

const line = (o: Offer | undefined): (Node | string)[] => {
  const { kind, price } = priceOf(o);
  if (kind === "unknown") return ["Price unknown"];
  if (kind === "free") return [h("span", { class: "text-robux-tile" }, "Free")];
  if (price === null) return [kind === "limited" ? "Price unavailable" : "Off sale"];
  return [h("span", { class: "icon-robux-16x16" }), h("span", { class: "text-robux-tile" }, number(price))];
};
/** `offers` null: prices are switched off. */
export function showPrices(cards: Cards, offers: ReadonlyMap<number, Offer> | null): void {
  for (const [id, el] of cards) {
    const o = offers?.get(id);
    el.querySelector(".item-card-price")!.replaceChildren(...(offers ? line(o) : []));
    el.querySelector(".rx-wr-limited")?.remove();
    if (o?.limited) el.querySelector(".thumbnail-2d-container")!.append(h("span", { class: "rx-wr-limited", role: "img", "aria-label": o.unique ? "Limited Unique" : "Limited" }, "LIMITED", o.unique && h("b", null, "U")));
  }
}
