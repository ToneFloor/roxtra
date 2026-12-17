// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-151.js:2074-2424,2441-2474 (hold logic, constants), 2498-2568 (wording); src/main.js (main-1.js):105139-105303 (type table), 105994-106010 (retry/backoff), 105686-105708 (request spacing)
// "Unpending Robux estimate": which sales are still pending, how long Roblox holds a sale (learnt from the user's own
// history: the youngest released sale caps the hold, the oldest pending sale floors it), and when each pending sale
// should clear. Pure logic plus an orchestrator with injected network/clock so it is unit tested without a browser.
// Only Roblox transaction-records GETs are involved (types, transactions, Year totals). No RoGold backend.
import { firstTransaction, type RawTx } from "./transactions";

const HOUR = 3_600_000, DAY = 24 * HOUR;
/** Constants exactly as RoGold has them (c151:2446-2455). */
export const MAX_PAGES = 25;                 // ea: pages read per transaction type
export const HOLD_BAND_MS = 2 * HOUR;        // Ce: a hold range narrower than this counts as one exact value
export const READ_TIMEOUT_MS = 60_000;       // ta: after this, later pages are skipped and the rest is extrapolated
export const PAYOUT_TYPE = "GroupPayout";    // Ye: community payouts are held 3 to 10 days, whatever the sale history says
export const PAYOUT_MIN_HOLD_MS = 3 * DAY;   // ke
export const HOLD_CAP_MS = 10 * DAY;         // Re
const MIN_RATE_AGE_MS = HOUR;                // pe
export const WINDOW_MS = DAY;                // me: "clears in the next 24 hours"
const ANY_TIME_MS = 300_000;                 // ia: "any time now" when the latest possible time is within 5 minutes
/** Spacing between requests and 429 backoff (main-1.js:105686, 105972-105980). */
export const MIN_GAP_MS = 650, BACKOFF_BASE_MS = 35_000, BACKOFF_FACTOR = 1.6, BACKOFF_CAP_MS = 180_000, BACKOFF_RETRIES = 8;

/** Incoming transaction types (main-1.js:105139 rows with direction "in") and the `transaction-types` flag(s) that say a user has any. */
export const INCOMING: { type: string; flags: string[] }[] = [
  ["Sale", "HasSale"], ["AffiliateSale", "HasAffiliateSale"], ["AffiliatePayout", "HasAffiliatePayout"], ["GroupPayout", "HasGroupPayout"],
  ["CurrencyPurchase", "HasCurrencyPurchase"], ["TradeRobux", "HasTradeRobux"], ["PremiumStipend", "HasPremiumStipend"],
  ["EngagementPayout", "HasEngagementPayout", "HasCreatorRewardsPayout"], ["GroupEngagementPayout", "HasGroupEngagementPayout", "HasCreatorRewardsPayout"],
  ["CSAdjustment", "HasCSAdjustment"], ["AdsRevsharePayout", "HasAdsRevsharePayout"], ["GroupAdsRevsharePayout", "HasGroupAdsRevsharePayout"],
  ["SubscriptionsRevsharePayout", "HasSubscriptionsRevsharePayout"], ["GroupSubscriptionsRevsharePayout", "HasGroupSubscriptionsRevsharePayout"],
  ["PublishingAdvanceRebates", "HasPublishingAdvanceRebates"], ["LicensingPayment", "HasLicensingPayment"], ["CurrencyTransfer", "HasTransfer"],
  ["PrivateServerEngagementPayout", "HasPrivateServerEngagementPayout"],
].map(([type, ...flags]) => ({ type, flags }));

/** Types worth asking for: a type is dropped only when `transaction-types` says false for every one of its flags (unknown = keep). */
export function relevantTypes(flags: Record<string, boolean> | null | undefined): string[] {
  const f = flags ?? {};
  return INCOMING.filter((t) => t.flags.some((k) => f[k] !== false)).map((t) => t.type);
}

export type History = { type: string; rows: RawTx[]; complete: boolean; truncated?: boolean };
type Read = { pending: RawTx[]; pendingAmount: number; youngestReleasedAge: number | null; oldestPendingAge: number; oldestReadAge: number };
type Hold = { holdMinMs: number; holdMaxMs: number };
export type Arrival = { earliestAt: number; latestAt: number };

const at = (r: RawTx) => new Date(r.created).getTime();
const isRobux = (r: RawTx) => r.currency?.type === "Robux" && typeof r.currency.amount === "number";
const amt = (r: RawTx) => r.currency!.amount as number;

