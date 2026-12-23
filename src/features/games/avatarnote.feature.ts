// "Plays as R6" beside the creator, above Play, only when your avatar changes for it. The whole sentence is its hover text and what a screen reader says.
import { h, type Feature, type Start } from "../../core";
import { read, viewer } from "../../core/net";
import { addBeside, creatorLine, gameOf, onWore } from "./game.shared";
import { avatarTypeNote, parseAvatarType, parseStartType } from "./logic/places";

export const feature: Feature = { on: "games.avatarNote", pages: ["game"], when: "dom" };

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx), uid = viewer();
  if (!game || uid === null) return;
  const mine = (fresh: boolean) => read(ctx, `https://avatar.roblox.com/v1/users/${uid}/avatar`, { private: true, maxAge: 300_000, fresh, retry: false, parse: parseAvatarType });
  void mine(false).catch(() => {}); // asked side by side; show() below gets this same answer
  const forced = await read(ctx, `https://avatar.roblox.com/v1/game-start-info?universeId=${game.universeId}`, { maxAge: 600_000, retry: false, parse: parseStartType });
  if (!forced) return; // players choose: your own type does not matter
  let out: (() => Promise<void>) | null = null, turn = 0, shown = "";
  const show = async (fresh: boolean) => {
    const my = ++turn, text = avatarTypeNote(forced, await mine(fresh)) ?? "";
    if (my !== turn || text === shown || text && !await creatorLine(ctx)) return;
    shown = text; void out?.(); out = null;
    if (text) out = addBeside(ctx, 40, h("span", { id: "rx-gx-avnote", class: "rx-warn", role: "note", title: text, "aria-label": text }, `Plays as ${forced}`));
  };
  onWore(ctx, () => void ctx.again(() => show(true)));
  await show(false);
};
