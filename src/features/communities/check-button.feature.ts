import type { Feature, Start } from "../../core";
import { pill, ROW } from "./pill";

export const feature: Feature = { on: "groups.memberCheck", pages: ["communities"], when: { near: ROW } };
export const start: Start = (ctx) => {
  const groupId = ctx.page.id;
  if (groupId) pill(ctx, "check", "Check members", "Scan the newest members for likely bots (read-only)", { press: (from) => import("./member-check").then((m) => { if (!ctx.signal.aborted) m.show(ctx, groupId, from); }) }).el.classList.add("rx-gx-check");
};
