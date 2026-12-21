// The button on inventory and favourites pages. Nothing is asked before it is pressed, unless the panel takes the page's place.
import type { Feature, Start } from "../../../core";
import { titleButton } from "../page/titleButton";
import { parsePath } from "./path";

export const feature: Feature = { on: "inventory.panel", pages: ["inventory"], when: { near: "#content h1" } };
export const start: Start = (ctx) => {
  const where = parsePath(location.pathname);
  if (!where) return;
  const fav = where.mode === "favorites", inline = ctx.get("inventory.redesign"), title = ctx.hit?.textContent?.trim().replace(/\s+/g, " ").slice(0, 120) || (fav ? "Favorites" : "Inventory");
  titleButton(ctx, "rx-inv-open", inline ? "ROXTRA view" : fav ? "Browse favourites" : "Browse inventory", async () => (await import("./panel")).openInventory(ctx, { ...where, title }, inline), inline);
};
