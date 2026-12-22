// When pending Robux clear. The hold is learnt from the user's own history: the youngest released sale caps it, the oldest pending
// sale floors it. Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant.
// No DOM and no requests here: pages, clock and waits are passed in.
import { robux } from "../money/format";
import { firstTransaction, type RawTx } from "./parse";

const HOUR = 3_600_000, DAY = 24 * HOUR;
export const MAX_PAGES = 25;
/** A hold range narrower than this counts as one exact value. */
export const HOLD_BAND_MS = 2 * HOUR;
/** After this, later pages are left out and the rest is worked out from the rate. */
export const READ_TIMEOUT_MS = 60_000;
/** Community payouts are held 3 to 10 days, whatever the sales say. */
export const PAYOUT_TYPE = "GroupPayout", PAYOUT_MIN_HOLD_MS = 3 * DAY, HOLD_CAP_MS = 10 * DAY;
export const WINDOW_MS = DAY;
export const MIN_GAP_MS = 650, BACKOFF_RETRIES = 8;
const SOON_MS = 300_000;

/** Types that bring Robux in, with the flags of `transaction-types` that say a user has any. */
export const INCOMING: { type: string; flags: string[] }[] = `Sale AffiliateSale AffiliatePayout GroupPayout CurrencyPurchase TradeRobux PremiumStipend
EngagementPayout:EngagementPayout,CreatorRewardsPayout GroupEngagementPayout:GroupEngagementPayout,CreatorRewardsPayout CSAdjustment AdsRevsharePayout
GroupAdsRevsharePayout SubscriptionsRevsharePayout GroupSubscriptionsRevsharePayout PublishingAdvanceRebates LicensingPayment CurrencyTransfer:Transfer
PrivateServerEngagementPayout`.split(/\s+/).map((t) => { const [type = "", flags = type] = t.split(":"); return { type, flags: flags.split(",").map((f) => `Has${f}`) }; });

/** A type is left out only when Roblox says no for every one of its flags. */
export const relevantTypes = (flags: Record<string, boolean> | null | undefined): string[] =>
  INCOMING.filter((t) => t.flags.some((f) => flags?.[f] !== false)).map((t) => t.type);

/** truncated: there was more, and we stopped. */
export type History = { type: string; rows: RawTx[]; complete: boolean; truncated?: boolean };
type Row = { at: number; n: number };
type Reading = { pending: Row[]; sum: number; released: number | null; oldestPending: number; oldest: number };
type Hold = { min: number; max: number };
export type Arrival = { earliestAt: number; latestAt: number };

function reading(rows: readonly RawTx[], now: number): Reading {
  const r: Reading = { pending: [], sum: 0, released: null, oldestPending: 0, oldest: 0 };
  for (const row of rows) {
    const n = row.currency?.amount, at = Date.parse(row.created), age = now - at;
    if (row.currency?.type !== "Robux" || typeof n !== "number" || !(n > 0) || !Number.isFinite(age)) continue;
    r.oldest = Math.max(r.oldest, age);
    if (row.isPending) { r.pending.push({ at, n }); r.sum += n; r.oldestPending = Math.max(r.oldestPending, age); }
    else if (row.isPending === false && (r.released === null || age < r.released)) r.released = age;
  }
  return r;
}
const payoutHold = (r: Reading): Hold => ({ min: Math.min(r.released ?? Infinity, PAYOUT_MIN_HOLD_MS), max: HOLD_CAP_MS });
/** null: nothing was released yet, so the hold can't be learnt. */
const saleHold = (r: Reading): Hold | null => (r.released === null ? null : { max: r.released, min: Math.min(r.oldestPending, r.released) });
const clears = (r: Reading, hold: number, now: number): number => r.pending.reduce((s, p) => s + (now - p.at + WINDOW_MS >= hold ? p.n : 0), 0);

/** The first window, never in the past. */
function soonest(list: readonly Arrival[], now: number): Arrival | null {
  if (!list.length) return null;
  const earliestAt = Math.max(Math.min(...list.map((a) => a.earliestAt)), now);
  return { earliestAt, latestAt: Math.max(Math.min(...list.map((a) => a.latestAt)), earliestAt) };
}
/** Robux a day at the rate pending Robux came in, for a history too long to read. */
function dailyRate(list: readonly Reading[], cap: number): number | null {
  const perMs = list.reduce((s, r) => s + (r.sum ? r.sum / Math.max(r.oldestPending, HOUR) : 0), 0);
  return perMs > 0 ? Math.min(Math.round(perMs * WINDOW_MS), Math.max(cap, 0)) : null;
}

