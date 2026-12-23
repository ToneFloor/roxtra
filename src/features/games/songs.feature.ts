// The songs Roblox lists for the experience, at the end of About. Loads when you scroll there.
// Its reserved box comes before the creator's row because features start in the order of their names.
import { h, type Feature, type Start } from "../../core";
import { thumb } from "../../core/lookups";
import { read } from "../../core/net";
import { mount } from "../../ui";
import { card, enterAll } from "../../ui/flow.shared";
import { ABOUT_WAIT, gameOf } from "./game.shared";
import { parseSongs, songTime } from "./logic/places";
import { PIC, pic } from "./pic";

export const feature: Feature = { on: "games.topSongs", pages: ["game"], when: { near: '[data-rx-slot="games/songs"]' }, slot: { at: ".rbx-tab-content > #about", where: "last", height: 200 } };

const CSS = `h2{margin:24px 0 12px!important}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px}.k-cd{padding:12px}.in{display:flex;align-items:center;gap:12px}.in>.t{flex:1;min-width:0}.t b,.t small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}${PIC}`;
export const start: Start = async (ctx) => {
  ctx.style(ABOUT_WAIT);
  const game = await gameOf(ctx);
  if (!game || !ctx.slot) return;
  const songs = await read(ctx, `https://apis.roblox.com/music-discovery/v1/experience-songs?universeId=${game.universeId}&limit=6`, { maxAge: 600_000, retry: false, parse: (r) => parseSongs(r) });
  if (!songs.length) return;
  const host = h("section", { id: "rx-songs", "aria-label": "Top songs" });
  const cards = songs.map((s) => card({ label: s.artist ? `${s.title}, ${s.artist}` : s.title, href: `https://www.roblox.com/music/${s.id}`, body: h("div", { class: "in" }, pic(s.art ? thumb(ctx, "assets", s.art) : null, 48),
    h("span", { class: "t" }, h("b", null, s.title), h("small", { class: "muted" }, s.artist)), s.seconds ? h("small", { class: "muted num" }, songTime(s.seconds)) : null) }));
  mount(host, { signal: ctx.signal, css: CSS }).box.append(h("h2", null, "Top songs"), h("div", { class: "grid" }, cards));
  ctx.slot.append(host);
  void enterAll(cards);
};
