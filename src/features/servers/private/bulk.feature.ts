// "Bulk private servers" in the title line of your own inventory, on its Private Servers tab only. The window loads with the first press.
import type { Feature, Start } from "../../../core";
import { viewer } from "../../../core/net";
import { titleButton } from "../../trades-money/public";

export const feature: Feature = { on: "servers.privateBulk", pages: ["inventory"], when: "idle" };
export const start: Start = async (ctx) => {
  const me = viewer();
  if (!me || (ctx.page.id ?? me) !== me) return;
  await titleButton(ctx, "rx-ps-bulk", "Bulk private servers", async () => (await import("./bulkWindow")).bulkWindow(ctx, me), false, () => /private-?servers/i.test(location.hash) && !/other/i.test(location.hash));
};
