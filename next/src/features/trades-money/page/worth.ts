// One line about what an amount of Robux is worth in real money, in the way the user chose.
import type { Ctx } from "../../../core";
import { convert, currencyOk, describe, isMode } from "../money/fiat";
import { devexRate } from "../money/devex";

/** "" when it is switched off, or there is nothing to say. */
export async function worthText(ctx: Ctx, amount: { value: number; approx: boolean }): Promise<string> {
  const set = ctx.get("money.mode"), mode = isMode(set) ? set : "off", cur = ctx.get("money.currency"), code = currencyOk(cur) ? cur : "USD";
  if (mode === "off" || amount.value <= 0) return "";
  const c = convert(amount.value, mode, code, mode === "devex" ? await devexRate(ctx) : null);
  if (!c) return "";
  const t = describe(c, amount.approx, navigator.language || "en-US");
  return `${t.main}. ${[t.sub, t.note].filter(Boolean).join(". ")}.`;
}