/** Qa: only positive Robux rows count; remember the pending ones and the youngest released one. */
export function readHistory(rows: RawTx[], now: number): Read {
  const pending: RawTx[] = []; let pendingAmount = 0, youngest: number | null = null, oldestPending = 0, oldestRead = 0;
  for (const r of rows) {
    if (!isRobux(r) || amt(r) <= 0) continue;
    const age = now - at(r);
    if (!Number.isFinite(age)) continue;
    oldestRead = Math.max(oldestRead, age);
    if (r.isPending) { pending.push(r); pendingAmount += amt(r); oldestPending = Math.max(oldestPending, age); }
    else if (r.isPending === false && (youngest === null || age < youngest)) youngest = age;
  }
  return { pending, pendingAmount, youngestReleasedAge: youngest, oldestPendingAge: oldestPending, oldestReadAge: oldestRead };
}

/** Jt: community payouts. */
const payoutHold = (r: Read): Hold => ({ holdMinMs: r.youngestReleasedAge === null ? PAYOUT_MIN_HOLD_MS : Math.min(r.youngestReleasedAge, PAYOUT_MIN_HOLD_MS), holdMaxMs: HOLD_CAP_MS });
/** aa: everything else. Null when nothing has been released yet (no way to learn the hold). */
const saleHold = (r: Read): Hold | null => r.youngestReleasedAge === null ? null
  : { holdMaxMs: r.youngestReleasedAge, holdMinMs: Math.min(r.oldestPendingAge, r.youngestReleasedAge) };

/** Xa: Robux that surely (low) / possibly (high) clear within the next 24 hours. */
function within24h(pending: RawTx[], hold: Hold, now: number) {
  let low = 0, high = 0;
  for (const r of pending) {
    const age = now - at(r);
    if (age + WINDOW_MS >= hold.holdMaxMs) low += amt(r);
    if (age + WINDOW_MS >= hold.holdMinMs) high += amt(r);
  }
  return { low, high };
}
/** ra */
const arrivals = (pending: RawTx[], hold: Hold): Arrival[] => pending.map((r) => ({ earliestAt: at(r) + hold.holdMinMs, latestAt: at(r) + hold.holdMaxMs }));
/** Qt: the soonest window, never in the past. */
function soonest(list: Arrival[], now: number): Arrival | null {
  if (!list.length) return null;
  const earliestAt = Math.max(Math.min(...list.map((a) => a.earliestAt)), now);
  return { earliestAt, latestAt: Math.max(Math.min(...list.map((a) => a.latestAt)), earliestAt) };
}
/** er: Robux per 24 h at the rate pending Robux have been arriving, for histories too long to read in full. */
function arrivalRate(reads: { read: Read }[], cap: number): number | null {
  let perMs = 0;
  for (const { read } of reads) if (read.pendingAmount > 0) perMs += read.pendingAmount / Math.max(read.oldestPendingAge, MIN_RATE_AGE_MS);
  if (perMs <= 0) return null;
  return Math.min(Math.round(perMs * WINDOW_MS), Math.max(cap, 0));
}

export type Estimate =
  | { status: "none" | "insufficient" | "too-many" }
  | { status: "ready"; low: number; high: number; pendingCount: number; pendingTotal: number;
      hold: { minMs: number; maxMs: number } | null; payoutHold: boolean; extrapolated: boolean; partial: boolean;
      nextArrival: Arrival | null; payoutArrival: Arrival | null };

/**
 * tr: the whole estimate. `histories` = one per incoming type; `pendingTotal` = Roblox's own pendingRobuxTotal (Year totals),
 * only needed when some history was too long to read in full.
 */
