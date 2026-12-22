// The "Spending" button on Transactions. Nothing is asked before it is pressed.
import type { Feature, Start } from "../../../core";

// "dom" and not "near the title": without a title the button must still come. Only this line counts at page start.
export const feature: Feature = { on: "transactions.panel", pages: ["transactions"], when: "dom" };
export const start: Start = async (ctx) => (await import("../page/titleButton")).titleButton(ctx, "rx-spend", "Spending", async () => (await import("./spendingView")).openSpending(ctx));
