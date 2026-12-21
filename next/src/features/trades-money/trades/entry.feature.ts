// The "Trade insights" button in the page's title line. Until it is pressed no trade is read for the panel.
import type { Feature, Start } from "../../../core";

export const feature: Feature = { on: "trades.insights", pages: ["trades"], when: "dom" };
export const start: Start = async (ctx) => (await import("../page/titleButton")).titleButton(ctx, "rx-trades", "Trade insights", async () => (await import("./insights")).openInsights(ctx));
