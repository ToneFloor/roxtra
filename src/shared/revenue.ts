// Revenue analytics: pure maths (no DOM, no network), unit-tested in test/unit/revenue.test.mjs.
// Input rows come from transaction-records (shared/transactions.ts normalise); summaries from the community revenue summary
// (economy v1 groups revenue/summary) or the user's transaction-totals. UI: shared/revenueView.ts.
import { csvCell, dayKey, type Tx } from "./transactions";

export const DAY = 86_400_000;
export type Grain = "day" | "week";

/** Midnight that starts the day holding `ms` (local time, or UTC). */
export function startOfDay(ms: number, utc = false): number {
  const d = new Date(ms);
  return utc ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) : new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}
/** Midnight of the Monday that starts the week holding `ms`. */
export function startOfWeek(ms: number, utc = false): number {
  const s = startOfDay(ms, utc);
  const wd = utc ? new Date(s).getUTCDay() : new Date(s).getDay();
  const back = (wd + 6) % 7; // Monday = 0
  // step back by calendar days (not 24 h blocks) so a daylight-saving change cannot land on 23:00
  const d = new Date(s);
  if (utc) d.setUTCDate(d.getUTCDate() - back); else d.setDate(d.getDate() - back);
  return d.getTime();
}
const nextStart = (ms: number, grain: Grain, utc: boolean) => {
  const d = new Date(ms);
  const n = grain === "day" ? 1 : 7;
  if (utc) d.setUTCDate(d.getUTCDate() + n); else d.setDate(d.getDate() + n);
  return d.getTime();
};

export type Point = { key: string; start: number; total: number; count: number; pending: number };

/** One bucket per day or week from `from` up to `to` (both ms; the bucket holding `to` is included), gaps filled with 0.
 *  `total` = signed Robux, `pending` = the part of `total` still pending. Rows outside the range are ignored. */
export function buckets(txs: Tx[], o: { from: number; to: number; grain: Grain; utc?: boolean; max?: number }): Point[] {
  const utc = !!o.utc;
  const first = o.grain === "day" ? startOfDay(o.from, utc) : startOfWeek(o.from, utc);
  const out: Point[] = [];
  const at = new Map<number, Point>();
  for (let s = first, i = 0; s <= o.to && i < (o.max ?? 400); s = nextStart(s, o.grain, utc), i++) {
    const p = { key: dayKey(s, utc), start: s, total: 0, count: 0, pending: 0 };
    out.push(p); at.set(s, p);
  }
  for (const t of txs) {
    if (t.at < o.from || t.at > o.to) continue;
    const p = at.get(o.grain === "day" ? startOfDay(t.at, utc) : startOfWeek(t.at, utc));
    if (!p) continue;
    p.total += t.amount; p.count++;
    if (t.pending) p.pending += t.amount;
  }
  return out;
}

export type Window = { total: number; count: number; pending: number; avg: number };
const sum = (txs: Tx[], from: number, to: number): Window => {
  let total = 0, count = 0, pending = 0;
  for (const t of txs) if (t.at >= from && t.at < to) { total += t.amount; count++; if (t.pending) pending += t.amount; }
  return { total, count, pending, avg: count ? total / count : 0 };
};
/** Last `days` days vs the `days` before them. `change` is the relative change of the total (null when the previous window is 0).
 *  `complete` says whether the loaded rows reach back far enough for the previous window to be exact. */
export function compare(txs: Tx[], now: number, days: number, oldestLoaded: number | null, reachedEnd: boolean):
  { cur: Window; prev: Window; change: number | null; complete: boolean } {
  const a = now - days * DAY, b = now - 2 * days * DAY;
  const cur = sum(txs, a, now + 1), prev = sum(txs, b, a);
  const complete = reachedEnd || (oldestLoaded != null && oldestLoaded <= b);
  return { cur, prev, change: prev.total ? (cur.total - prev.total) / Math.abs(prev.total) : null, complete };
}

