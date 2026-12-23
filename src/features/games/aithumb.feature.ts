// "Picture probably made with AI" under the maturity label. Asks nothing before that label is on screen, then looks at one picture after the
// other, five at most, and stops at the first hit.
// Derived from RoValra (GPL-3.0) src/content/features/games/about/thumbnailAiDisclosure.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../core";
import { read } from "../../core/net";
import { enter } from "../../ui";
import { gameOf, noIs } from "./game.shared";
import { looksMadeByAi, mediaUrl, pictures } from "./logic/media";
import { MUTED } from "./words";

const LABEL = "#game-age-recommendation-container";
export const feature: Feature = { on: "games.aiThumbNotice", pages: ["game"], when: { near: LABEL } };

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx), keep = { maxAge: 600_000, retry: false };
  if (!game) return;
  for (const id of await read(ctx, mediaUrl(game.universeId), { ...keep, parse: pictures }))
    if (await read(ctx, `https://economy.roblox.com/v2/assets/${id}/details`, { ...keep, parse: looksMadeByAi }).catch(noIs(false))) {
      const note = h("p", { style: { margin: "4px 0 0", fontSize: "12px", lineHeight: "16px", color: MUTED }, title: "A guess from the picture's name and dates. The creator did not say so." }, "Game picture probably made with Roblox's AI tools");
      ctx.place(note, { at: LABEL, where: "after" });
      return void enter(note);
    }
};