export function estimate(histories: History[], now: number, pendingTotal: number | null = null): Estimate {
  const reads = histories.map((history) => ({ history, read: readHistory(history.rows, now) }));
  const isPayout = ({ history }: { history: History }) => history.type === PAYOUT_TYPE;
  const trunc = reads.filter(({ history }) => history.truncated);
  const truncSales = trunc.filter((c) => !isPayout(c)), truncPayouts = trunc.filter(isPayout);
  const readable = reads.filter((c) => c.read.pending.length > 0 && (isPayout(c) || !c.history.truncated));
  if (!readable.length && !trunc.length)
    return { status: reads.some(({ history, read }) => history.complete || read.youngestReleasedAge !== null) ? "none" : "insufficient" };

  let low = 0, high = 0, count = 0, minHold = Infinity, maxHold = 0, hasPayout = false, exact = true;
  const all: Arrival[] = [], payoutArr: Arrival[] = [];
  for (const c of readable) {
    const hold = isPayout(c) ? payoutHold(c.read) : saleHold(c.read);
    if (!hold) return { status: "insufficient" };
    const w = within24h(c.read.pending, hold, now);
    if (hold.holdMaxMs - hold.holdMinMs <= HOLD_BAND_MS) w.high = w.low; else exact = false;
    low += w.low; high += w.high; count += c.read.pending.length;
    const arr = arrivals(c.read.pending, hold);
    all.push(...arr);
    if (isPayout(c)) { payoutArr.push(...arr); hasPayout = true; continue; }
    minHold = Math.min(minHold, hold.holdMinMs); maxHold = Math.max(maxHold, hold.holdMaxMs);
  }

  let extrapolated = false, total = reads.reduce((s, { read }) => s + read.pendingAmount, 0);
  if (trunc.length) {
    if (pendingTotal === null) return { status: "too-many" };
    const readPending = total, unread = Math.max(pendingTotal - readPending, 0);
    if (readPending === 0 && unread === 0) return { status: "none" };
    total = readPending + unread;
    const unreadSales = Math.max(pendingTotal - reads.filter((c) => !truncSales.includes(c)).reduce((s, { read }) => s + read.pendingAmount, 0), 0);
    const payoutGap = truncPayouts.length > 0 && unread > 0;
    let rate = 0;
    if (truncSales.length) {
      const r = arrivalRate(truncSales, unreadSales);
      if (r === null && unread > 0 && !truncPayouts.length) return { status: "too-many" };
      rate = r ?? 0; extrapolated = r !== null;
      const readSales = truncSales.reduce((s, { read }) => s + read.pendingAmount, 0);
      const sure = payoutGap ? Math.min(rate, readSales) : rate;
      if (sure !== rate) exact = false;
      low += sure; high += rate;
      for (const { read } of truncSales) {
        count += read.pending.length;
        if (extrapolated && rate > 0 && read.pending.length > 0)
          all.push({ earliestAt: now, latestAt: now + Math.max(read.oldestPendingAge, MIN_RATE_AGE_MS) / read.pending.length });
      }
    }
    if (payoutGap) {
      const youngestRead = Math.min(...truncPayouts.map(({ read }) => read.oldestReadAge));
      const cap = Math.max(...truncPayouts.map(({ read }) => payoutHold(read).holdMaxMs));
      const sure = !truncSales.length && youngestRead + WINDOW_MS >= cap;
      if (sure) low += unread;
      high += !truncSales.length ? unread : Math.min(unread, Math.max(unreadSales - rate, 0));
      if (!sure) exact = false;
      hasPayout = true;
      const a = { earliestAt: now, latestAt: now + Math.max(cap - youngestRead, 0) };
      all.push(a);
      if (!truncSales.length) payoutArr.push(a);
    }
  }
  if (exact) high = low;
  return {
    status: "ready", low, high, pendingCount: count, pendingTotal: total,
    hold: minHold <= maxHold ? { minMs: minHold, maxMs: maxHold } : null, payoutHold: hasPayout, extrapolated, partial: trunc.length > 0,
    nextArrival: soonest(all, now), payoutArrival: soonest(payoutArr, now),
  };
}

// ── Wording (c151:2528-2624). Time formatting is injected so tests do not depend on the locale. ──
export type TimeFmt = (ms: number, dateOnly: boolean) => string;
export const defaultTimeFmt: TimeFmt = (ms, dateOnly) => {
  const d = new Date(ms), n = new Date();
  if (dateOnly) return d.toLocaleDateString();
  return d.toDateString() === n.toDateString() ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
};
const days = (ms: number) => String(Math.round((ms / DAY) * 10) / 10);
const R = (n: number) => `R$ ${Math.round(n).toLocaleString("en-US")}`;

