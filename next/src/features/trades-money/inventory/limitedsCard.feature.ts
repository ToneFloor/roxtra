// "Limiteds" at the end of a profile. Nothing is asked before it is almost on screen, and a private or empty list shows nothing at all.
import { h, type Feature, type Start } from "../../../core";

export const feature: Feature = { on: "profile.limiteds", pages: ["profile"], when: "idle" };
export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid || !await ctx.find(".profile-content", 25_000)) return;
  const host = h("section", { id: "rx-limiteds", "aria-label": "Limiteds" }), take = ctx.place(host, { at: ".profile-content", where: "last" });
  host.style.minHeight = "1px";
  ctx.near(host, () => void import("./profileCard").then((m) => m.limitedsCard(ctx, host, uid)).catch(() => take()));
};
