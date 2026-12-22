// "Web Client" in the left menu, under Communities: Roblox's own experimental client for the browser, on Crossroads. A plain link in a new tab.
// Adapted from RoValra (GPL-3.0) src/content/features/navigation/webclientlink.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import type { Feature, Start } from "../../../core";
import { enter } from "../../../ui";
import { iPlay } from "../../../ui/icons";
import { rowLike } from "./row";

const ROW = "#left-navigation-container nav>ul>li", LINK = `${ROW}>a[href*="/communities"],${ROW}>a[href*="/my/groups"]`;
export const feature: Feature = { on: "bar.webClient", pages: "*", when: { near: '#left-navigation-container a[href*="/communities"]' } };

export const start: Start = (ctx) => {
  const model = document.querySelector(LINK)?.parentElement;
  if (!model) return;
  const { li, a } = rowLike(model, iPlay, "Web Client");
  li.id = "rx-webclient";
  Object.assign(a, { href: "https://play.roblox.com/games/start?placeId=1818", target: "_blank", rel: "noopener noreferrer" });
  ctx.place(li, { at: () => document.querySelector(LINK)?.parentElement ?? null });
  void enter(li, { from: "fade" });
};
