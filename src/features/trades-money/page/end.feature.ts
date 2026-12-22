// The end of a profile: "Limiteds". Not even this file loads before the end is almost on screen.
import { h, type Feature, type Start } from "../../../core";

export const feature: Feature = { on: "profile.limiteds", pages: ["profile"], slot: { at: ".profile-content", where: "last", height: 1 }, when: { near: "[data-rx-slot$=end]" } };
export const start: Start = async (ctx) => {
  const uid = ctx.page.id, slot = ctx.slot;
  if (!uid || !slot) return;
  slot.id = "rx-limiteds";
  // while Roblox is still drawing, the page is short and its end is "on screen": look again once it had time, or when the user scrolls
  await new Promise<void>((ok) => { ctx.after(scrollY > 0 ? 0 : 2_000, ok); ctx.on(window, "scroll", () => ok(), { once: true, passive: true }); });
  await new Promise<void>((ok) => ctx.near(slot, ok));
  const limiteds = h("section", { "aria-label": "Limiteds" });
  slot.append(limiteds);
  let drawn = false; // left empty, the place goes away; after a failure the core starts this again
  try { drawn = await (await import("../inventory/profileCard")).limitedsCard(ctx, limiteds, uid); } finally { if (!drawn) limiteds.remove(); }
};
