// The end of a profile: "Limiteds" and "Game completion". Not even this file loads before the end is almost on screen. One feature for the
// two, because the list of what a profile may load is itself counted.
import { h, type Feature, type Start } from "../../../core";

export const feature: Feature = { on: { any: ["profile.limiteds", "completion.enabled"] }, pages: ["profile"], slot: { at: ".profile-content", where: "last", height: 1 }, when: { near: "[data-rx-slot$=end]" } };
export const start: Start = async (ctx) => {
  const uid = ctx.page.id, slot = ctx.slot;
  if (!uid || !slot) return;
  slot.id = "rx-limiteds";
  // while Roblox is still drawing, the page is short and its end is "on screen": look again once it had time, or when the user scrolls
  await new Promise<void>((ok) => { ctx.after(scrollY > 0 ? 0 : 2_000, ok); ctx.on(window, "scroll", () => ok(), { once: true, passive: true }); });
  await new Promise<void>((ok) => ctx.near(slot, ok));
  const limiteds = h("section", { "aria-label": "Limiteds" }), completion = h("section", { id: "rx-gc", "aria-label": "Game completion" }), all: Promise<unknown>[] = [];
  /** A section is there only while it has something to say. */
  const part = (id: "profile.limiteds" | "completion.enabled", el: HTMLElement, draw: () => Promise<void>) => {
    if (!ctx.get(id)) return;
    slot.append(el);
    all.push(draw().catch(() => el.remove()));
    ctx.watch([id], () => { if (!ctx.get(id)) el.remove(); });
  };
  part("completion.enabled", completion, async () => (await import("../completion/view")).completionCard(ctx, completion, uid));
  part("profile.limiteds", limiteds, async () => (await import("../inventory/profileCard")).limitedsCard(ctx, limiteds, uid));
  if (all.length === 2) slot.prepend(limiteds); // Limiteds first, whatever loads first
  await Promise.all(all); // left empty: the place goes away
};
