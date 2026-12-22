// A link to the game's server list. A real link: the middle button opens a tab.
import { h, type Feature, type Start } from "../../../core";
import { serversUrl, TILE } from "./logic";
import { placeOf, tilePart } from "./overlay.shared";

export const feature: Feature = { on: { all: ["discover.tileButtons", "discover.tileServers"] }, pages: ["home", "charts", "communities", "profile", "inventory", "game"], when: { hover: TILE } };
export const start: Start = (ctx) => {
  const el = h("a", { class: "rx-tb-pill", "data-act": "servers", "aria-label": "View servers" }, h("span", { class: "rx-tb-l" }, "View Servers"), h("span", { class: "rx-tb-s" }, "Servers"));
  let turn = 0;
  const to = (id: number) => { if (id) el.href = serversUrl(id); else el.removeAttribute("href"); };
  const point = (card: Element | null) => {
    const mine = ++turn, g = card && placeOf(ctx, card);
    if (g instanceof Promise) { to(0); void g.then((x) => { if (mine === turn) to(x.placeId); }, () => {}); } else to(g?.placeId ?? 0);
  };
  el.addEventListener("click", (e) => { e.stopPropagation(); if (!el.href) point(el.closest(TILE)); });
  tilePart(ctx, { row: "bottom", order: 2, el, show: point });
};
