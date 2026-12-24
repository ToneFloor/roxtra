// A link to Roblox's own browser client in the left menu, under Communities. A plain link: we start and ask nothing.
import type { Feature, Start } from "../../../core";
import { enter } from "../../../ui";
import { iPlay } from "../../../ui/icons";
import { MENU } from "../shapes";
import { rowLike } from "./row";

/** Older menus lead to /my/groups. */
const COMMUNITIES = `${MENU} nav>ul>li>a:is([href$="/communities"],[href$="/my/groups"])`;
export const feature: Feature = { on: "bar.webClient", pages: "*", when: { near: COMMUNITIES } };

/** 1818 is Crossroads: Roblox's own, public, always there and light. The setting's text names it. */
const CLIENT = "https://play.roblox.com/games/start?placeId=1818";

export const start: Start = (ctx) => {
  let row: HTMLElement | null = null;
  /** Only the first link decides: with an own link to a community in the menu there are two, and two would pull at the row for ever. */
  const put = () => {
    const li = document.querySelector(COMMUNITIES)?.parentElement;
    if (!li) return;
    if (!row) {
      const { li: made, a } = rowLike(li, iPlay, "Web Client");
      made.id = "rx-webclient";
      Object.assign(a, { href: CLIENT, target: "_blank", rel: "noopener noreferrer" });
      row = made;
      li.after(row);
      void enter(row, { from: "fade" });
    } else if (li.nextElementSibling !== row) li.after(row);
  };
  ctx.each(COMMUNITIES, (link) => {
    const moved = new MutationObserver(put); // Roblox redraws its menu, or moves Communities in it
    moved.observe(link.parentElement!.parentElement!, { childList: true });
    put();
    return () => moved.disconnect();
  });
  ctx.undo(() => row?.remove());
};