export type Ready = {
  status: "ready"; low: number; high: number; pendingCount: number; pendingTotal: number; hold: { minMs: number; maxMs: number } | null; payoutHold: boolean;
  /** Part of it comes from a rate. */
  extrapolated: boolean;
  /** Some history was too long to read. */
  partial: boolean;
  nextArrival: Arrival | null; payoutArrival: Arrival | null;
};
export type Estimate = { status: "none" | "insufficient" | "too-many" } | Ready;

/** One history per type. `pendingTotal` is Roblox's own figure for the year, needed only when a history was cut short. */
export function estimate(histories: readonly History[], now: number, pendingTotal: number | null = null): Estimate {
  const all = histories.map((h) => ({ h, r: reading(h.rows, now), payout: h.type === PAYOUT_TYPE }));
  const cut = all.filter((c) => c.h.truncated), cutSales = cut.filter((c) => !c.payout), cutPayouts = cut.filter((c) => c.payout);
  const usable = all.filter((c) => c.r.pending.length && (c.payout || !c.h.truncated));
  if (!usable.length && !cut.length) return { status: all.some((c) => c.h.complete || c.r.released !== null) ? "none" : "insufficient" };

  let low = 0, high = 0, count = 0, minMs = Infinity, maxMs = 0, exact = true, payoutSeen = false;
  const next: Arrival[] = [], payouts: Arrival[] = [];
  for (const c of usable) {
    const hold = c.payout ? payoutHold(c.r) : saleHold(c.r);
    if (!hold) return { status: "insufficient" };
    const sure = clears(c.r, hold.max, now), narrow = hold.max - hold.min <= HOLD_BAND_MS;
    low += sure; high += narrow ? sure : clears(c.r, hold.min, now);
    exact &&= narrow;
    count += c.r.pending.length;
    const windows = c.r.pending.map((p) => ({ earliestAt: p.at + hold.min, latestAt: p.at + hold.max }));
    next.push(...windows);
    if (c.payout) { payouts.push(...windows); payoutSeen = true; } else { minMs = Math.min(minMs, hold.min); maxMs = Math.max(maxMs, hold.max); }
  }

  const sum = (list: typeof all) => list.reduce((s, c) => s + c.r.sum, 0), read = sum(all);
  let extrapolated = false, unread = 0;
  if (cut.length) {
    if (pendingTotal === null) return { status: "too-many" };
    unread = Math.max(pendingTotal - read, 0);
    if (!read && !unread) return { status: "none" };
    const unreadSales = Math.max(pendingTotal - (read - sum(cutSales)), 0), gap = cutPayouts.length > 0 && unread > 0;
    let rate = 0;
    if (cutSales.length) {
      const r = dailyRate(cutSales.map((c) => c.r), unreadSales);
      if (r === null && unread > 0 && !cutPayouts.length) return { status: "too-many" };
      extrapolated = r !== null;
      rate = r ?? 0;
      const sure = gap ? Math.min(rate, sum(cutSales)) : rate;
      exact &&= sure === rate;
      low += sure; high += rate;
      for (const { r } of cutSales) {
        count += r.pending.length;
        if (rate > 0 && r.pending.length) next.push({ earliestAt: now, latestAt: now + Math.max(r.oldestPending, HOUR) / r.pending.length });
      }
    }
    if (gap) {
      const oldest = Math.min(...cutPayouts.map((c) => c.r.oldest)), sure = !cutSales.length && oldest + WINDOW_MS >= HOLD_CAP_MS;
      if (sure) low += unread;
      high += cutSales.length ? Math.min(unread, Math.max(unreadSales - rate, 0)) : unread;
      exact &&= sure;
      payoutSeen = true;
      const window = { earliestAt: now, latestAt: now + Math.max(HOLD_CAP_MS - oldest, 0) };
      next.push(window);
      if (!cutSales.length) payouts.push(window);
    }
  }
  return {
    status: "ready", low, high: exact ? low : high, pendingCount: count, pendingTotal: read + unread, hold: minMs <= maxMs ? { minMs, maxMs } : null,
    payoutHold: payoutSeen, extrapolated, partial: cut.length > 0, nextArrival: soonest(next, now), payoutArrival: soonest(payouts, now),
  };
}

