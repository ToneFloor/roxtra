// "Market insights" on a Limited: its title, and the place for the row of the trades area (value, demand, trend, sold per day, and "More").
import { h, type Feature, type Start } from "../../core";
import { enter, mount } from "../../ui";
import { valueCard } from "../trades-money/public";
import { asker } from "./ask";
import { copyButton } from "./bits";
import { detailsAnyway, resaleOf } from "./data";
import { itemOf, marketShows } from "./page.shared";
import { isLimitedItem, listedPrice, resalePrice } from "./parse.shared";
import { itemRow } from "./card.shared";

// the row's height is kept until its code is there
const LOOK = `header{display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-height:32px;margin-bottom:12px}header>.k-btn{margin-left:auto}slot{display:block;min-height:118px}`;

// Roblox draws this container for resellable items only: on every other item nothing is loaded or asked
export const feature: Feature = { on: "item.insights", pages: ["item"], when: { near: "#asset-resale-data-container" } };
export const start: Start = async (ctx) => {
  const item = itemOf(ctx), ask = asker(ctx);
  if (!item) return;
  const d = await detailsAnyway(ask, item);
  if (!isLimitedItem(d)) return;
  const r = await resaleOf(ask, item.id, d);
  if (!r.prices.length || ctx.signal.aborted) return;
  const host = itemRow(ctx, "market"), root = mount(host, { signal: ctx.signal, css: LOOK });
  // the row's box stays in the page itself: the trades area finds and fills it there
  host.append(valueCard({ assetId: item.id, prices: r.prices, volumes: r.volumes, rap: r.rap ?? 0, details: Promise.resolve(d) }));
  const box = h("div", null,
    h("header", null, h("h2", null, "Market insights"), copyButton(`Copy ID ${item.id}`, () => String(item.id), { title: "Copy this item's number", failed: `Couldn't copy · ID ${item.id}` }).el),
    h("slot"), r.old ? h("p", { class: "small muted" }, "Roblox stopped updating the sales of this item on January 31, 2025.") : null);
  root.box.append(box);
  void enter(box, { from: "up" });
  marketShows.tell(ctx, { low: resalePrice(d) ?? listedPrice(d), rap: r.rap });
};
