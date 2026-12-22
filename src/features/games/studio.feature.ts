// "More from <creator>": their most visited other experiences, at the end of About. Loads when you scroll there.
import { h, type Feature, type Start } from "../../core";
import { thumb } from "../../core/lookups";
import { read } from "../../core/net";
import { mount } from "../../ui";
import { enterAll } from "../../ui/flow.shared";
import { feedsOf, gameOf } from "./game.shared";
import { creatorGames } from "./logic/places";
import { rows } from "./logic/read";
import { compact, type Creator } from "./logic/stats";
import { PIC, pic } from "./pic";

export const feature: Feature = { on: { all: ["games.overview", "games.creatorMore"] }, pages: ["game"], when: { near: '[data-rx-slot="games/studio"]' }, slot: { at: ".rbx-tab-content > #about", where: "last", height: 260 } };

const CSS = `h2{margin:24px 0 12px!important}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:12px}a{min-width:0;color:inherit;text-decoration:none}a:hover b{text-decoration:underline}
b{display:-webkit-box;margin-top:8px;overflow:hidden;-webkit-line-clamp:2;-webkit-box-orient:vertical}small{display:block}${PIC}.pic{border-radius:var(--rx-r3)}`;
export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game || !ctx.slot) return;
  const by = await new Promise<Creator | null>((done) => { ctx.undo(() => done(null)); feedsOf(game.universeId).numbers.follow(ctx, 0, (n) => done(n.stats.creator)); });
  if (!by) return;
  const url = by.type === "Group" ? `https://games.roblox.com/v2/groups/${by.id}/gamesV2` : `https://games.roblox.com/v2/users/${by.id}/games`;
  const games = await read(ctx, `${url}?accessFilter=2&limit=50&sortOrder=Desc`, { maxAge: 600_000, retry: false, parse: (r) => { rows(r); return creatorGames(r, game.universeId, 6); } });
  if (!games.length) return;
  const host = h("section", { id: "rx-ovm", "aria-label": "More from this creator" });
  const cards = games.map((g) => h("a", { href: `https://www.roblox.com/games/${g.placeId}`, title: g.name }, pic(thumb(ctx, "games/icons", g.universeId)), h("b", null, g.name), h("small", { class: "muted" }, `${compact(g.visits)} visits`)));
  mount(host, { signal: ctx.signal, css: CSS }).box.append(h("h2", null, `More from ${by.name || "this creator"}`), h("div", { class: "grid" }, cards));
  ctx.slot.append(host);
  void enterAll(cards);
};
