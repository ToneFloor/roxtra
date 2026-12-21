// "This game uses R6, so your R15 avatar will change while you play." above Play, only when that is so.
import { h, type Feature, type Start } from "../../core";
import { read, viewer } from "../../core/net";
import { gameOf } from "./game.shared";
import { avatarTypeNote, parseAvatarType, parseStartType } from "./logic/places";
import { MUTED } from "./words";

export const feature: Feature = { on: "games.avatarNote", pages: ["game"], when: "idle" };

export const start: Start = async (ctx) => {
  const [game, uid] = await Promise.all([gameOf(ctx), viewer()]);
  if (!game || uid === null) return;
  const forced = await read(ctx, `https://avatar.roblox.com/v1/game-start-info?universeId=${game.universeId}`, { ttl: 600_000, retry: false, parse: parseStartType });
  if (!forced) return; // players choose: your own type does not matter
  const mine = await read(ctx, `https://avatar.roblox.com/v1/users/${uid}/avatar`, { private: true, ttl: 300_000, retry: false, parse: parseAvatarType });
  const text = avatarTypeNote(forced, mine), play = "#game-details-play-button-container";
  if (!text || !await ctx.find(play)) return;
  ctx.style(`#rx-gx-avnote{margin:0 0 8px;font-size:14px;line-height:20px;color:${MUTED}}`);
  ctx.place(h("div", { id: "rx-gx-avnote", role: "note" }, text), { at: play, where: "before" });
};
