import type { Feature, Start } from "../../core";
import { open } from "./late.shared";
import { pill, ROW } from "./pill";

export const feature: Feature = { on: "groups.memberCheck", pages: ["communities"], when: { near: ROW } };
export const start: Start = (ctx) => {
  const groupId = ctx.page.id;
  if (groupId) pill(ctx, "check", "Check members", "Scan the newest members for likely bots (read-only)", { press: (from) => open("check", { groupId, from }) }).el.classList.add("rx-gx-check");
};
