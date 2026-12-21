// The "Spending" button on Transactions. Nothing is asked before it is pressed.
import type { Feature, Start } from "../../../core";
import { titleButton } from "../page/titleButton";

export const feature: Feature = { on: "transactions.panel", pages: ["transactions"], when: { near: "#content h1" } };
export const start: Start = (ctx) => titleButton(ctx, "rx-spend", "Spending", async () => (await import("./spendingView")).openSpending(ctx));
