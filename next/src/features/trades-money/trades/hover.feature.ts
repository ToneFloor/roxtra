// The card beside a row of Roblox's own trade list. native.feature.ts knows which trade a row is and marks it; Trade insights opens the same card
// for its own rows.
import type { Feature, Start } from "../../../core";
import { ROW } from "./page.shared";
import { tradeOf } from "./store.shared";

export const feature: Feature = { on: { all: ["trades.insights", "trades.preview"] }, pages: ["trades"], when: { hover: `[${ROW}]` } };
export const start: Start = async (ctx) => {
  const { peek } = await import("./peek"), had = new WeakSet<Element>();
  const over = (t: EventTarget | null) => {
    const row = t instanceof Element ? t.closest<HTMLElement>(`[${ROW}]`) : null;
    if (!row || had.has(row)) return;
    had.add(row);
    peek(ctx, row, () => tradeOf(Number(row.getAttribute(ROW)))); // Roblox puts another trade into the same row
  };
  ctx.on(document, "pointerover", (e) => over(e.target), { passive: true });
  over(ctx.hit);
};
