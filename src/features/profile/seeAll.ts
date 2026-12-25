// "See all" at the right of the Inventory heading: the window with everything. Loaded when the heading is almost on screen: a profile's start has no room for it.
import type { Ctx } from "../../core";
import { button, enter, mount, oops } from "../../ui";

export function seeAll(ctx: Ctx, uid: number, at: HTMLElement): void {
  const box = mount(at, { signal: ctx.signal }).box;
  at.style.cssText = "margin:0 -10px 0 auto";
  box.append(button({ label: "See all", kind: "quiet", size: "s", onPress: () => import("./explore/links").then((m) => m.inventory(ctx, uid)).catch(oops) }).el);
  void enter(at, { from: "fade" });
}
