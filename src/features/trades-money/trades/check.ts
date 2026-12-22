// "With demand and trend" (trades.check): the value result of a trade, moved by Rolimons' demand and trend. No requests. The points and
// limits are ROXTRA's own (PR #37), so the reasons always stand next to the result.
import type { Outcome } from "../money/sum";
import { demandLabel } from "../rolimons/table";

/** `demand`, `trend`: Rolimons' numbers, 0 to 4; null: not rated. */
export type CheckItem = { name: string; worth: number; demand: number | null; trend: number | null; projected: boolean };
export type Tone = "good" | "bad" | "info";
export type TradeCheck = { label: string; tone: Tone; notes: { text: string; tone: Tone }[] };

const LOWERING = 0, UNSTABLE = 1, RAISING = 3, FLUCTUATING = 4;
/** Demand levels apart before one side counts as better, and the share of a side's worth that must move before its trend counts. */
const DEMAND_STEP = 0.75, TREND_SHARE = 0.4;
const LABELS = ["Bad trade", "Leaning bad", "Even", "Leaning good", "Good trade"];

const worth = (items: readonly CheckItem[]) => items.reduce((n, i) => n + i.worth, 0);
/** Average demand by worth; null when less than half of the worth is rated. */
export function sideDemand(items: readonly CheckItem[]): number | null {
  const all = worth(items), rated = items.filter((i) => i.demand !== null), sum = worth(rated);
  return all > 0 && sum >= all / 2 ? rated.reduce((n, i) => n + i.worth * i.demand!, 0) / sum : null;
}
const moving = (items: readonly CheckItem[], trend: number) => worth(items.filter((i) => i.trend === trend)) >= Math.max(1, worth(items) * TREND_SHARE);
const names = (items: readonly CheckItem[], ok: (i: CheckItem) => boolean) => [...new Set(items.filter(ok).map((i) => i.name))].slice(0, 3).join(", ");

/** null when a price is missing: no verdict is better than a wrong one. */
export function checkTrade({ verdict }: Pick<Outcome, "verdict">, give: readonly CheckItem[], get: readonly CheckItem[]): TradeCheck | null {
  if (verdict === "unknown" || !(give.length + get.length)) return null;
  const notes: TradeCheck["notes"] = [], add = (tone: Tone, text: string) => notes.push({ tone, text });
  let points = verdict === "win" ? 2 : verdict === "loss" ? -2 : 0;

  const from = sideDemand(give), to = sideDemand(get);
  if (from !== null && to !== null) {
    const a = demandLabel(Math.round(from)), b = demandLabel(Math.round(to)), d = to - from;
    if (Math.abs(d) < DEMAND_STEP) add("info", `Demand is about the same (${a} and ${b}).`);
    else { points += Math.sign(d); if (d > 0) add("good", `You get better demand (${a} to ${b}), so it is easier to trade on.`); else add("bad", `You get worse demand (${a} to ${b}), so it is harder to trade on.`); }
  } else if (give.length && get.length) add("info", "Not enough demand ratings to compare.");

  // giving away what rises counts against you, giving away what falls counts for you
  let trend = 0;
  for (const [items, what, sign, tone, text] of [[get, LOWERING, -1, "bad", "Going down"], [get, RAISING, 1, "good", "Going up"], [give, RAISING, -1, "bad", "You give away something that is going up"], [give, LOWERING, 1, "good", "You give away something that is going down"]] as const)
    if (moving(items, what)) { trend += sign; add(tone, `${text}: ${names(items, (i) => i.trend === what)}.`); }
  points += Math.sign(trend);
  const shaky = names(get, (i) => i.trend === UNSTABLE || i.trend === FLUCTUATING), projected = names(get, (i) => i.projected);
  if (shaky) add("info", `Price moves around: ${shaky}.`);
  if (projected) { points = Math.min(points, -1); notes.unshift({ tone: "bad", text: `Projected: ${projected}. The price was pushed up, so do not trust it.` }); }
  return { label: LABELS[Math.max(-2, Math.min(points, 2)) + 2]!, tone: points > 0 ? "good" : points < 0 ? "bad" : "info", notes };
}
