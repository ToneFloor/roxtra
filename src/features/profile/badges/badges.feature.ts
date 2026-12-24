// "Remove badges" on the Badges page of your own inventory. Nothing is asked before it is pressed.
import type { Feature, Start } from "../../../core";
import { viewer } from "../../../core/net";
import { titleButton } from "../../trades-money/public";

export const feature: Feature = { on: "inventory.bulkBadges", pages: ["inventory"], when: "idle" };
export const start: Start = async (ctx) => {
  const me = viewer();
  if (!me || (ctx.page.id ?? me) !== me || !/\/inventory(?:\/|$)/i.test(ctx.page.path)) return;
  await titleButton(ctx, "rx-badges-remove", "Remove badges", async () => (await import("./badgesWindow")).badgesWindow(ctx, me), false, () => /^#!\/badges(?:[/?]|$)/i.test(location.hash));
};
