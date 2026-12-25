// An arrow at each end of the friends row, while there are more friends on that side. The tiles stay Roblox's own; only the row scrolls.
import type { Feature, Start } from "../../../core";
import { pageCss } from "../../../ui";
import { pageRow, tileButton } from "../../../ui/flow.shared";
import { iLeft, iRight } from "../../../ui/icons";
import { LIST, ROW } from "./dom";

// two rows and wrapped rows have a shape of their own (sections.feature.ts)
export const feature: Feature = { on: { all: ["home.friendsArrows", { id: "home.rows", not: "2" }, { id: "home.rows", not: "wrap" }] }, pages: ["home"], when: { near: ROW } };

/** 32: easy to hit, and centred on the 90 px picture its top is at 29, below a pin (24 px, 4 px down when the list has a padding). */
const SIZE = 32, PICTURE_MIDDLE = 45;
/** px. Roblox's tile is 96 wide: nine or ten whole ones fill its row. */
const TILE = 104;

const LINE = `${ROW} ${LIST}[data-rx-line]`;
const CSS = `[data-rx-arrows]{position:relative}
${LINE}{display:flex!important;flex-wrap:nowrap!important;overflow-x:auto!important;overflow-y:hidden!important;gap:0!important;padding-inline:0!important;scroll-snap-type:x mandatory;scrollbar-width:none!important}${LINE}::-webkit-scrollbar{display:none!important}${LINE}>*{flex:0 0 calc(100%/var(--n,9))!important;min-width:0;scroll-snap-align:start}${LINE}>*>*{width:fit-content;max-width:100%;margin-inline:auto!important}`;

export const start: Start = (ctx) => {
  pageCss(`.rx-tile.rx-arrow{position:absolute!important;z-index:2!important;width:${SIZE}px!important;height:${SIZE}px!important}.rx-tile.rx-arrow[hidden]{display:none!important}`);
  ctx.style(CSS);
  ctx.each(`${ROW} ${LIST}`, (list) => {
    const box = list.closest<HTMLElement>(ROW); // Roblox's box right around the list is far wider than the page (sections.feature.ts)
    if (!box) return;
    const life = new AbortController();
    const { back, next, look } = pageRow(list, { width: TILE, gap: 0, signal: life.signal, arrow: (way, press) => {
      const { el } = tileButton({ icon: way < 0 ? iLeft : iRight, label: way < 0 ? "Back" : "More friends", onPress: press });
      el.classList.add("rx-arrow"); el.style.setProperty(way < 0 ? "left" : "right", "0", "important");
      return el;
    } });
    const seat = () => ctx.frame(() => list.offsetTop + PICTURE_MIDDLE - SIZE / 2, (top) => { for (const el of [back, next]) el.style.setProperty("top", `${top}px`, "important"); look(); });
    box.setAttribute("data-rx-arrows", ""); list.setAttribute("data-rx-line", "");
    box.append(back, next);
    const size = new ResizeObserver(seat), kids = new MutationObserver(seat);
    size.observe(list); kids.observe(list, { childList: true });
    return () => {
      life.abort(); size.disconnect(); kids.disconnect();
      back.remove(); next.remove(); list.style.removeProperty("--n");
      box.removeAttribute("data-rx-arrows"); list.removeAttribute("data-rx-line");
    };
  });
};
