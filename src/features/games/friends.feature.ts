// "3 friends played" under the creator. friendslist.feature.ts opens the list.
// Adapted from RoValra (GPL-3.0) content/features/games/friendsPlayed.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../core";
import { viewer } from "../../core/net";
import { friendsPlayed } from "./friendsdata.shared";
import { addLine, creatorLine, gameOf } from "./game.shared";
import { plural } from "./words";

export const feature: Feature = { on: "games.friendsPlayed", pages: ["game"], when: "dom" }; // it pushes the page: asked before Roblox draws it

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx), uid = viewer();
  if (!game || uid === null) return;
  const [friends] = await Promise.all([friendsPlayed(ctx, uid, game.universeId), creatorLine(ctx)]);
  if (!friends.length || ctx.signal.aborted) return;
  const line = h("button", { id: "rx-gx-friends", type: "button", "aria-haspopup": "dialog", "aria-expanded": "false", title: "See which friends played",
    "data-rx-private": "friends", style: { filter: "var(--rx-mask-friends,none)" } }, `${plural(friends.length, "friend")} played`); // what the kit's mask() sets, before the kit is there
  ctx.on(line, "click", (e) => { if (e.isTrusted) line.setAttribute("aria-expanded", "true"); });
  addLine(ctx, 20, line);
};
