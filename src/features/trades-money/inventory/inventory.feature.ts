// The button on inventory and favorites pages. Nothing is asked before it is pressed, unless the panel takes the page's place.
import type { Feature, Start } from "../../../core";
import { parsePath } from "./path";

export const feature: Feature = { on: "inventory.panel", pages: ["inventory"], when: "dom" };
export const start: Start = async (ctx) => {
  const where = parsePath(location.pathname);
  if (!where) return;
  const fav = where.mode === "favorites", inline = ctx.get("inventory.redesign"), title = () => document.querySelector("#content h1")?.textContent?.trim().replace(/\s+/g, " ").slice(0, 120) || (fav ? "Favorites" : "Inventory");
  // in the page's place only under a title: without one there is nothing to put it under, so it opens as a window
  await (await import("../page/titleButton")).titleButton(ctx, "rx-inv-open", inline ? "ROXTRA view" : fav ? "Browse favorites" : "Browse inventory", async (titled) => (await import("./panel")).openInventory(ctx, { ...where, title: title() }, inline && titled), inline);
};
