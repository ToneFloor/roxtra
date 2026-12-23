// "More from <creator>": their most visited other experiences, at the end of About. Loads when you scroll there.
import { h, type Feature, type Start } from "../../core";
import { short } from "../../core/format";
import { thumb } from "../../core/lookups";
import { read } from "../../core/net";
import { ABOUT_WAIT, feedsOf, gameOf } from "./game.shared";
import { creatorGames } from "./logic/places";
import { rows } from "./logic/read";
import type { Creator } from "./logic/stats";
import { pic } from "./pic";

export const feature: Feature = { on: { all: ["games.overview", "games.creatorMore"] }, pages: ["game"], when: { near: '[data-rx-slot="games/studio"]' }, slot: { at: ".rbx-tab-content > #about", where: "last", height: 300 } };

export const start: Start = async (ctx) => {
  ctx.style(ABOUT_WAIT);
  const game = await gameOf(ctx);
  if (!game || !ctx.slot) return;
  const by = await new Promise<Creator | null>((done) => { ctx.undo(() => done(null)); feedsOf(game.universeId).numbers.follow(ctx, 0, (n) => done(n.stats.creator)); });
  if (!by) return;
  const url = by.type === "Group" ? `https://games.roblox.com/v2/groups/${by.id}/gamesV2` : `https://games.roblox.com/v2/users/${by.id}/games`;
  const games = await read(ctx, `${url}?accessFilter=2&limit=50&sortOrder=Desc`, { maxAge: 600_000, retry: false, parse: (r) => { rows(r); return creatorGames(r, game.universeId, 6); } });
  if (!games.length) return;
  const host = h("section", { id: "rx-ovm", class: "container-list games-detail", "aria-label": "More from this creator" });
  // Roblox's own classes: the row looks like its "People Also Join", and the buttons of game tiles find it there
  const tile = (g: (typeof games)[number]) => {
    const image = pic(thumb(ctx, "games/icons", g.universeId));
    image.className = "thumbnail-2d-container game-tile-thumb";
    return h("div", { class: "grid-item-container game-card-container" }, h("a", { class: "game-card-link", href: `https://www.roblox.com/games/${g.placeId}?universeId=${g.universeId}` },
      h("div", { class: "game-card-thumb-container" }, image), h("div", { class: "game-card-name game-name-title", title: g.name }, g.name), h("div", { class: "game-card-info" }, h("span", { class: "info-label" }, `${short(g.visits)} ${g.visits === 1 ? "visit" : "visits"}`))));
  };
  host.append(h("h3", null, `More from ${by.name || "this creator"}`), h("div", { class: "game-carousel dynamic-layout-sizing-disabled" }, games.map(tile)));
  ctx.slot.append(host);
};