// The words. The clock format is passed in so that tests don't depend on the machine.
export type TimeFmt = (ms: number, dateOnly: boolean) => string;
const clock: TimeFmt = (ms, dateOnly) => {
  const d = new Date(ms);
  return dateOnly ? d.toLocaleDateString()
    : d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
};
const days = (ms: number) => String(Math.round((ms / DAY) * 10) / 10);

export function describeEstimate(e: Ready, now: number, fmt: TimeFmt = clock) {
  const notes: string[] = [];
  if (e.hold) notes.push(`Estimated from your sales history: sales stay pending for ${e.hold.maxMs - e.hold.minMs <= HOLD_BAND_MS
    ? `about ${days(e.hold.maxMs)}` : `between ${days(e.hold.minMs)} and ${days(e.hold.maxMs)}`} days.`);
  if (e.payoutHold) notes.push(`Community payouts can stay pending for between ${days(PAYOUT_MIN_HOLD_MS)} and ${days(HOLD_CAP_MS)} days, longer for larger payouts.`);
  if (e.partial) notes.push(`History is incomplete. ${e.extrapolated ? "Part of this is estimated from how quickly Robux has been arriving." : "Counts include only the rows loaded."}`);
  const line = (a: Arrival, who: string) => {
    const wide = a.latestAt - a.earliestAt;
    if (a.latestAt - now <= SOON_MS) return `${who} any time now`;
    if (wide <= HOLD_BAND_MS) return `${who} around ${fmt(a.latestAt, false)}`;
    return `${who} between ${fmt(a.earliestAt, wide >= DAY)} and ${fmt(a.latestAt, wide >= DAY)}`;
  };
  const a = e.nextArrival, p = e.payoutArrival, same = a && p && a.earliestAt === p.earliestAt && a.latestAt === p.latestAt;
  const lines = [a && !same && line(a, "Next Robux"), p && line(p, "Next community payout")].filter((x): x is string => !!x);
  return {
    headline: e.low === e.high ? `${e.extrapolated ? "About " : ""}${robux(e.low)} clears in the next 24 hours` : `${robux(e.low)} to ${robux(e.high)} may clear in the next 24 hours`,
    notes: notes.join(" "), lines: lines.length ? [`Estimated: ${lines[0]}`, ...lines.slice(1)] : ["Estimated"], pending: robux(e.pendingTotal), count: e.pendingCount,
  };
}

// Reading the histories.
export type Page = { data: RawTx[]; nextPageCursor?: string | null };
export type Deps = {
  /** null: not known, so every type is read. */
  getTypes(): Promise<Record<string, boolean> | null>;
  /** Throws on failure. `.status` 401 and 403 are final; on 429 it waits `.retryAfter` seconds or longer. */
  getPage(type: string, cursor: string): Promise<Page>;
  getPendingTotal(): Promise<number | null>;
  now?: () => number; sleep?: (ms: number, signal?: AbortSignal) => Promise<void>; onProgress?: (msg: string) => void;
  /** The view was closed. */
  cancel?: AbortSignal;
  readTimeoutMs?: number; maxPages?: number;
};
export const sleepAbortable = (ms: number, signal?: AbortSignal): Promise<void> => new Promise((done) => {
  if (signal?.aborted) return done();
  const end = () => { clearTimeout(t); signal?.removeEventListener("abort", end); done(); }, t = setTimeout(end, ms);
  signal?.addEventListener("abort", end);
});
export const backoffMs = (n: number, retryAfterS = 0): number => Math.max(Math.min(Math.round(35_000 * 1.6 ** n), 180_000), retryAfterS * 1000);

/** A page without a pending row: everything older was released. Payouts need a row older than the longest hold. */
export function stopReading(type: string, rows: readonly RawTx[], now: number): boolean {
  if (!rows.length || rows.some((r) => r.isPending)) return false;
  return type !== PAYOUT_TYPE || rows.some((r) => now - Date.parse(r.created) > HOLD_CAP_MS);
}

