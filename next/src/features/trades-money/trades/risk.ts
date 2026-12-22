// How risky it is to take the items somebody offers. The item score (thresholds, weights, wording) is RoValra's formula:
// content/core/trade/riskCalculator.js @284a706, https://github.com/NotValra/RoValra, GPL-3.0. Written anew for ROXTRA.
// ROXTRA's own: data that stopped is "unknown", and one score for a whole trade from the viewer's side.
import { robux } from "../money/format";
import { isFresh, type Point } from "../money/market";
import { sidesOf, type TradeDetail } from "../money/sum";

export const RISK_LEVELS = ["No Risk", "Low Risk", "Medium Risk", "High Risk", "Insane Risk"] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];
export const levelOf = (n: number): RiskLevel => RISK_LEVELS[n >= 0.5 ? 4 : n >= 0.35 ? 3 : n >= 0.15 ? 2 : n >= 0.05 ? 1 : 0];

export type Reason = { text: string; type: "good" | "bad" | "info" };
/** `insufficient`: the score says nothing, it is not "safe". */
export type ItemRisk = { level: RiskLevel; score: number; reasons: Reason[]; insufficient: boolean; metrics: Record<string, number | string> };
export type ItemContext = { rap?: number | null; bestPrice?: number | null };

const DAY = 86_400_000;
const at = (p: Point) => Date.parse(p.date);
const mean = (v: readonly number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const spread = (v: readonly number[], m: number) => Math.sqrt(mean(v.map((x) => (x - m) ** 2)));
const unknown = (text: string): ItemRisk => ({ level: "No Risk", score: 0, reasons: [{ text, type: "info" }], insufficient: true, metrics: {} });
const THIN = "Not enough sales history to judge.";

export function calculateItemRisk(points: readonly Point[] | null | undefined, ctx: ItemContext | null = null, volumes: readonly Point[] | null = null, now = Date.now()): ItemRisk {
  const prices = (points ?? []).filter((p) => Number.isFinite(at(p)) && Number.isFinite(p.value)).sort((a, b) => at(a) - at(b));
  if (prices.length < 2) return unknown(THIN);
  if (!isFresh(prices, now)) return unknown("No sales in the last 30 days.");

  // "Recent" is 30 days, and longer when there were days without a sale.
  const month = now - 30 * DAY, active = new Set(prices.filter((p) => at(p) >= month).map((p) => Math.floor(at(p) / DAY))).size;
  const from = month - Math.max(0, 30 - active) * DAY;
  const old = prices.filter((p) => at(p) < from).map((p) => p.value), fresh = prices.filter((p) => at(p) >= from), recent = fresh.map((p) => p.value);
  if (old.length < 5) return unknown(THIN);

  let score = 0;
  const reasons: Reason[] = [], metrics: ItemRisk["metrics"] = {};
  const add = (n: number, text: string) => { score += n; reasons.push({ text, type: n > 0 ? "bad" : "good" }); };
  const oldMean = mean(old), oldSwing = oldMean > 0 ? spread(old, oldMean) / oldMean : 0;
  const best = Math.max(0, ctx?.bestPrice ?? 0), rap = Math.max(0, ctx?.rap ?? 0);
  let stable = mean(recent);
  if (best && best < stable) stable = (stable + best) / 2;
  const dev = spread(recent, stable), swing = stable > 0 ? dev / stable : 0, last3 = mean(recent.slice(-3));
  const pct = stable > 0 ? ((last3 - stable) / stable) * 100 : 0, z = dev > 0 ? (last3 - stable) / dev : 0;
  Object.assign(metrics, { baselineAvg: stable, volatility: swing, trendRatio: stable > 0 ? last3 / stable : 1 });

  // the last three sales against the stable price
  if (pct > 10 && z > 1) {
    const top = fresh.reduce((a, b) => (b.value > a.value ? b : a));
    Object.assign(metrics, { spikePeak: top.value, spikeDate: top.date });
    add(0.4 + (pct > 50 ? 0.2 : 0) + (pct > 100 ? 0.2 : 0), `Recent price spike detected (+${pct.toFixed(0)}% vs total history).`);
  } else if (pct > 10) add(0.2, `Recent price increase (+${pct.toFixed(0)}%) consistent with historical volatility.`);
  else if (pct > 5) add(-0.15, `Gradually increasing price (+${pct.toFixed(0)}%).`);
  else if (pct < -25 && z < -1.5) add(0.3, `Recent price drop detected (${pct.toFixed(0)}% vs 30-day stable).`);
  else if (pct < -1) add(pct < -25 ? 0.15 : 0.1, `Gradually decreasing price (${pct.toFixed(0)}%).`);
  if (oldSwing > 0 && swing > oldSwing * 2.5) add(0.15, "Recent sales are unusually volatile compared to long-term history.");

  // RAP against what people really pay and ask
  const over = stable > 0 ? rap / stable : 0;
  if (over > 1.2 + swing * 1.5) {
    if (best > rap) add(-0.1, "RAP is higher than sales, but the lowest resale validates it."); else add(0.2, "RAP is unusually high compared to recent stable sales price.");
  } else if (over > 1.05) add(-0.15, "RAP is higher than stable price (gradually increasing).");
  if (best && rap) {
    const r = best / rap;
    if (r < 0.75) add(0.3, "Lowest resale is significantly lower than RAP.");
    else if (r < 0.95) add(0.15, "Lowest resale is lower than RAP.");
    else if (r > 1.1) add(-0.2, "Lowest resale is higher than RAP.");
    else if (r > 1.02) add(-0.1, "Lowest resale is slightly higher than RAP.");
  }

  // how many are sold
  if (volumes?.length) {
    const usual = metrics.avgVolume = mean(volumes.map((v) => v.value)), before = volumes.filter((v) => at(v) < from).map((v) => v.value), lately = volumes.filter((v) => at(v) >= from).map((v) => v.value);
    if (volumes.length > 5 && before.length > 3 && lately.length) {
      const b = mean(before), change = mean(lately) - b, p = b > 0 ? (change / b) * 100 : 0, sd = spread(before, b), vz = sd > 0 ? change / sd : 0;
      metrics.volumeRatio = b > 0 ? mean(lately) / b : 1;
      if (p > 100 && vz > 2) add(0.25, `Suspicious increase in sales volume (+${p.toFixed(0)}%).`);
      else if (p < -50 && vz < -1) add(0.15, `Significant drop in sales volume (${p.toFixed(0)}%).`);
    }
    // projection: one day of many expensive sales lifted the RAP
    const base = oldMean > 0 ? oldMean : stable, day = (p: Point) => Math.floor(at(p) / DAY), sold = new Map(volumes.map((v) => [day(v), v.value]));
    if (usual > 0 && base > 0 && rap > base * 1.25 && fresh.some((p) => { const n = sold.get(day(p)) ?? 0; return n > usual * 3 && n > 10 && p.value > base * 1.1; }))
      add(0.5, "Item may be suffering from projection (a burst of high-priced sales pushed the RAP up).");
  }
  if (!reasons.length) reasons.push({ text: "Stable price trend.", type: "good" });
  return { level: levelOf(score), score: Math.max(0, Math.min(score, 1)), reasons, insufficient: false, metrics };
}

export const UNKNOWN_RISK = "Not enough sales data";
export type TradeRisk = {
  score: number; level: RiskLevel | typeof UNKNOWN_RISK;
  /** 0 to 4 for the filter. Unknown counts as 1: it is not "no risk". */
  rank: number;
  /** Most important first. */
  reasons: string[]; scored: number; unscored: number;
};
const LOW_SERIAL = 10;

/** The received items' scores weighted by RAP, plus a little for low serials I give away and for items nobody can judge.
 *  `items`: asset id -> its score; null or missing: it could not be read. */
export function assessTrade(t: TradeDetail, myId: number | null, items: ReadonlyMap<number, ItemRisk | null>, flags: { projected?: (assetId: number) => boolean } = {}): TradeRisk | null {
  const sides = sidesOf(t, myId);
  if (!sides) return null;
  const got = (sides.theirs.userAssets ?? []).map((a) => {
    const rap = Math.max(0, a.recentAveragePrice ?? 0), risk = items.get(a.assetId), projected = !!flags.projected?.(a.assetId);
    return { name: a.name || `#${a.assetId}`, rap, projected, score: projected ? (rap ? 1 : null) : rap && risk && !risk.insufficient ? risk.score : null, bad: risk?.reasons.filter((r) => r.type === "bad").map((r) => r.text) ?? [] };
  });
  const total = got.reduce((n, i) => n + (i.projected && !i.rap ? 0 : i.rap), 0), dark = got.filter((i) => i.score === null), darkRap = dark.reduce((n, i) => n + i.rap, 0);
  const share = (n: number) => `${Math.round((n / total) * 100)}%`, one = dark.length === 1;
  let score = total ? got.reduce((n, i) => n + i.rap * (i.score ?? 0), 0) / total : 0;

  const reasons = got.filter((i) => i.projected).map((i) => `${i.name} is flagged as projected on Rolimons (its RAP looks pushed up artificially), so its price is not reliable.`);
  const known = got.filter((i) => !i.projected && i.score !== null), hot = known.filter((i) => (i.score ?? 0) >= 0.05).sort((a, b) => b.rap * (b.score ?? 0) - a.rap * (a.score ?? 0)).slice(0, 3);
  for (const i of hot) reasons.push(`${i.name} (${robux(i.rap)}, ${share(i.rap)} of what you receive): ${i.bad.join(" ") || "elevated risk."}`);
  if (known.length && !hot.length && !reasons.length) reasons.push("The items you receive have stable prices.");
  if (!got.length) reasons.push("You receive no items, only Robux, so there is no item price risk.");
  if (total && darkRap / total >= 0.5) {
    score += 0.1;
    reasons.push(got.length === 1 ? "The item you receive has too little sales history to judge, so treat its RAP with care." : `${dark.length} of the ${got.length} items you receive (${share(darkRap)} of their RAP) have too little sales history to judge, so treat their RAP with care.`);
  } else if (dark.length) reasons.push(`${dark.length} received item${one ? " has" : "s have"} too little sales history to score and ${one ? "is" : "are"} not counted.`);

  const rare = (sides.mine.userAssets ?? []).filter((a) => a.serialNumber && a.serialNumber > 0 && a.serialNumber <= LOW_SERIAL);
  if (rare.length) {
    score += Math.min(0.3, rare.length * 0.15);
    reasons.push(`You give a low serial (${rare.map((a) => `${a.name || a.assetId} #${a.serialNumber}`).join(", ")}). Low serials often sell above RAP, so RAP may undervalue ${rare.length === 1 ? "it" : "them"}.`);
  }
  score = Math.max(0, Math.min(score, 1));
  const level = levelOf(score), rank = RISK_LEVELS.indexOf(level);
  // when most of the value can't be judged, or an item has no price at all, a low score means "we don't know"
  const blind = got.length > 0 && rank < 2 && (total ? darkRap / total >= 0.5 || dark.some((i) => !i.rap) : true);
  return { score, level: blind ? UNKNOWN_RISK : level, rank: blind ? 1 : rank, reasons, scored: got.length - dark.length, unscored: dark.length };
}
