// The "Trade insights" button in the page's title line. Until it is pressed no trade is read for the panel.
import type { Feature, Start } from "../../../core";
import { titleButton } from "../page/titleButton";

export const feature: Feature = { on: "trades.insights", pages: ["trades"], when: { near: "#content h1" } };
export const start: Start = (ctx) => titleButton(ctx, "rx-trades", "Trade insights", async () => (await import("./insights")).openInsights(ctx));
