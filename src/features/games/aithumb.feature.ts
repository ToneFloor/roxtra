// "Game picture probably made with Roblox's AI tools" under the maturity label. A guess, and always worded as one: see looksMadeByAi in logic/media.ts.
import { h, type Feature, type Start } from "../../core";
import { read } from "../../core/net";
import { enter } from "../../ui";
import { gameOf, MINUTE, noIs, RATING } from "./game.shared";
import { looksMadeByAi, mediaUrl, pictures } from "./logic/media";
import { MUTED } from "./words";

export const feature: Feature = { on: "games.aiThumbNotice", pages: ["game"], when: { near: RATING } };

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx), once = { maxAge: 5 * MINUTE, retry: false } as const;
  if (!game) return;
  for (const id of await read(ctx, mediaUrl(game.universeId), { ...once, parse: pictures })) {
    // a clear no skips this picture; no answer at all starts the feature again later
    if (!(await read(ctx, `https://economy.roblox.com/v2/assets/${id}/details`, { ...once, parse: looksMadeByAi }).catch(noIs(false)))) continue;
    if (ctx.signal.aborted) return;
    const line = h("p", { title: "A guess from the picture's name and dates. The creator did not say so.", style: { margin: "4px 0 0", fontSize: "12px", lineHeight: "16px", color: MUTED } }, "Game picture probably made with Roblox's AI tools");
    ctx.place(line, { at: RATING, where: "after" });
    void enter(line, { from: "fade" });
    return;
  }
};
