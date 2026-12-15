// Adapted from RoValra (GPL-3.0) content/core/trade/riskCalculator.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Pure trade risk maths. No DOM, no network. Verified by test/unit/trade.test.mjs.
//
// Two layers:
//  1. calculateItemRisk(): RoValra's per-item score from Roblox resale-data (price + volume points).
//     The formula, thresholds and constants are kept as they are. Changes: it takes `now` (testable),
//     reasons are always {text, type}, the RoValra-only Rolimons branch of calculateItemRisk (projected flag) is applied in
//     assessTrade() from the Rolimons table (Roxtra fetches Rolimons itself; nothing goes through RoValra's API), and RAP / lowest resale price come from
//     Roblox (resale-data recentAveragePrice, catalog lowestResalePrice).
//  2. assessTrade(): Roxtra's own roll-up of item scores into one score for a trade, from the viewer's side.
import { sidesOf, type TradeDetail } from "./trade";

export type RiskLevel = "No Risk" | "Low Risk" | "Medium Risk" | "High Risk" | "Insane Risk";
export const RISK_LEVELS: RiskLevel[] = ["No Risk", "Low Risk", "Medium Risk", "High Risk", "Insane Risk"];
export const RISK_COLORS: Record<RiskLevel, string> = {
  "No Risk": "#00b06f", "Low Risk": "#ffdd15", "Medium Risk": "#ff9100", "High Risk": "#d43f3a", "Insane Risk": "#5a0000",
};
export const riskRank = (l: RiskLevel) => RISK_LEVELS.indexOf(l);
/** Score thresholds (RoValra): >=0.5 insane, >=0.35 high, >=0.15 medium, >=0.05 low. */
export function levelOf(score: number): RiskLevel {
  return score >= 0.5 ? "Insane Risk" : score >= 0.35 ? "High Risk" : score >= 0.15 ? "Medium Risk" : score >= 0.05 ? "Low Risk" : "No Risk";
}

export type DataPoint = { value: number; date: string };
export type Reason = { text: string; type: "good" | "bad" | "info" };
export type ItemRisk = {
  level: RiskLevel; score: number; reasons: Reason[];
  /** true = not enough sales history to judge; the score is 0 but means "unknown", not "safe". */
  insufficient: boolean;
  metrics: Record<string, number | string>;
};
/** Market context for one item. Both come from Roblox: resale-data RAP and catalog lowestResalePrice. */
export type ItemContext = { rap?: number | null; bestPrice?: number | null };

const DAY = 24 * 60 * 60 * 1000;
const t = (d: string) => new Date(d).getTime();
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

const none = (reasons: Reason[], metrics: ItemRisk["metrics"] = {}): ItemRisk =>
  ({ level: "No Risk", score: 0, reasons, insufficient: true, metrics });

