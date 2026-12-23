// Appearance, retro, cleanup and custom CSS. Loaded only while one of them is on.
import type { Feature, Start } from "../../core";
import { fontCss, LOOK_IDS, lookCss } from "./appearance";
import { sheet } from "./sheet";

export const feature: Feature = {
  on: { any: ["theme.amoled", "theme.accentOn", "theme.roundness", "theme.font", "theme.logo", "theme.background", "theme.scrollbar", { id: "layout.width", not: 100 }, "perf.reduceMotion", "ui.smoothMotion", "perf.lighter", "retro.header", "retro.flat", "retro.compact", "retro.page2016",
    "ui.hideUpsells", "ui.hideChat", "ui.hideSidebarPromo", "bar.hidePlus", "hide.plusAds", "hide.playInBrowser", "hide.ignoreAll", "hide.friendCount", "hide.messageCount", "hide.appButton", "hide.addFriends", "adv.customCss"] },
  pages: "*", when: "now",
};

/** Also with a language in front: /pt-br/plus. ctx.page would stay the page this feature started on. */
const PLUS_PAGE = /^(\/[a-z]{2}(-[a-z]{2,4})?)?\/plus(\/|$)/i;
export const start: Start = (ctx) => {
  const font = sheet(ctx, "roxtra-font"), put = sheet(ctx, "roxtra-global"), own = sheet(ctx, "roxtra-custom"), root = document.documentElement;
  const draw = () => { font(fontCss(ctx.get)); put(lookCss(ctx.get, PLUS_PAGE.test(location.pathname))); own(ctx.get("adv.customCss").trim()); root.toggleAttribute("data-rx-still", ctx.get("perf.reduceMotion")); }; // the kit's own switch for "no motion"
  draw();
  ctx.watch(LOOK_IDS, draw);
  ctx.url(draw); // the adverts for Plus go everywhere but on its own page
  ctx.undo(() => root.removeAttribute("data-rx-still"));
};
