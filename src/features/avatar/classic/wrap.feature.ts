// "Show all avatar editor tabs": Roblox's tab row (nine tabs behind a sideways scroller) becomes one evenly spaced row that wraps only when it must.
// The full editor hides that row, so then tabRow.ts loads only when Roblox's editor shows again. Without it: at once, before Roblox draws the tabs.
import type { Feature, Start } from "../../../core";

export const feature: Feature = { on: "avatar.wrap", pages: ["avatar"], when: "now" };

export const start: Start = async (ctx) => {
  if (ctx.get("avatar.studio")) await new Promise<void>((shown) => ctx.each(".avatar-tabs-scroller,#horizontal-tabs", (el) => ctx.near(el, shown)));
  const m = await import("./tabRow");
  if (!ctx.signal.aborted) m.row(ctx);
};