/** null: gave up. */
export async function fetchWithBackoff<T>(call: () => Promise<T>, signal: AbortSignal | undefined, sleep: NonNullable<Deps["sleep"]>, onProgress?: (m: string) => void): Promise<T | null> {
  for (let n = 0; ; n++) {
    try { return await call(); } catch (e) {
      const { status, retryAfter } = (e ?? {}) as { status?: number; retryAfter?: number };
      if (status === 401 || status === 403 || signal?.aborted || n === BACKOFF_RETRIES) return null;
      const wait = backoffMs(n, retryAfter);
      onProgress?.(`Roblox is busy, waiting ${Math.round(wait / 1000)} s…`);
      await sleep(wait, signal);
      if (signal?.aborted) return null;
    }
  }
}
/** One call at a time, their starts at least `gap` apart. */
export function makeGate(gap = MIN_GAP_MS, now: () => number = Date.now, sleep: (ms: number) => Promise<void> = sleepAbortable) {
  let chain: Promise<unknown> = Promise.resolve(), last = 0;
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const run = chain.then(async () => {
      const wait = last + gap - now();
      if (wait > 0) await sleep(wait);
      last = now();
      return fn();
    });
    chain = run.catch(() => undefined);
    return run;
  };
}

type Outcome = Estimate | { status: "failed" };
const running = new Map<string, Promise<Outcome>>(), finished = new Map<string, Map<string, History>>();
/** Forget what was read, for Refresh and after a stop. */
export function resetEstimate(key: string): void { running.delete(key); finished.delete(key); }

/** One run per account at a time. A failed run keeps the types it finished, so trying again goes on from there. */
export function runEstimate(key: string, d: Deps): Promise<Outcome> {
  let p = running.get(key);
  if (p) return p;
  running.set(key, p = run(key, d));
  const mine = p, drop = () => { if (running.get(key) === mine) running.delete(key); };
  p.then((r) => { if (r.status === "failed" || d.cancel?.aborted) drop(); else finished.delete(key); }, drop);
  return p;
}
async function run(key: string, d: Deps): Promise<Outcome> {
  const now = d.now ?? Date.now, timeout = AbortSignal.timeout(d.readTimeoutMs ?? READ_TIMEOUT_MS), done = finished.get(key) ?? new Map<string, History>(), list: History[] = [];
  finished.set(key, done);
  for (const type of relevantTypes(await d.getTypes().catch(() => null))) {
    const h = done.get(type) ?? await readType(type, !list.length, timeout, d, now);
    if (!h || d.cancel?.aborted) return { status: "failed" };
    done.set(type, h);
    list.push(h);
  }
  return estimate(list, now(), list.some((h) => h.truncated) ? await d.getPendingTotal().catch(() => null) : null);
}
/** Newest first. The very first request must work, there is nothing to work from without it; it has no time limit. null: it failed. */
async function readType(type: string, first: boolean, timeout: AbortSignal, d: Deps, now: () => number): Promise<History | null> {
  const seen = new Set<string | number>(), cursors = new Set<string>(), rows: RawTx[] = [], cut: History = { type, rows, complete: false, truncated: true };
  let cursor = "";
  for (let n = 0; n < (d.maxPages ?? MAX_PAGES); n++) {
    const must = n === 0 && first, stop = must ? d.cancel : d.cancel ? AbortSignal.any([timeout, d.cancel]) : timeout;
    if (d.cancel?.aborted || (n > 0 && timeout.aborted)) return must ? null : cut;
    d.onProgress?.(`Reading ${type}, page ${n + 1}…`);
    const page = await fetchWithBackoff(() => d.getPage(type, cursor), stop, d.sleep ?? sleepAbortable, d.onProgress);
    if (!Array.isArray(page?.data)) return must ? null : cut;
    rows.push(...page.data.filter((r) => r && firstTransaction(r, seen)));
    if (!page.nextPageCursor) return { type, rows, complete: true };
    if (stopReading(type, page.data, now())) return { type, rows, complete: false };
    if (cursors.has(page.nextPageCursor)) return cut;
    cursors.add(cursor = page.nextPageCursor);
  }
  return cut;
}
