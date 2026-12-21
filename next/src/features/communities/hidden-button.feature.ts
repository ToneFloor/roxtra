import type { Feature, Start } from "../../core";
import { open } from "./late.shared";
import { pill, ROW } from "./pill";

export const feature: Feature = { on: "groups.hiddenGames", pages: ["communities"], when: { near: ROW } };
export const start: Start = (ctx) => {
  const groupId = ctx.page.id;
  if (groupId) pill(ctx, "hidden", "Hidden games", "Games of this community that are not in its public list", { press: (from) => open("hidden", { groupId, from }) }).el.classList.add("rx-gx-hidden");
};