/** RoValra's calculateRisk, per item. `now` is injectable for tests. */
export function calculateItemRisk(
  prices: DataPoint[] | null | undefined, ctx: ItemContext | null = null, volumes: DataPoint[] | null | undefined = null, now = Date.now(),
): ItemRisk {
  const reasons: Reason[] = [];
  const metrics: ItemRisk["metrics"] = {};
  if (!prices || prices.length < 2) return none([{ text: "Not enough sales history to judge.", type: "info" }]);

  const sorted = prices.slice().sort((a, b) => t(a.date) - t(b.date));
  let threshold = now - 30 * DAY;
  const days = new Set<number>();
  for (let i = sorted.length - 1; i >= 0; i--) {
    const ts = t(sorted[i].date);
    if (ts < threshold) break;
    days.add(Math.floor(ts / DAY));
  }
  const missedDays = Math.max(0, 30 - days.size);
  if (missedDays > 0) threshold = now - (30 * DAY + missedDays * DAY);

  const baseline: number[] = [], recent: number[] = [];
  let maxRecent: DataPoint | null = null;
  for (const p of sorted) {
    if (t(p.date) >= threshold) { recent.push(p.value); if (!maxRecent || p.value > maxRecent.value) maxRecent = p; }
    else baseline.push(p.value);
  }
  if (baseline.length < 5) return none([{ text: "Not enough sales history to judge.", type: "info" }]);

  // Long-run volatility (coefficient of variation of everything before the last 30 days).
  const histAvg = sum(baseline) / baseline.length;
  const histStd = Math.sqrt(sum(baseline.map((v) => (v - histAvg) ** 2)) / baseline.length);
  const historyVol = histAvg > 0 ? histStd / histAvg : 0;

  if (recent.length === 0) return none([{ text: "No sales in the last 30 days.", type: "info" }], { avgVolume: 0 });

  let stableAvg = sum(recent) / recent.length;
  if (ctx && ctx.bestPrice && ctx.bestPrice > 0 && ctx.bestPrice < stableAvg) stableAvg = (stableAvg + ctx.bestPrice) / 2;
  metrics.baselineAvg = stableAvg;

  const stableStd = Math.sqrt(sum(recent.map((v) => (v - stableAvg) ** 2)) / recent.length);
  const volatility = stableAvg > 0 ? stableStd / stableAvg : 0;
  metrics.volatility = volatility;

  // "Current" = mean of the last 3 recent sales, against the 30-day stable price.
  const latest = recent.slice(-3);
  const current = sum(latest) / latest.length;
  const diff = current - stableAvg;
  const pct = (diff / stableAvg) * 100;
  const z = stableStd > 0 ? diff / stableStd : 0;
  metrics.trendRatio = stableAvg > 0 ? current / stableAvg : 1;

  let score = 0;
  const bad = (text: string) => reasons.push({ text, type: "bad" });
  const good = (text: string) => reasons.push({ text, type: "good" });

  if (pct > 10) {
    if (z > 1.0) {
      score += 0.4;
      bad(`Recent price spike detected (+${pct.toFixed(0)}% vs total history).`);
      if (maxRecent) { metrics.spikePeak = maxRecent.value; metrics.spikeDate = maxRecent.date; }
      if (pct > 50) score += 0.2;
      if (pct > 100) score += 0.2;
    } else {
      score += 0.2;
      bad(`Recent price increase (+${pct.toFixed(0)}%) consistent with historical volatility.`);
    }
  } else if (pct > 5) {
    score -= 0.15;
    good(`Gradually increasing price (+${pct.toFixed(0)}%).`);
  } else if (pct < -25) {
    if (z < -1.5) { score += 0.3; bad(`Recent price drop detected (${pct.toFixed(0)}% vs 30-day stable).`); }
    else { score += 0.15; bad(`Gradually decreasing price (${pct.toFixed(0)}%).`); }
  } else if (pct < -1) {
    score += 0.1;
    bad(`Gradually decreasing price (${pct.toFixed(0)}%).`);
  }

  if (historyVol > 0 && volatility > historyVol * 2.5) {
    score += 0.15;
    bad("Recent sales are unusually volatile compared to long-term history.");
  }

  // RAP sanity checks (RAP and lowest listing, both from Roblox).
  const rap = ctx?.rap && ctx.rap > 0 ? ctx.rap : 0;
  const best = ctx?.bestPrice && ctx.bestPrice > 0 ? ctx.bestPrice : 0;
  if (rap > 0 && stableAvg > 0 && rap > stableAvg) {
    const ratio = rap / stableAvg;
    if (ratio > 1.2 + volatility * 1.5) {
      if (best > rap) { score -= 0.1; good("RAP is higher than sales, but the lowest listing validates it."); }
      else { score += 0.2; bad("RAP is unusually high compared to recent stable sales price."); }
    } else if (ratio > 1.05) {
      score -= 0.15;
      good("RAP is higher than stable price (gradually increasing).");
    }
  }
  if (best > 0 && rap > 0) {
    const ratio = best / rap;
    if (ratio < 0.75) { score += 0.3; bad("Lowest listing is significantly lower than RAP."); }
    else if (ratio < 0.95) { score += 0.15; bad("Lowest listing is lower than RAP."); }
    else if (ratio > 1.1) { score -= 0.2; good("Lowest listing is higher than RAP."); }
    else if (ratio > 1.02) { score -= 0.1; good("Lowest listing is slightly higher than RAP."); }
  }

  // Sales volume: abnormal spikes and drying-up liquidity.
  if (volumes && volumes.length > 0) {
    const avgVolume = sum(volumes.map((p) => p.value)) / volumes.length;
    metrics.avgVolume = avgVolume;
    if (volumes.length > 5) {
      const sv = volumes.slice().sort((a, b) => t(a.date) - t(b.date));
      const vBase: number[] = [], vRecent: number[] = [];
      for (const p of sv) (t(p.date) >= threshold ? vRecent : vBase).push(p.value);
      if (vBase.length > 3 && vRecent.length > 0) {
        const baseAvg = sum(vBase) / vBase.length, recAvg = sum(vRecent) / vRecent.length;
        const vDiff = recAvg - baseAvg;
        const vPct = baseAvg > 0 ? (vDiff / baseAvg) * 100 : 0;
        const baseStd = Math.sqrt(sum(vBase.map((v) => (v - baseAvg) ** 2)) / vBase.length);
        const vZ = baseStd > 0 ? vDiff / baseStd : 0;
        metrics.volumeRatio = baseAvg > 0 ? recAvg / baseAvg : 1;
        if (vPct > 100 && vZ > 2.0) { score += 0.25; bad(`Suspicious increase in sales volume (+${vPct.toFixed(0)}%).`); }
        else if (vPct < -50 && vZ < -1.0) { score += 0.15; bad(`Significant drop in sales volume (${vPct.toFixed(0)}%).`); }
      }
    }

    // Projection: RAP inflated by one burst of unusually heavy, unusually expensive sales.
    const projBase = histAvg > 0 ? histAvg : stableAvg;
    if (avgVolume > 0 && stableAvg > 0 && projBase > 0 && rap > projBase * 1.25) {
      const volByDay = new Map<string, number>();
      for (const v of volumes) volByDay.set(new Date(v.date).toDateString(), v.value);
      for (const p of sorted) {
        if (t(p.date) < threshold) continue;
        const vol = volByDay.get(new Date(p.date).toDateString()) || 0;
        if (vol > avgVolume * 3 && vol > 10 && p.value > projBase * 1.1) {
          score += 0.5;
          bad("Item may be suffering from projection (a burst of high-priced sales pushed the RAP up).");
          break;
        }
      }
    }
  }

  if (reasons.length === 0 && score === 0) good("Stable price trend.");
  return { level: levelOf(score), score: Math.max(0, Math.min(score, 1)), reasons, insufficient: false, metrics };
}

