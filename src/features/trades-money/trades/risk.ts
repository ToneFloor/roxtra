// How risky it is to take the items somebody offers. Data that stopped is "unknown", and one score for a whole trade from the viewer's side.
import { many, robux } from "../../../core/format";
import { isFresh, type Point } from "../money/market";
import { sidesOf, type TradeDetail } from "../money/sum";

export const RISK_LEVELS = ["Calm", "Slight", "Raised", "High", "Extreme"] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];
/** Where the second to the fifth level start. One mild sign alone leaves "Calm"; "Extreme" takes two strong signs, or the one that hardly ever is an accident. */
const BORDERS = [0.15, 0.35, 0.55, 0.75] as const;
export const levelOf = (score: number): RiskLevel => RISK_LEVELS[BORDERS.filter((b) => score >= b).length]!;

export type Reason = { text: string; type: "good" | "bad" | "info" };
/** `insufficient`: the score says nothing, it is not "safe". */
export type ItemRisk = { level: RiskLevel; score: number; reasons: Reason[]; insufficient: boolean };
export type ItemContext = { rap?: number | null; bestPrice?: number | null };

const DAY = 86_400_000;
const at = (p: Point) => Date.parse(p.date);
const unknown = (text: string): ItemRisk => ({ level: RISK_LEVELS[0], score: 0, reasons: [{ text, type: "info" }], insufficient: true });
const THIN = "Not enough sales history to judge.";

/** Few and wild prices: the middle one and the typical distance from it, which one odd sale can't move. */
const middle = (v: readonly number[]): number => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
/** Typical distance from the middle, as a part of it; 1.5 makes it about a standard deviation. */
const swingOf = (v: readonly number[]): number => { const m = middle(v); return (1.5 * middle(v.map((x) => Math.abs(x - m)))) / m; };
/** `low` when a sign just shows, up to `high` when it is `full`. */
const grade = (x: number, from: number, full: number, low: number, high: number): number => low + (high - low) * Math.max(0, Math.min(1, (x - from) / (full - from)));
const pct = (n: number): string => `${Math.round(Math.abs(n) * 100)}%`;

const RECENT = 14, QUIET = 30; // days that count as "now"; the longer one for an item that sold on fewer than five days in two weeks
const OLDER = 5, YEAR = 365;   // days with a sale needed to know the usual price, and how old they may be: prices of two years ago say nothing
const LAST = 3;                // sales days that make today's price: one odd sale can't, three can

