// "Web Client" in the left menu, under Communities: Roblox's own experimental client for the browser, on Crossroads. A plain link in a new tab.
// Adapted from RoValra (GPL-3.0) src/content/features/navigation/webclientlink.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import type { Feature, Start } from "../../../core";
import { enter, icon } from "../../../ui";
import { iPlay } from "../../../ui/icons";

const ROW = "#left-navigation-container nav>ul>li", LINK = `${ROW}>a[href*="/communities"],${ROW}>a[href*="/my/groups"]`;
export const feature: Feature = { on: "bar.webClient", pages: "*", when: { near: '#left-navigation-container a[href*="/communities"]' } };

export const start: Start = (ctx) => {
  const model = document.querySelector(LINK)?.parentElement;
  if (!model) return;
  // a copy of the row above it: same size, hover and focus in every theme, and in the tiny menu
  const li = model.cloneNode(true) as HTMLElement, a = li.querySelector("a")!, [pic, name, ...rest] = a.querySelectorAll<HTMLElement>(":scope>span");
  for (const x of [li, ...li.querySelectorAll("*")]) for (const at of [...x.attributes]) if (at.name === "id" || at.name === "title" || at.name === "aria-current" || at.name.startsWith("data-rx")) x.removeAttribute(at.name);
  for (const x of rest) x.remove(); // a count belongs to Communities
  const svg = icon(iPlay, 24);
  svg.setAttribute("style", "display:block;margin:auto;fill:none;stroke:currentColor;stroke-width:2;stroke-linejoin:round");
  pic?.replaceChildren(svg);
  pic?.style.setProperty("background", "none");
  if (name) name.textContent = "Web Client"; else a.textContent = "Web Client";
  li.id = "rx-webclient";
  Object.assign(a, { href: "https://play.roblox.com/games/start?placeId=1818", target: "_blank", rel: "noopener noreferrer" });
  ctx.place(li, { at: () => document.querySelector(LINK)?.parentElement ?? null });
  void enter(li, { from: "fade" });
};