export function describeEstimate(e: Extract<Estimate, { status: "ready" }>, now: number, fmt: TimeFmt = defaultTimeFmt) {
  const headline = e.low === e.high
    ? `${e.extrapolated ? "About " : ""}${R(e.low)} clears in the next 24 hours`
    : `${R(e.low)} to ${R(e.high)} may clear in the next 24 hours`;
  const notes: string[] = [];
  if (e.hold) notes.push(e.hold.maxMs - e.hold.minMs <= HOLD_BAND_MS
    ? `Estimated from your sales history: sales stay pending for about ${days(e.hold.maxMs)} days.`
    : `Estimated from your sales history: sales stay pending for between ${days(e.hold.minMs)} and ${days(e.hold.maxMs)} days.`);
  if (e.payoutHold) notes.push(`Community payouts can stay pending for between ${days(PAYOUT_MIN_HOLD_MS)} and ${days(HOLD_CAP_MS)} days, longer for larger payouts.`);
  if (e.extrapolated) notes.push("History is incomplete. Part of this is estimated from how quickly Robux has been arriving.");
  else if (e.partial) notes.push("History is incomplete. Counts include only the rows loaded.");
  const line = (a: Arrival, payout: boolean) => {
    const who = payout ? "Next community payout" : "Next Robux";
    if (a.latestAt - now <= ANY_TIME_MS) return `${who} any time now`;
    if (a.latestAt - a.earliestAt <= HOLD_BAND_MS) return `${who} around ${fmt(a.latestAt, false)}`;
    const dateOnly = a.latestAt - a.earliestAt >= DAY;
    return `${who} between ${fmt(a.earliestAt, dateOnly)} and ${fmt(a.latestAt, dateOnly)}`;
  };
  const lines: string[] = [];
  const same = e.nextArrival && e.payoutArrival && e.nextArrival.earliestAt === e.payoutArrival.earliestAt && e.nextArrival.latestAt === e.payoutArrival.latestAt;
  if (e.nextArrival && !same) lines.push(line(e.nextArrival, false));
  if (e.payoutArrival) lines.push(line(e.payoutArrival, true));
  if (!lines.length) lines.push("Estimated");
  else lines[0] = `Estimated: ${lines[0]}`;
  return { headline, notes: notes.join(" "), lines, pending: R(e.pendingTotal), count: e.pendingCount };
}

// ── Network orchestration ────────────────────────────────────────────────────
export type Page = { data: RawTx[]; nextPageCursor?: string | null };
export type Deps = {
  /** transaction-types flags, or null when unavailable (every type is then read). */
  getTypes(): Promise<Record<string, boolean> | null>;
  /** One page of one type; throws on failure (an error with `.status` is honoured: 401/403 are not retried, 429 waits `.retryAfter`). */
  getPage(type: string, cursor: string): Promise<Page>;
  /** Roblox's own pendingRobuxTotal from the Year totals, or null. */
  getPendingTotal(): Promise<number | null>;
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  onProgress?: (msg: string) => void;
  /** User gave up (closed the section). */
  cancel?: AbortSignal;
  readTimeoutMs?: number; maxPages?: number;
};

export const sleepAbortable = (ms: number, signal?: AbortSignal) => new Promise<void>((res) => {
  if (signal?.aborted) return res();
  const t = setTimeout(done, ms);
  function done() { clearTimeout(t); signal?.removeEventListener("abort", done); res(); }
  signal?.addEventListener("abort", done);
});

/** Delay before retry number `n` (0-based) after a failure (main-1.js:105976). */
export const backoffMs = (n: number, retryAfterS = 0) => Math.max(Math.min(Math.round(BACKOFF_BASE_MS * BACKOFF_FACTOR ** n), BACKOFF_CAP_MS), retryAfterS * 1000);

/** ar: a page with no pending row means everything older has been released (payouts: not before a row older than the cap). */
export function stopReading(type: string, rows: RawTx[], now: number): boolean {
  if (!rows.length || rows.some((r) => r.isPending)) return false;
  return type !== PAYOUT_TYPE ? true : rows.some((r) => now - at(r) > HOLD_CAP_MS);
}

const inflight = new Map<string, Promise<Estimate | { status: "failed" }>>();
const partial = new Map<string, Map<string, History>>();

/** Forget cached results (the "Refresh" button). */
export function resetEstimate(key?: string) { if (key) { inflight.delete(key); partial.delete(key); } else { inflight.clear(); partial.clear(); } }

