// The discounts Roblox gives this account for buying inside games, on top of the Store box. Read only.
import { h, type Feature, type Start } from "../../core";
import { dateTime } from "../../core/format";
import { read, viewer } from "../../core/net";
import { collapse } from "../../ui/flow.shared";
import { MINUTE } from "./game.shared";
import { parseOffers } from "./logic/shop";
import { storeBox } from "./storebox.shared";

export const feature: Feature = { on: { all: ["store.passes", "store.offers"] }, pages: ["game"], when: { near: "#store, #rx-store-tools" } };

export const start: Start = async (ctx) => {
  if (viewer() === null) return;
  const [box, offers] = await Promise.all([storeBox(ctx), read(ctx, "https://apis.roblox.com/checkout/v1/offers?featureKeys=ROBLOX_SHOP", { private: true, maxAge: 5 * MINUTE, retry: false, parse: (r) => parseOffers(r, Date.now()) })]);
  if (!box || !offers.length || ctx.signal.aborted) return;
  const title = "In-game discounts from Roblox";
  const part = h("section", { "aria-label": title, hidden: true }, h("h3", null, title), h("ul", { class: "offers" }, offers.map((o) =>
    h("li", null, h("b", null, o.title), o.text ? h("span", null, o.text) : null, h("small", { class: "muted" }, o.ends === null ? "Used inside the game" : `Until ${dateTime(o.ends)}. Used inside the game`)))));
  box.main.prepend(part); box.fit();
  void collapse(part, true);
  ctx.undo(() => { part.remove(); box.fit(); });
};
