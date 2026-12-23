// "3 friends played" behind Roblox's maturity label. The list it opens is friendslist.feature.ts, which follows aria-expanded.
import { h, type Feature, type Start } from "../../core";
import { many } from "../../core/format";
import { viewer } from "../../core/net";
import { friendsPlayed } from "./friendsdata.shared";
import { addBeside, creatorLine, gameOf, RATING } from "./game.shared";

export const feature: Feature = { on: "games.friendsPlayed", pages: ["game"], when: "dom" };

export const start: Start = async (ctx) => {
  const uid = viewer(), game = uid === null ? null : await gameOf(ctx);
  if (uid === null || !game) return;
  const [friends] = await Promise.all([friendsPlayed(ctx, uid, game.universeId), creatorLine(ctx)]);
  if (!friends.length || ctx.signal.aborted) return;
  // the filter is what the kit's mask() sets; the kit itself is not needed for one line
  const line = h("button", { id: "rx-gx-friends", type: "button", "aria-haspopup": "dialog", "aria-expanded": "false", "data-rx-private": "friends", style: { filter: "var(--rx-mask-friends,none)" } }, `${many(friends.length, "friend")} played`);
  ctx.on(line, "click", (e) => { if (e.isTrusted) line.setAttribute("aria-expanded", "true"); });
  addBeside(ctx, 20, line, RATING);
};
