// Appearance, retro, cleanup and custom CSS. Loaded only while one of them is on.
import type { Feature, Start } from "../../core";
import { LOOK_IDS, lookCss } from "./appearance";
import { sheet } from "./sheet";

export const feature: Feature = {
  on: { any: ["theme.amoled", "theme.accentOn", "theme.roundness", "theme.font", { id: "layout.width", not: 100 }, "perf.reduceMotion", "ui.smoothMotion", "perf.lighter", "retro.header", "retro.flat", "retro.compact",
    "ui.hideUpsells", "ui.hideChat", "ui.hideSidebarPromo", "bar.hidePlus", "hide.playInBrowser", "hide.ignoreAll", "hide.friendCount", "hide.messageCount", "hide.appButton", "hide.addFriends", "adv.customCss"] },
  pages: "*", when: "now",
};

export const start: Start = (ctx) => {
  const put = sheet(ctx, "roxtra-global"), own = sheet(ctx, "roxtra-custom"), root = document.documentElement;
  const draw = () => { put(lookCss(ctx.get)); own(ctx.get("adv.customCss").trim()); root.toggleAttribute("data-rx-still", ctx.get("perf.reduceMotion")); }; // the kit's own switch for "no motion"
  draw();
  ctx.watch(LOOK_IDS, draw);
  ctx.undo(() => root.removeAttribute("data-rx-still"));
};
