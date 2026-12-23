// A link to the game's server list. A real link: the middle button opens a tab.
import { h, type Feature, type Start } from "../../../core";
import { real } from "../../../ui";
import { NO_PLACE, say } from "./launch";
import { serversUrl, TILE } from "./logic";
import { placeOf, tilePart } from "./overlay.shared";

export const feature: Feature = { on: { all: ["discover.tileButtons", "discover.tileServers"] }, pages: ["home", "charts", "communities", "profile", "inventory", "game"], when: { hover: TILE } };
export const start: Start = (ctx) => {
  const el = h("a", { class: "rx-tb-pill", "data-act": "servers", "aria-label": "View servers" }, h("span", { class: "rx-tb-l" }, "View servers"), h("span", { class: "rx-tb-s" }, "Servers"));
  let turn = 0;
  const to = (id: number) => { if (id) el.href = serversUrl(id); else el.removeAttribute("href"); };
  const point = (card: Element | null) => {
    const mine = ++turn, g = card && placeOf(ctx, card);
    if (g instanceof Promise) { to(0); void g.then((x) => { if (mine === turn) to(x.placeId); }, () => {}); } else to(g?.placeId ?? 0);
  };
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    const card = el.closest(TILE);
    if (el.href || !card) return;
    e.preventDefault(); // the start place is still being looked up, or that failed: then this asks again
    if (real(e)) void Promise.resolve(placeOf(ctx, card)).then(({ placeId }) => { if (ctx.signal.aborted) return; if (placeId) open(serversUrl(placeId), e.ctrlKey || e.metaKey ? "_blank" : "_self"); else say(NO_PLACE); });
  });
  tilePart(ctx, { row: "bottom", order: 2, el, show: point });
};