/** lr: read every relevant type (stopping early when possible), then estimate. One run per key at a time; a failed run keeps the types it finished. */
export function runEstimate(key: string, d: Deps): Promise<Estimate | { status: "failed" }> {
  const hit = inflight.get(key);
  if (hit) return hit;
  const now = d.now ?? Date.now, sleep = d.sleep ?? sleepAbortable;
  const p = (async () => {
    const done = partial.get(key) ?? new Map<string, History>(); partial.set(key, done);
    const timer = new AbortController();
    const t = setTimeout(() => timer.abort(), d.readTimeoutMs ?? READ_TIMEOUT_MS);
    try {
      const types = relevantTypes(await d.getTypes().catch(() => null));
      const list: History[] = [];
      for (const type of types) {
        let h = done.get(type);
        if (!h) {
          const r = await readType(type, list.length === 0, timer.signal, d, now, sleep);
          if (r === "failed") return { status: "failed" as const };
          h = r; done.set(type, h);
        }
        list.push(h);
      }
      const total = list.some((h) => h.truncated) ? await d.getPendingTotal().catch(() => null) : null;
      return estimate(list, now(), total);
    } finally { clearTimeout(t); }
  })();
  inflight.set(key, p);
  void p.then((r) => { if (r.status === "failed") inflight.delete(key); else partial.delete(key); }, () => inflight.delete(key));
  return p;
}

/** rr: pages of one type, newest first, until a stop signal, the end, or MAX_PAGES. */
async function readType(type: string, first: boolean, timeout: AbortSignal, d: Deps, now: () => number, sleep: NonNullable<Deps["sleep"]>): Promise<History | "failed"> {
  const seen = new Set<string | number>(), cursors = new Set<string>();
  const rows: RawTx[] = []; let cursor = ""; const maxPages = d.maxPages ?? MAX_PAGES;
  const truncated = (): History => ({ type, rows, complete: false, truncated: true });
  for (let m = 0; m < maxPages; m++) {
    const firstPage = m === 0 && first;   // the very first request must succeed (nothing to estimate from otherwise) and is not subject to the read timeout
    if (d.cancel?.aborted || (m > 0 && timeout.aborted)) return firstPage ? "failed" : truncated();
    d.onProgress?.(`Reading ${type}, page ${m + 1}…`);
    const page = await fetchWithBackoff(() => d.getPage(type, cursor), firstPage ? d.cancel : anySignal(timeout, d.cancel), sleep, d.onProgress);
    if (!Array.isArray(page?.data)) return firstPage ? "failed" : truncated();
    for (const row of page.data) if (row && firstTransaction(row, seen)) rows.push(row);
    if (!page.nextPageCursor) return { type, rows, complete: true };
    if (stopReading(type, page.data, now())) return { type, rows, complete: false };
    if (cursors.has(page.nextPageCursor)) return truncated();
    cursors.add(page.nextPageCursor);
    cursor = page.nextPageCursor;
  }
  return truncated();
}

function anySignal(a: AbortSignal, b?: AbortSignal): AbortSignal {
  if (!b) return a;
  const c = new AbortController();
  for (const s of [a, b]) { if (s.aborted) c.abort(); else s.addEventListener("abort", () => c.abort(), { once: true }); }
  return c.signal;
}

/** Wne: up to BACKOFF_RETRIES retries with growing waits; null when it gives up. 401/403 are never retried. */
export async function fetchWithBackoff<T>(call: () => Promise<T>, signal: AbortSignal | undefined, sleep: NonNullable<Deps["sleep"]>, onProgress?: (m: string) => void): Promise<T | null> {
  for (let n = 0; n <= BACKOFF_RETRIES; n++) {
    try { return await call(); }
    catch (e) {
      const st = (e as { status?: number })?.status ?? 0;
      if (st === 401 || st === 403) return null;
      if (signal?.aborted || n === BACKOFF_RETRIES) return null;
      const wait = backoffMs(n, (e as { retryAfter?: number })?.retryAfter ?? 0);
      onProgress?.(`Roblox is busy, waiting ${Math.round(wait / 1000)} s…`);
      await sleep(wait, signal);
      if (signal?.aborted) return null;
    }
  }
  return null;
}

/** Serialises calls with at least MIN_GAP_MS between their starts (main-1.js:105694). */
export function makeGate(gap = MIN_GAP_MS, now: () => number = Date.now, sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))) {
  let chain: Promise<unknown> = Promise.resolve(), last = 0;
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const run = chain.then(async () => {
      const wait = last + gap - now();
      if (wait > 0) await sleep(wait);
      try { return await fn(); } finally { last = now(); }
    });
    chain = run.catch(() => {});
    return run;
  };
}
