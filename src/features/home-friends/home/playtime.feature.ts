// Whether the playtime line under the friends row is needed: only when something is recorded, else its code (playtimeLine.ts) is never fetched.
import type { Feature, Start } from "../../../core";
import { whoIs } from "../../../core/net";
import { dayKey } from "../../servers/public";
import { playtimeSummary, type PlaytimeSummary } from "./playtime-model";
import { myDays, onMyDays } from "./playtime-store";

export const feature: Feature = { on: "home.playtime", pages: ["home"], when: "dom" }; // it pushes the page: ready before Roblox draws it

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me) return; // there is no account whose playtime this could be
  let line: ((sum: PlaytimeSummary) => void) | undefined;
  const show = async () => {
    const sum = playtimeSummary(await myDays(me), dayKey(Date.now()));
    if (!sum) return;
    const { playtimeLine } = await import("./playtimeLine");
    if (ctx.signal.aborted) return;
    if (line) line(sum); else line = playtimeLine(ctx, sum);
  };
  onMyDays(ctx, me, () => { show().catch(() => {}); });
  await show();
};
