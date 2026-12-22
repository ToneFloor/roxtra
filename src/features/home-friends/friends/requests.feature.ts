// Roblox's Requests tab: when each request was sent, and a panel to sort and filter them. Nothing is asked before that tab is open. Reads only.
import type { Feature, Start } from "../../../core";
import { onRequests, owner } from "./cards";

export const feature: Feature = { on: "friends.tools", pages: ["friends"], when: "idle" };

export const start: Start = async (ctx) => {
  await new Promise<void>((open) => { const look = () => { if (onRequests()) open(); }; ctx.url(look); look(); });
  const [me, m] = await Promise.all([owner(ctx), import("./requests-tab")]);
  if (me && !ctx.signal.aborted) m.showRequests(ctx, me);
};
