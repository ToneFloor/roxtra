// "Quick outfits" under Play. The window behind it, and every request, load on the press.
// Derived from RoValra (GPL-3.0) src/content/features/games/actions/quickOutfits.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../core";
import { viewer } from "../../core/net";
import { button, mount } from "../../ui";
import { iHanger } from "../../ui/icons";

export const feature: Feature = { on: "games.quickOutfits", pages: ["game"], when: "idle", slot: { at: "#game-details-play-button-container", where: "after", height: 48 } };
export const start: Start = (ctx) => {
  const uid = viewer(), host = h("div");
  if (uid === null || !ctx.slot) return;
  const go = button({ label: "Quick outfits", icon: iHanger, wide: true, onPress: () => {
    go.set({ busy: true });
    return import("./outfits").then((m) => m.pickOutfit(ctx, uid)).finally(() => go.set({ busy: false }));
  } });
  mount(host, { signal: ctx.signal, css: ":host{display:block;padding-top:8px}" }).box.append(go.el);
  ctx.slot.append(host);
};
