// The Roblox discounts you have for buying inside games, on top of the Store box. Read only; Roblox takes them off in the game.
// Derived from RoValra (GPL-3.0) src/content/features/games/tab/shopOffers.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../core";
import { dateTime } from "../../core/format";
import { read, viewer } from "../../core/net";
import { collapse } from "../../ui/flow.shared";
import { parseOffers } from "./logic/shop";
import { storeBox } from "./storebox.shared";

export const feature: Feature = { on: { all: ["store.passes", "store.offers"] }, pages: ["game"], when: { near: "#store, #rx-store-tools" } };

export const start: Start = async (ctx) => {
  const b = viewer() === null ? null : await storeBox(ctx);
  if (!b) return;
  const offers = await read(ctx, "https://apis.roblox.com/checkout/v1/offers?featureKeys=ROBLOX_SHOP", { private: true, maxAge: 300_000, retry: false, parse: (r) => parseOffers(r, Date.now()) });
  if (!offers.length) return;
  const el = h("section", { "aria-label": "In-game discounts from Roblox", hidden: true }, h("h3", null, "In-game discounts from Roblox"), h("ul", { class: "offers" }, offers.map((o) =>
    h("li", null, h("b", null, o.title), o.text ? h("span", null, o.text) : null, h("small", { class: "muted" }, `${o.ends ? `Until ${dateTime(o.ends)}. ` : ""}Used inside the game`)))));
  b.main.prepend(el);
  b.fit();
  void collapse(el, true);
  ctx.undo(() => { el.remove(); b.fit(); });
};