// ── Whole-trade roll-up (Roxtra) ─────────────────────────────────────────────
/** Serials up to this are "low serial" collectibles that often sell above RAP. */
export const LOW_SERIAL_MAX = 10;
/** Added per low-serial item the viewer gives away (RAP prices it as an ordinary copy), capped at SERIAL_CAP. */
export const SERIAL_PENALTY = 0.15;
export const SERIAL_CAP = 0.3;
/** Added when at least this share of the received RAP belongs to items with too little history to score. */
export const UNSCORED_SHARE = 0.5;
export const UNSCORED_PENALTY = 0.1;

/** Extra, optional knowledge about the items in a trade (from Rolimons). */
export type TradeFlags = { projected?: (assetId: number) => boolean };

export type TradeRisk = {
  score: number; level: RiskLevel; rank: number;
  /** Plain-language reasons, most important first. */
  reasons: string[];
  /** Received items with a real score / without enough data. */
  scored: number; unscored: number;
};

const R = (n: number) => `R$ ${Math.round(n).toLocaleString()}`;

/**
 * Risk of taking on what the viewer receives. Per-item scores of the received items are weighted by RAP
 * (a risky R$ 100 item in a R$ 10,000 trade barely moves it), then two own adjustments are added:
 * giving away a low serial (RAP undervalues it) and receiving mostly items too thin to score.
 * `items` maps assetId -> its ItemRisk (null/missing = sales history could not be loaded).
 * Robux received is cash: no risk. null when the viewer's side cannot be told.
 */
