// "With demand and trend" (trades.check): the value result of a trade, adjusted by Rolimons demand and trend. Pure, no requests.
// The points and limits are ROXTRA's own, so the reasons are always shown next to the result.
import { DEMAND_LABELS } from "./rolimons";
import type { Outcome } from "./tradeNative";

export type CheckItem = { name: string; worth: number; demand: number | null; trend: number | null; projected: boolean };
export type CheckNote = { text: string; tone: "good" | "bad" | "info" };
export type TradeCheck = { label: "Good trade" | "Leaning good" | "Even" | "Leaning bad" | "Bad trade"; tone: "good" | "bad" | "even"; notes: CheckNote[] };

/** Rolimons trend index (TREND_LABELS): Lowering, Unstable, Stable, Raising, Fluctuating. */
const LOWERING = 0, UNSTABLE = 1, RAISING = 3, FLUCTUATING = 4;
/** Demand levels apart (of 0..4) before one side counts as better. */
export const DEMAND_STEP = 0.75;
/** Share of a side's worth that must be moving before the trend counts. */
export const TREND_SHARE = 0.4;

/** Average demand weighted by worth; null when less than half of the worth has a demand rating. */
export function sideDemand(items: CheckItem[]): number | null {
  let all = 0, rated = 0, sum = 0;
  for (const i of items) { const w = Math.max(0, i.worth); all += w; if (i.demand !== null) { rated += w; sum += w * i.demand; } }
  return all > 0 && rated >= all / 2 ? sum / rated : null;
}
const share = (items: CheckItem[], trends: number[]) => {
  const all = items.reduce((n, i) => n + Math.max(0, i.worth), 0);
  return all > 0 ? items.reduce((n, i) => n + (i.trend !== null && trends.includes(i.trend) ? Math.max(0, i.worth) : 0), 0) / all : 0;
};
const names = (items: CheckItem[], ok: (i: CheckItem) => boolean) => [...new Set(items.filter(ok).map((i) => i.name))].slice(0, 3).join(", ");
const word = (d: number) => DEMAND_LABELS[Math.round(d)];

/** null when a price is missing: no verdict is better than a wrong one. */
export function checkTrade(o: Outcome, give: CheckItem[], get: CheckItem[]): TradeCheck | null {
  if (o.verdict === "unknown" || (!give.length && !get.length)) return null;
  const notes: CheckNote[] = [];
  let points = o.verdict === "win" ? 2 : o.verdict === "loss" ? -2 : 0;

  const dg = sideDemand(give), dr = sideDemand(get);
  if (dg !== null && dr !== null) {
    const d = dr - dg;
    if (Math.abs(d) >= DEMAND_STEP) {
      points += Math.sign(d);
      notes.push(d > 0 ? { tone: "good", text: `You get better demand (${word(dg)} to ${word(dr)}), so it is easier to trade on.` }
        : { tone: "bad", text: `You get worse demand (${word(dg)} to ${word(dr)}), so it is harder to trade on.` });
    } else notes.push({ tone: "info", text: `Demand is about the same (${word(dg)} and ${word(dr)}).` });
  } else if (give.length && get.length) notes.push({ tone: "info", text: "Not enough demand ratings to compare." });

  // what you receive matters most; giving away something that rises (or falls) counts the other way
  const down = share(get, [LOWERING]) >= TREND_SHARE, up = share(get, [RAISING]) >= TREND_SHARE;
  const upG = share(give, [RAISING]) >= TREND_SHARE, downG = share(give, [LOWERING]) >= TREND_SHARE;
  const trend = Math.sign((up ? 1 : 0) - (down ? 1 : 0) - (upG ? 1 : 0) + (downG ? 1 : 0));
  points += trend;
  if (down) notes.push({ tone: "bad", text: `Going down: ${names(get, (i) => i.trend === LOWERING)}.` });
  if (up) notes.push({ tone: "good", text: `Going up: ${names(get, (i) => i.trend === RAISING)}.` });
  if (upG) notes.push({ tone: "bad", text: `You give away something that is going up: ${names(give, (i) => i.trend === RAISING)}.` });
  if (downG) notes.push({ tone: "good", text: `You give away something that is going down: ${names(give, (i) => i.trend === LOWERING)}.` });
  const shaky = names(get, (i) => i.trend === UNSTABLE || i.trend === FLUCTUATING);
  if (shaky) notes.push({ tone: "info", text: `Price moves around: ${shaky}.` });

  const proj = names(get, (i) => i.projected);
  if (proj) { points = Math.min(points, -1); notes.unshift({ tone: "bad", text: `Projected: ${proj}. The price was pushed up, so do not trust it.` }); }

  const label = points >= 2 ? "Good trade" : points === 1 ? "Leaning good" : points === 0 ? "Even" : points === -1 ? "Leaning bad" : "Bad trade";
  return { label, tone: points > 0 ? "good" : points < 0 ? "bad" : "even", notes };
}