export type TopItem = { key: string; id: number | null; name: string; type: string; count: number; total: number; share: number };
/** Best sellers: rows grouped by item id (else name), biggest Robux first. `share` = part of the grouped total (0..1). */
export function topItems(txs: Tx[], n = 10): TopItem[] {
  const m = new Map<string, TopItem>();
  let all = 0;
  for (const t of txs) {
    const key = t.itemId != null ? `#${t.itemId}` : t.name ? `n:${t.name}` : "?";
    let it = m.get(key);
    if (!it) m.set(key, (it = { key, id: t.itemId, name: t.name || (t.itemId != null ? `Item ${t.itemId}` : "(unknown)"), type: itemKind(t.itemType), count: 0, total: 0, share: 0 }));
    it.count++; it.total += t.amount; all += t.amount;
  }
  const list = [...m.values()];
  for (const it of list) it.share = all ? it.total / all : 0;
  return list.sort((a, b) => b.total - a.total || b.count - a.count || a.name.localeCompare(b.name)).slice(0, n);
}
const KINDS: Record<string, string> = { Asset: "Item", GamePass: "Game pass", DeveloperProduct: "Developer product", PrivateServer: "Private server", Bundle: "Bundle", Subscription: "Subscription" };
/** "GamePass" -> "Game pass"; unknown values are split at capitals. */
export const itemKind = (t: string) => KINDS[t] ?? t.replace(/([a-z])([A-Z])/g, "$1 $2");

export type Line = { key: string; label: string; value: number; share: number };
/** Category lines with their share of the biggest absolute total (for bar lengths) and sorted biggest first. */
export function shares(lines: { key: string; label: string; value: number }[]): Line[] {
  const max = Math.max(0, ...lines.map((l) => Math.abs(l.value)));
  return lines.filter((l) => l.value !== 0).map((l) => ({ ...l, share: max ? Math.abs(l.value) / max : 0 }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value) || a.label.localeCompare(b.label));
}

/** transaction-totals keys that are money coming IN (user revenue categories), with their labels. */
export const USER_INCOME: Record<string, string> = {
  salesTotal: "Sales of goods", affiliateSalesTotal: "Affiliate sales", affiliatePayoutTotal: "Audience expansion rewards", groupPayoutsTotal: "Community payouts",
  premiumPayoutsTotal: "Engagement payouts", groupPremiumPayoutsTotal: "Community engagement payouts", adsRevsharePayoutsTotal: "Immersive ads",
  groupAdsRevsharePayoutsTotal: "Community immersive ads", subscriptionsRevshareTotal: "Subscriptions", groupSubscriptionsRevshareTotal: "Community subscriptions",
  publishingAdvanceRebatesTotal: "Publishing advance rebates", licensingPaymentTotal: "Licensing payments", privateServerEngagementPayoutsTotal: "Private server engagement",
  incomingRobuxTransferTotal: "Incoming transfers", premiumStipendsTotal: "Robux stipends", currencyPurchasesTotal: "Bought Robux", tradeSystemEarningsTotal: "Trades",
  csAdjustmentTotal: "Roblox adjustments",
};
/** User totals -> income lines (positive values only, known income keys only). */
export function userIncomeLines(t: unknown): { key: string; label: string; value: number }[] {
  if (!t || typeof t !== "object") return [];
  const out: { key: string; label: string; value: number }[] = [];
  for (const [k, label] of Object.entries(USER_INCOME)) {
    const v = (t as Record<string, unknown>)[k];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) out.push({ key: k, label, value: v });
  }
  return out;
}

/** Nice axis maximum (1, 2, 2.5, 5 x 10^n) at or above `v`. */
export function niceMax(v: number): number {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

/** How far back to load: the compare window needs twice the chart range. */
export const loadFrom = (now: number, days: number) => now - 2 * days * DAY;

// ── CSV ──
const rowsCsv = (head: string[], rows: (string | number | boolean | null)[][]) => [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
export const bucketsCsv = (ps: Point[], grain: Grain) =>
  rowsCsv([grain === "day" ? "Day" : "Week starting", "Robux", "Pending Robux", "Transactions"], ps.map((p) => [p.key, p.total, p.pending, p.count]));
export const itemsCsv = (items: TopItem[]) =>
  rowsCsv(["Item ID", "Name", "Type", "Sales", "Robux", "Share"], items.map((i) => [i.id, i.name, i.type, i.count, i.total, Math.round(i.share * 10000) / 10000]));
export const linesCsv = (lines: { label: string; value: number }[]) => rowsCsv(["Category", "Robux"], lines.map((l) => [l.label, l.value]));