export function calculateItemRisk(points: readonly Point[] | null | undefined, ctx: ItemContext | null = null, volumes: readonly Point[] | null = null, now = Date.now()): ItemRisk {
  const prices = (points ?? []).filter((p) => Number.isFinite(at(p)) && Number.isFinite(p.value) && p.value > 0).sort((a, b) => at(a) - at(b));
  if (prices.length < 2) return unknown(THIN);
  if (!isFresh(prices, now)) return unknown("No sales in the last 30 days.");

  const within = (l: readonly Point[], from: number, to: number) => l.filter((p) => at(p) > now - from * DAY && at(p) <= now - to * DAY);
  const days = within(prices, RECENT, -1).length < 5 ? QUIET : RECENT, recent = within(prices, days, -1).map((p) => p.value), older = within(prices, YEAR, days).map((p) => p.value);
  if (older.length < OLDER || !recent.length) return unknown(THIN);

  const usual = middle(older), paid = middle(recent), change = middle(recent.slice(-LAST)) / usual - 1, swing = swingOf(older), limit = Math.max(0.2, 3 * swing);
  const rap = ctx?.rap && ctx.rap > 0 ? ctx.rap : null, best = ctx?.bestPrice && ctx.bestPrice > 0 ? ctx.bestPrice : null, signs: (Reason & { weight: number })[] = [];
  const bad = (weight: number, text: string) => { signs.push({ weight, text, type: "bad" }); }, good = (text: string) => { signs.push({ weight: -0.05, text, type: "good" }); }; // a good sign is only a hint

  // many dear sales within days: the way a RAP is pushed up. Six weeks back, because RAP forgets slowly
  const sold = (volumes ?? []).filter((p) => Number.isFinite(at(p)) && Number.isFinite(p.value) && p.value >= 0), day = (p: Point) => Math.floor(at(p) / DAY), on = new Map(prices.map((p) => [day(p), p.value]));
  const sum = (l: readonly Point[]) => l.reduce((n, p) => n + p.value, 0), first = Math.min(...sold.map(at)), all = sum(sold), span = Math.max(1, (now - first) / DAY);
  const burst = within(sold, 45, -1).some((p) => p.value >= Math.max(5, (4 * (all - p.value)) / span) && (on.get(day(p)) ?? 0) >= 1.3 * usual), pushed = burst && rap !== null && rap >= 1.3 * usual;
  if (pushed) bad(0.9, `Many sales at a high price within days lifted its RAP to ${pct(rap / usual - 1)} above the usual price.`); // on purpose, nearly always: enough alone, whatever looks good beside it
  else if (burst) bad(0.2, "Many copies sold at a high price within days."); // hype, or a push that RAP doesn't show yet

  const wild = recent.length >= 5 && swingOf(recent) > Math.max(0.1, 2.5 * swing);
  if (change > limit) bad(grade(change, limit, limit + 0.8, 0.25, 0.5), `The last sales are ${pct(change)} above the usual price.`); // you pay the peak, and peaks fall back
  else if (change < -limit) bad(grade(-change, limit, limit + 0.8, 0.15, 0.3), `The last sales are ${pct(change)} below the usual price.`); // may fall on, but the low price is already counted
  else if (!wild && change > 0.03 && change <= 0.2) good(`Its price rises gently, ${pct(change)} above the usual price.`);
  if (wild) bad(0.15, `Its price moves far more than before, by about ${pct(swingOf(recent))} a sale.`); // nobody knows its price now

  const over = rap ? rap / paid - 1 : 0, under = rap && best ? 1 - best / rap : null;
  if (over > 0.15) bad(grade(over, 0.15, 0.65, 0.2, 0.5), `Its RAP is ${pct(over)} above what people really pay.`); // that part of the RAP is lost the moment you own it
  if (under !== null && under > 0.1) bad(grade(under, 0.1, 0.5, 0.1, 0.3), `The lowest resale is ${pct(under)} below its RAP.`); // anybody can have it for less; one seller in a hurry is possible, so less than real sales
  else if (under !== null && under <= 0) good("The lowest resale is not below its RAP.");

  const lately = sum(within(sold, days, -1)), before = sum(within(sold, YEAR, days)), length = Math.min(YEAR, span) - days, pace = lately && before >= 5 && length >= days ? lately / days / (before / length) - 1 : 0;
  if (pace < -0.6) bad(0.15, `It sells ${pct(pace)} less often than before.`); // harder to get rid of
  else if (pace > 2 && !burst) bad(0.1, `It sells ${pct(pace)} more often than before.`); // interest that came fast can go fast

  signs.sort((a, b) => b.weight - a.weight);
  const score = Math.max(0, Math.min(1, signs.reduce((n, s) => n + s.weight, 0)));
  const reasons = signs.length ? signs.map(({ text, type }): Reason => ({ text, type })) : [{ text: "Its price is steady.", type: "good" } as const];
  return { level: levelOf(score), score, reasons, insufficient: false };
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
const SECOND_LEVEL = BORDERS[0];
/** One alone must be a warning: what a low serial is worth above RAP is in no number we have. */
const SERIAL_EXTRA = BORDERS[1];

/** The received items' scores weighted by RAP, plus a little for low serials I give away and for items nobody can judge.
 *  `items`: asset id -> its score; null or missing: it could not be read. */
export function assessTrade(t: TradeDetail, myId: number | null, items: ReadonlyMap<number, ItemRisk | null>, flags: { projected?: (assetId: number) => boolean } = {}): TradeRisk | null {
  const sides = sidesOf(t, myId);
  if (!sides) return null;
  const bundles = sides.theirs.bundles.length, got = [...(sides.theirs.userAssets ?? []).map((a) => {
    const rap = Math.max(0, a.recentAveragePrice ?? 0), risk = items.get(a.assetId), projected = !!flags.projected?.(a.assetId);
    return { name: a.name || `#${a.assetId}`, rap, projected, score: projected ? (rap ? 1 : null) : rap && risk && !risk.insufficient ? risk.score : null, bad: risk?.reasons.filter((r) => r.type === "bad").map((r) => r.text) ?? [], bundle: false };
  }), ...sides.theirs.bundles.map((b) => ({ name: b.name, rap: Math.max(0, b.recentAveragePrice ?? 0), projected: false, score: null, bad: [], bundle: true }))];
  const total = got.reduce((n, i) => n + (i.projected && !i.rap ? 0 : i.rap), 0), dark = got.filter((i) => i.score === null), few = dark.filter((i) => !i.bundle), rapOf = (l: typeof got) => l.reduce((n, i) => n + i.rap, 0), heavy = total > 0 && rapOf(dark) / total >= 0.5;
  const share = (n: number) => `${Math.round((n / total) * 100)}%`, one = few.length === 1;
  let score = total ? got.reduce((n, i) => n + i.rap * (i.score ?? 0), 0) / total : 0;

  const reasons = got.filter((i) => i.projected).map((i) => `${i.name} is flagged as projected on Rolimons (its RAP looks pushed up artificially), so its price is not reliable.`);
  const known = got.filter((i) => !i.projected && i.score !== null), hot = known.filter((i) => (i.score ?? 0) >= SECOND_LEVEL).sort((a, b) => b.rap * (b.score ?? 0) - a.rap * (a.score ?? 0)).slice(0, 3);
  for (const i of hot) reasons.push(`${i.name} (${robux(i.rap)}, ${share(i.rap)} of what you receive): ${i.bad.join(" ") || "elevated risk."}`);
  if (known.length && !hot.length && !reasons.length) reasons.push(dark.length ? "The items that could be scored have stable prices." : "The items you receive have stable prices.");
  if (!got.length) reasons.push("Their side shows no items, so there is nothing to score.");
  if (heavy) score += 0.1;
  if (few.length && heavy) {
    reasons.push(got.length === 1 ? "The item you receive has too little sales history to judge, so treat its RAP with care." : `${few.length} of the ${got.length} items you receive (${share(rapOf(few))} of their RAP) have too little sales history to judge, so treat their RAP with care.`);
  } else if (few.length) reasons.push(`${few.length} received item${one ? " has" : "s have"} too little sales history to score and ${one ? "is" : "are"} not counted.`);
  if (bundles) reasons.push(`${many(bundles, "bundle")} you receive can't be scored and ${bundles === 1 ? "is" : "are"} not counted.`);

  const rare = [...(sides.mine.userAssets ?? []), ...sides.mine.bundles].filter((a) => a.serialNumber && a.serialNumber > 0 && a.serialNumber <= LOW_SERIAL);
  if (rare.length) {
    score += SERIAL_EXTRA * Math.min(2, rare.length);
    reasons.push(`You give a low serial (${rare.map((a) => `${a.name || "an item"} #${a.serialNumber}`).join(", ")}). Low serials often sell above RAP, so RAP may undervalue ${rare.length === 1 ? "it" : "them"}.`);
  }
  score = Math.max(0, Math.min(score, 1));
  const level = levelOf(score), rank = RISK_LEVELS.indexOf(level);
  // when most of the value can't be judged, or an item has no price at all, a low score means "we don't know"
  const blind = rank < 2 && (total ? heavy || dark.some((i) => !i.rap) : true);
  return { score, level: blind ? UNKNOWN_RISK : level, rank: blind ? 1 : rank, reasons, scored: got.length - dark.length, unscored: dark.length };
}
