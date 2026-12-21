// Revenue maths: days and weeks, this period against the one before, best sellers, categories. No DOM, no requests.
import { csv, dayKey } from "../money/csv";
import type { Tx } from "./parse";

export const DAY = 86_400_000;
export type Grain = "day" | "week";

export function startOfDay(ms: number, utc = false): number {
  const d = new Date(ms);
  return utc ? d.setUTCHours(0, 0, 0, 0) : d.setHours(0, 0, 0, 0);
}
/** Calendar days, not blocks of 24 hours: a clock change must not land on 23:00. */
function addDays(ms: number, n: number, utc: boolean): number {
  const d = new Date(ms);
  return utc ? d.setUTCDate(d.getUTCDate() + n) : d.setDate(d.getDate() + n);
}
/** Weeks start on Monday. */
export function startOfWeek(ms: number, utc = false): number {
  const s = startOfDay(ms, utc), d = new Date(s);
  return addDays(s, -(((utc ? d.getUTCDay() : d.getDay()) + 6) % 7), utc);
}

/** `pending` is part of `total`. */
export type Point = { key: string; start: number; total: number; count: number; pending: number };
/** Every day or week between two times, empty ones included. Rows outside are left out. */
export function buckets(txs: readonly Tx[], o: { from: number; to: number; grain: Grain; utc?: boolean; max?: number }): Point[] {
  const utc = !!o.utc, start = o.grain === "day" ? startOfDay : startOfWeek, by = new Map<number, Point>();
  for (let s = start(o.from, utc); s <= o.to && by.size < (o.max ?? 400); s = addDays(s, o.grain === "day" ? 1 : 7, utc)) by.set(s, { key: dayKey(s, utc), start: s, total: 0, count: 0, pending: 0 });
  for (const t of txs) {
    const p = t.at >= o.from && t.at <= o.to && by.get(start(t.at, utc));
    if (p) { p.total += t.amount; p.count++; if (t.pending) p.pending += t.amount; }
  }
  return [...by.values()];
}

export type Window = { total: number; count: number; pending: number; avg: number };
function window(txs: readonly Tx[], from: number, to: number): Window {
  const w: Window = { total: 0, count: 0, pending: 0, avg: 0 };
  for (const t of txs) if (t.at >= from && t.at < to) { w.total += t.amount; w.count++; if (t.pending) w.pending += t.amount; }
  w.avg = w.count ? w.total / w.count : 0;
  return w;
}
/** The last `days` days against the `days` before. change: null when there was nothing before. complete: the rows reach back far enough. */
export function compare(txs: readonly Tx[], now: number, days: number, oldestLoaded: number | null, reachedEnd: boolean): { cur: Window; prev: Window; change: number | null; complete: boolean } {
  const mid = now - days * DAY, from = loadFrom(now, days), cur = window(txs, mid, now + 1), prev = window(txs, from, mid);
  return { cur, prev, change: prev.total ? (cur.total - prev.total) / Math.abs(prev.total) : null, complete: reachedEnd || (oldestLoaded !== null && oldestLoaded <= from) };
}
/** The comparison needs twice the range of the chart. */
export const loadFrom = (now: number, days: number): number => now - 2 * days * DAY;

/** "GamePass" → "Game pass". Unknown words are split at their capitals. */
export const itemKind = (t: string): string => ({ Asset: "Item", GamePass: "Game pass", DeveloperProduct: "Developer product", PrivateServer: "Private server" } as Record<string, string>)[t] ?? t.replace(/([a-z])([A-Z])/g, "$1 $2");

export type TopItem = { key: string; id: number | null; name: string; type: string; count: number; total: number; share: number };
/** Best sellers, biggest first. `share` is the part of everything grouped, 0 to 1. */
export function topItems(txs: readonly Tx[], n = 10): TopItem[] {
  const by = new Map<string, TopItem>();
  let all = 0;
  for (const t of txs) {
    const key = t.itemId !== null ? `#${t.itemId}` : t.name ? `n:${t.name}` : "?";
    let it = by.get(key);
    if (!it) by.set(key, it = { key, id: t.itemId, name: t.name || (t.itemId !== null ? `Item ${t.itemId}` : "(unknown)"), type: itemKind(t.itemType), count: 0, total: 0, share: 0 });
    it.count++; it.total += t.amount; all += t.amount;
  }
  return [...by.values()].map((i) => ({ ...i, share: all ? i.total / all : 0 })).sort((a, b) => b.total - a.total || b.count - a.count || a.name.localeCompare(b.name)).slice(0, n);
}

export type Amount = { key: string; label: string; value: number };
export type Line = Amount & { share: number };
/** Biggest first; `share` is against the biggest, for the length of the bar. */
export function shares(lines: readonly Amount[]): Line[] {
  const max = Math.max(0, ...lines.map((l) => Math.abs(l.value)));
  return lines.filter((l) => l.value).map((l) => ({ ...l, share: Math.abs(l.value) / max })).sort((a, b) => b.share - a.share || a.label.localeCompare(b.label));
}

/** The keys of `transaction-totals` that bring Robux in. */
export const USER_INCOME: Record<string, string> = {
  salesTotal: "Sales of goods", affiliateSalesTotal: "Affiliate sales", affiliatePayoutTotal: "Audience expansion rewards", groupPayoutsTotal: "Community payouts",
  premiumPayoutsTotal: "Engagement payouts", groupPremiumPayoutsTotal: "Community engagement payouts", adsRevsharePayoutsTotal: "Immersive ads",
  groupAdsRevsharePayoutsTotal: "Community immersive ads", subscriptionsRevshareTotal: "Subscriptions", groupSubscriptionsRevshareTotal: "Community subscriptions",
  publishingAdvanceRebatesTotal: "Publishing advance rebates", licensingPaymentTotal: "Licensing payments", privateServerEngagementPayoutsTotal: "Private server engagement",
  incomingRobuxTransferTotal: "Incoming transfers", premiumStipendsTotal: "Robux stipends", currencyPurchasesTotal: "Bought Robux", tradeSystemEarningsTotal: "Trades",
  csAdjustmentTotal: "Roblox adjustments",
};
export const userIncomeLines = (totals: unknown): Amount[] => Object.entries(USER_INCOME).flatMap(([key, label]) => {
  const value = (totals as Record<string, unknown> | null)?.[key];
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? [{ key, label, value }] : [];
});

/** The first of 1, 2, 2.5, 5 or 10 times a power of ten that is not below `v`. */
export function niceMax(v: number): number {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 5].find((m) => m * p >= v) ?? 10) * p;
}

export const bucketsCsv = (ps: readonly Point[], grain: Grain): string =>
  csv([[grain === "day" ? "Day" : "Week starting", "Robux", "Pending Robux", "Transactions"], ...ps.map((p) => [p.key, p.total, p.pending, p.count])]);
export const itemsCsv = (items: readonly TopItem[]): string =>
  csv([["Item ID", "Name", "Type", "Sales", "Robux", "Share"], ...items.map((i) => [i.id, i.name, i.type, i.count, i.total, Math.round(i.share * 10_000) / 10_000])]);
export const linesCsv = (lines: readonly { label: string; value: number }[]): string => csv([["Category", "Robux"], ...lines.map((l) => [l.label, l.value])]);
