// Links from hover previews end in #rx-outfits or #rx-outfit-5. With the Inventory section they open its Outfits tab; without it, a window.
import { h, type Feature, type Start } from "../../core";
import { outfitIn } from "./inventoryBox.shared";
import { openCopy } from "./public";

export const feature: Feature = { on: { id: "profile.inventory", not: true }, pages: ["profile"], when: "now" };

export const start: Start = async (ctx) => {
  const link = outfitIn(location.hash), uid = ctx.page.id; // Roblox rewrites the address soon after
  if (!link || !uid) return;
  const [{ openDialog }, { outfitsPanel }] = await Promise.all([import("../../ui/window.shared"), import("../avatar/public")]);
  if (!await ctx.find("body") || ctx.signal.aborted) return;
  const box = h("div", { style: { minHeight: "360px" } }), win = openDialog({ title: "View outfits", size: "l", body: box });
  ctx.undo(win.close);
  const panel = await outfitsPanel(ctx, box, { life: win.root.signal, userId: uid, prices: () => ctx.get("profile.prices"),
    ...(ctx.get("profile.copyOutfit") ? { onCopy: (outfit: number) => void openCopy(ctx, { uid, outfit }).catch((e: unknown) => void import("../../ui").then((m) => m.oops(e), () => {})) } : {}) });
  if (link.outfit) panel.open(link.outfit);
};
