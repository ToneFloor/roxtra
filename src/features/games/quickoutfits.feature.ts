// "Quick outfits" under Play. Only the button: the window, the question and the wearing are in outfits.ts, loaded on the press.
import { h, type Feature, type Start } from "../../core";
import { viewer } from "../../core/net";
import { button, mount } from "../../ui";
import { iHanger } from "../../ui/icons";

export const feature: Feature = { on: "games.quickOutfits", pages: ["game"], when: "idle", slot: { at: "#game-details-play-button-container", where: "after", height: 44 } }; // the button and 12 px above it

export const start: Start = (ctx) => {
  const uid = viewer();
  if (uid === null || !ctx.slot) return;
  const open = button({ label: "Quick outfits", icon: iHanger, size: "s", wide: true, onPress: async () => {
    open.set({ busy: true });
    try { (await import("./outfits")).pickOutfit(ctx, uid); } finally { open.set({ busy: false }); }
  } });
  const host = h("div");
  mount(host, { signal: ctx.signal, css: ":host{display:block;padding-top:12px}" }).box.append(open.el);
  ctx.slot.append(host);
};
