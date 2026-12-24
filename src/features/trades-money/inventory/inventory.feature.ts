// The button on inventory and favorites pages. Nothing is asked before it is pressed, unless the panel takes the page's place.
import type { Feature, Start } from "../../../core";
import { parsePath } from "./path";

export const feature: Feature = { on: "inventory.panel", pages: ["inventory"], when: "dom" };
export const start: Start = async (ctx) => {
  const path = location.pathname, where = parsePath(path) ?? parsePath(path, (await import("../../../core/net")).viewer()); // that file only where the address has no number
  if (!where) return;
  const inline = ctx.get("inventory.redesign"), title = where.mode === "favorites" ? "Browse favorites" : "Browse inventory";
  // in the page's place only under a title: without one there is nothing to put it under, so it opens as a window
  await (await import("../page/titleButton")).titleButton(ctx, "rx-inv-open", inline ? "ROXTRA view" : title, async (titled) => (await import("./panel")).openInventory(ctx, { ...where, title }, inline && titled), inline);
};
