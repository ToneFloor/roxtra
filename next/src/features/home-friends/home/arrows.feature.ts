// One line of friends with an arrow at each end that has more, like the Roblox app. Roblox's own tiles; nothing is asked, only its row moves.
// Adapted from RoValra (GPL-3.0) src/content/features/home/friendsCarouselRedesign.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import type { Feature, Start } from "../../../core";
import { enter, exit, isStill, pageCss } from "../../../ui";
import { tileButton } from "../../../ui/flow.shared";
import { iLeft, iRight } from "../../../ui/icons";
import { LIST, ROW } from "./dom";

// two rows and wrapped rows have a shape of their own (sections.feature.ts)
export const feature: Feature = { on: { all: ["home.friendsArrows", { id: "home.rows", not: "2" }, { id: "home.rows", not: "wrap" }] }, pages: ["home"], when: { near: ROW } };

// 45px: the middle of Roblox's 90 px picture. The arrows take the place of the scrollbar that `home.friendsWheel` shows.
const CSS = `[data-rx-arrows]{position:relative}
[data-rx-arrows]>[data-rx-line]{flex-wrap:nowrap!important;overflow-x:auto!important;overflow-y:hidden!important;scrollbar-width:none!important}[data-rx-line]>*{flex:none}
[data-rx-arrows]>.rx-tile{position:absolute!important;top:29px!important;width:40px!important;height:40px!important;z-index:4!important}[data-rx-arrows]>.rx-tile[hidden]{display:none!important}`;

export const start: Start = (ctx) => {
  pageCss(CSS);
  ctx.each(`${ROW} ${LIST}`, (list) => {
    const wrap = list.parentElement;
    if (!wrap) return;
    const arrow = (dir: 1 | -1) => {
      const { el } = tileButton({ icon: dir > 0 ? iRight : iLeft, label: dir > 0 ? "More friends" : "Back", onPress: () => list.scrollBy({ left: dir * Math.max(200, list.clientWidth - 100), behavior: isStill() ? "instant" : "smooth" }) });
      el.style.setProperty(dir > 0 ? "right" : "left", "0", "important");
      el.hidden = true;
      return el;
    };
    const back = arrow(-1), next = arrow(1), life = new AbortController();
    const draw = () => ctx.frame(() => [list.scrollLeft > 4, list.scrollLeft < list.scrollWidth - list.clientWidth - 4], (more) => {
      [back, next].forEach((b, i) => { if (more[i] !== (!b.hidden && !b.inert)) void (more[i] ? enter(b, { from: "fade" }) : exit(b, { to: "fade", remove: false })); });
    });
    wrap.setAttribute("data-rx-arrows", ""); list.setAttribute("data-rx-line", "");
    wrap.append(back, next);
    ctx.on(list, "scroll", draw, { passive: true, signal: life.signal });
    const size = new ResizeObserver(draw), tiles = new MutationObserver(draw);
    size.observe(list); tiles.observe(list, { childList: true }); // friends that load later make it longer, not wider
    return () => { life.abort(); size.disconnect(); tiles.disconnect(); back.remove(); next.remove(); wrap.removeAttribute("data-rx-arrows"); list.removeAttribute("data-rx-line"); };
  });
};
