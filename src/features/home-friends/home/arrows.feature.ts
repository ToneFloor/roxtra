// An arrow at each end of the friends row, while there are more friends on that side. The tiles stay Roblox's own; only the row scrolls.
import type { Feature, Start } from "../../../core";
import { enter, exit, isStill, pageCss } from "../../../ui";
import { tileButton } from "../../../ui/flow.shared";
import { iLeft, iRight } from "../../../ui/icons";
import { LIST, ROW } from "./dom";

// two rows and wrapped rows have a shape of their own (sections.feature.ts)
export const feature: Feature = { on: { all: ["home.friendsArrows", { id: "home.rows", not: "2" }, { id: "home.rows", not: "wrap" }] }, pages: ["home"], when: { near: ROW } };

/** 32: easy to hit, and centred on the 90 px picture its top is at 29, below a pin (24 px, 4 px down when the list has a padding). */
const SIZE = 32, PICTURE_MIDDLE = 45;
/** px. Rounding and browser zoom leave up to a few; the narrowest part of a next tile is far more. */
const SLACK = 6;
/** One whole tile (about 100 px) and a bit stay in view, and never a move of less than two tiles. */
const step = (width: number) => Math.max(200, width - 120);

const LINE = `${ROW} ${LIST}[data-rx-line]`;
const CSS = `[data-rx-arrows]{position:relative}
${LINE}{display:flex!important;flex-wrap:nowrap!important;overflow-x:auto!important;overflow-y:hidden!important;scrollbar-width:none!important}${LINE}::-webkit-scrollbar{display:none!important}${LINE}>*{flex:none!important}`;

export const start: Start = (ctx) => {
  pageCss(`.rx-tile.rx-arrow{position:absolute!important;z-index:2!important;width:${SIZE}px!important;height:${SIZE}px!important}.rx-tile.rx-arrow[hidden]{display:none!important}`);
  ctx.style(CSS);
  ctx.each(`${ROW} ${LIST}`, (list) => {
    const box = list.parentElement;
    if (!box) return;
    const life = new AbortController(), go = (way: number) => list.scrollBy({ left: way * step(list.clientWidth), behavior: isStill() ? "instant" : "smooth" });
    const arrow = (label: string, icon: string, way: number) => {
      const { el } = tileButton({ icon, label, onPress: () => go(way) });
      el.classList.add("rx-arrow"); el.hidden = true; el.style.setProperty(way < 0 ? "left" : "right", "0", "important");
      return el;
    };
    const back = arrow("Back", iLeft, -1), more = arrow("More friends", iRight, 1);
    let asked = false;
    const look = () => {
      if (asked) return;
      asked = true;
      ctx.frame(() => ({ at: list.scrollLeft, end: list.scrollWidth - list.clientWidth, top: list.offsetTop + PICTURE_MIDDLE - SIZE / 2 }), ({ at, end, top }) => {
        asked = false;
        if (life.signal.aborted) return;
        for (const [el, on] of [[back, at > SLACK], [more, at < end - SLACK]] as const) {
          el.style.setProperty("top", `${top}px`, "important");
          if (on !== (!el.hidden && !el.inert)) void (on ? enter(el, { from: "fade" }) : exit(el, { to: "fade", remove: false })); // inert: already on its way out
        }
      });
    };
    box.setAttribute("data-rx-arrows", ""); list.setAttribute("data-rx-line", "");
    box.append(back, more);
    ctx.on(list, "scroll", look, { passive: true, signal: life.signal });
    const size = new ResizeObserver(look), kids = new MutationObserver(look);
    size.observe(list); kids.observe(list, { childList: true });
    look();
    return () => {
      life.abort(); size.disconnect(); kids.disconnect();
      back.remove(); more.remove();
      box.removeAttribute("data-rx-arrows"); list.removeAttribute("data-rx-line");
    };
  });
};
