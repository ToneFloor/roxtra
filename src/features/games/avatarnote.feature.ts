// "This game uses R6, so your R15 avatar will change while you play." above Play, only when that is so.
import { h, type Feature, type Start } from "../../core";
import { read, viewer } from "../../core/net";
import { gameOf, onWore } from "./game.shared";
import { avatarTypeNote, parseAvatarType, parseStartType } from "./logic/places";
import { MUTED } from "./words";

export const feature: Feature = { on: "games.avatarNote", pages: ["game"], when: "dom" }; // it pushes the page: asked before Roblox draws it

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx), uid = viewer();
  if (!game || uid === null) return;
  const mine = (fresh: boolean) => read(ctx, `https://avatar.roblox.com/v1/users/${uid}/avatar`, { private: true, maxAge: 300_000, fresh, retry: false, parse: parseAvatarType });
  void mine(false).catch(() => {}); // asked side by side; show() below gets this same answer
  const forced = await read(ctx, `https://avatar.roblox.com/v1/game-start-info?universeId=${game.universeId}`, { maxAge: 600_000, retry: false, parse: parseStartType });
  if (!forced) return; // players choose: your own type does not matter
  const play = "#game-details-play-button-container";
  let out: (() => Promise<void>) | null = null, turn = 0, shown = "";
  const show = async (fresh: boolean) => {
    const my = ++turn, text = avatarTypeNote(forced, await mine(fresh)) ?? "";
    if (my !== turn || text === shown || text && !await ctx.find(play)) return;
    shown = text; void out?.(); out = null;
    if (text) out = ctx.place(h("div", { id: "rx-gx-avnote", role: "note" }, text), { at: play, where: "before" });
  };
  ctx.style(`#rx-gx-avnote{margin:0 0 8px;font-size:14px;line-height:20px;color:${MUTED}}`);
  onWore(ctx, () => void show(true).catch(() => {}));
  await show(false);
};
