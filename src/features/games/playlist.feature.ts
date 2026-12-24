// The Playlist button in Roblox's Favorite row. The window behind it is discover-chat's and loads when you point at the button.
import { h, type Feature, type Start } from "../../core";
import { viewer } from "../../core/net";
import { gameOf } from "./game.shared";
import { MUTED, STRONG } from "./words";

const ROW = "ul.favorite-follow-vote-share";
// The name of discover-chat's attribute, checked by its type: its file is not loaded before a press
const LISTS: typeof import("../discover-chat/public").LISTS = "data-rx-lists";
export const feature: Feature = { on: "discover.playlists", pages: ["game"], when: "now" };

export const start: Start = async (ctx) => {
  if (!await ctx.find(ROW) || viewer() === null) return; // playlists belong to an account
  // five things do not fit in Roblox's 300 px row: the icons get one line, the votes the next. Before the first paint: Play and the tabs would move
  const css = ctx.style(`#rx-gx-favs{display:contents}${ROW}{row-gap:8px}${ROW}>.voting-panel{flex-basis:100%}
#rx-gx-pl{display:flex;flex-direction:column;align-items:center;gap:4px;padding:0;border:0;background:none;color:inherit;font:inherit;font-weight:400;font-size:12px;cursor:pointer}
#rx-gx-pl svg{width:28px;height:28px;fill:none;stroke:${MUTED};stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}#rx-gx-pl:hover svg{stroke:${STRONG}}#rx-gx-pl:focus-visible{outline:2px solid;outline-offset:2px;border-radius:6px}`), game = await gameOf(ctx);
  if (!game) { css(""); return; }
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); path.setAttribute("d", "M4 6h16M4 12h9M4 18h9M18 11v8M14 15h8"); svg.append(path);
  const word = h("span", null, "Playlist"), b = h("button", { id: "rx-gx-pl", type: "button", "aria-haspopup": "dialog", [LISTS]: "" }, svg, word);
  ctx.on(b, "click", (e) => {
    if (!e.isTrusted) return;
    void import("../discover-chat/public").then((m) => m.openAddToPlaylist(b, { universeId: game.universeId, placeId: game.rootPlaceId, name: game.name })).catch((err: unknown) => {
      word.textContent = "Try again"; b.title = err instanceof Error ? err.message : "";
      ctx.after(4000, () => { word.textContent = "Playlist"; b.title = ""; });
    });
  });
  const li = h("li", { id: "rx-gx-favs" }, b);
  ctx.place(li, { at: () => { const votes = document.querySelector(`${ROW} > .voting-panel`); return votes?.previousElementSibling ?? document.querySelector(ROW)?.lastElementChild ?? null; }, where: "after" });
};
