// Roblox's Requests tab: when each request was sent, and a panel to sort and filter them. Nothing is asked before that tab is open. Reads only.
import type { Feature, Start } from "../../../core";
import { CARD, cardId, onRequests, owner } from "./cards";

export const feature: Feature = { on: "friends.tools", pages: ["friends"], when: "idle" };

export const start: Start = async (ctx) => {
  const others = await new Promise<Set<number>>((open) => { ctx.url(() => { if (onRequests()) open(new Set([...document.querySelectorAll(CARD)].map(cardId))); }); if (onRequests()) open(new Set()); });
  const [me, m] = await Promise.all([owner(ctx), import("./requests-tab")]);
  if (me && !ctx.signal.aborted) m.showRequests(ctx, me, others);
};