export function assessTrade(t: TradeDetail, myId: number | null, items: Map<number, ItemRisk | null>, flags?: TradeFlags): TradeRisk | null {
  const sides = sidesOf(t, myId);
  if (!sides) return null;
  const recv = sides.theirs.userAssets ?? [];
  let total = 0, weighted = 0, unscoredRap = 0, scored = 0, unscored = 0;
  const contrib: { name: string; rap: number; score: number; bad: string[] }[] = [];
  const projected: string[] = [];
  for (const a of recv) {
    const rap = typeof a.recentAveragePrice === "number" && a.recentAveragePrice > 0 ? a.recentAveragePrice : 0;
    if (flags?.projected?.(a.assetId)) {
      // Rolimons says this item's RAP was pushed up by trades made to inflate it: as RoValra does, the item counts as the worst score.
      projected.push(a.name || `#${a.assetId}`);
      if (rap > 0) { scored++; total += rap; weighted += rap; } else { unscored++; }
      continue;
    }
    const risk = items.get(a.assetId);
    if (rap <= 0 || !risk || risk.insufficient) { unscored++; unscoredRap += rap; total += rap; continue; }
    scored++; total += rap; weighted += rap * risk.score;
    contrib.push({ name: a.name || `#${a.assetId}`, rap, score: risk.score, bad: risk.reasons.filter((r) => r.type === "bad").map((r) => r.text) });
  }
  const avg = total > 0 ? weighted / total : 0;

  const reasons: string[] = [];
  for (const name of projected) reasons.push(`${name} is flagged as projected on Rolimons (its RAP looks pushed up artificially), so its price is not reliable.`);
  const hot = contrib.filter((c) => c.score >= 0.05).sort((x, y) => y.rap * y.score - x.rap * x.score).slice(0, 3);
  for (const c of hot) reasons.push(`${c.name} (${R(c.rap)}, ${Math.round((c.rap / total) * 100)}% of what you receive): ${c.bad.join(" ") || "elevated risk."}`);
  if (!hot.length && scored && !projected.length) reasons.push("The items you receive have stable prices.");
  if (!recv.length) reasons.push("You receive no items, only Robux, so there is no item price risk.");

  let score = avg;
  if (total > 0 && unscoredRap / total >= UNSCORED_SHARE) {
    score += UNSCORED_PENALTY;
    reasons.push(`${unscored} of the ${recv.length} items you receive (${Math.round((unscoredRap / total) * 100)}% of their RAP) have too little sales history to judge, so treat their RAP with care.`);
  } else if (unscored) {
    reasons.push(`${unscored} received item${unscored === 1 ? " has" : "s have"} too little sales history to score and ${unscored === 1 ? "is" : "are"} not counted.`);
  }
  const lows = (sides.mine.userAssets ?? []).filter((a) => typeof a.serialNumber === "number" && a.serialNumber > 0 && a.serialNumber <= LOW_SERIAL_MAX);
  if (lows.length) {
    score += Math.min(SERIAL_CAP, lows.length * SERIAL_PENALTY);
    reasons.push(`You give a low serial (${lows.map((a) => `${a.name || a.assetId} #${a.serialNumber}`).join(", ")}). Low serials often sell above RAP, so RAP may undervalue ${lows.length === 1 ? "it" : "them"}.`);
  }
  score = Math.max(0, Math.min(score, 1));
  const level = levelOf(score);
  return { score, level, rank: riskRank(level), reasons, scored, unscored };
}
