// "Copy outfit": a button by Currently Wearing and a line in the profile's "..." menu. The window itself is copy/panel.ts.
import { h, type Feature, type Start } from "../../core";
import { button, mount } from "../../ui";
import { enter, oops, real } from "./page.shared";

export const feature: Feature = { on: "profile.copyOutfit", pages: ["profile"], when: { near: "#user-profile-header-contextual-menu-button,.profile-currently-wearing" } };

export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid) return;
  const open = () => import("./copy/panel").then((m) => m.openCopy(ctx, { uid })), press = (e: Event) => { if (real(e)) void open().catch(oops); };
  // Roblox's menu exists only while it is open, and comes late on a slow computer. Another press ends the wait: the next menu may be another one
  let presses = 0;
  ctx.on(document, "pointerdown", () => { presses++; }, { capture: true });
  ctx.on(document, "click", (e) => {
    if (!(e.target as Element | null)?.closest?.("#user-profile-header-contextual-menu-button")) return;
    const mine = presses;
    void ctx.find('[role="menu"] [role="menuitem"]', 15_000).then((first) => {
      if (mine !== presses || !first?.parentElement || first.parentElement.querySelector("[data-rx=co-item]")) return;
      const item = h("button", { type: "button", role: "menuitem", class: first.className, "data-rx": "co-item", tabindex: "-1", style: { width: "100%" } }, "Copy outfit");
      item.addEventListener("click", (c) => { press(c); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); }); // Roblox closes its menu
      requestAnimationFrame(() => first.parentElement?.append(item)); // after "View outfits", whichever of the two was ready first
    });
  }, { capture: true });

  const b = h("span", { "data-rx": "copy-outfit", style: "display:inline-block;vertical-align:middle" });
  mount(b, { signal: ctx.signal }).box.append(button({ label: "Copy outfit", kind: "quiet", size: "s", onPress: open }).el);
  const ROBLOX = ".profile-currently-wearing h2";
  let out: (() => Promise<void>) | undefined, turn = 0;
  /** In our own Currently Wearing, or behind Roblox's heading and "View outfits" there. */
  const seat = async () => {
    const my = ++turn, own = ctx.get("profile.wearing"), spot = own ? "#rx-wear .rx-wr-acts" : ROBLOX;
    if (!await ctx.find(spot, 3_600_000) || my !== turn) return; // it comes when somebody scrolls there
    await out?.();
    if (my !== turn) return;
    out = ctx.place(b, own ? { at: spot, where: "last" } : { at: () => document.querySelector(`${ROBLOX}+[data-rx=view-outfits]`) ?? document.querySelector(ROBLOX), where: "after" });
    void enter(b, { from: "fade" });
  };
  ctx.watch(["profile.wearing"], () => void seat());
  await seat();
};
