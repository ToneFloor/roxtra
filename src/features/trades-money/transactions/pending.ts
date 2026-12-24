// When pending Robux arrive: what to read, the sums and the words. No page elements and no requests of its own.
import { passes, wait } from "../../../core/again";
import { clock, date, dateTime, many, robux } from "../../../core/format";
import { firstTransaction, type RawTx } from "./parse";

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const PAYOUT = "GroupPayout", PAYOUT_MIN = 3 * DAY, PAYOUT_MAX = 10 * DAY;
/** Two ends of a span this close are one moment. */
export const HOLD_BAND_MS = 2 * HOUR;
/** A sale from a minute ago must not make a speed of thousands a day. */
const LEAST_AGE = HOUR;
const SOON = 5 * MINUTE, KEEP = 20 * MINUTE;
const MAX_PAGES = 20, TIME_LIMIT = 2 * MINUTE;
const WAITS = [10_000, 20_000, 40_000, 80_000], LONGEST_NAMED = 2 * MINUTE, ALL_WAITS = 290_000;

const kind = (type: string, ...flags: string[]) => ({ type, flags: flags.length ? flags : [`Has${type}`] });
/** The kinds that bring Robux in, with the flags that say whether a user has any. */
export const INCOMING: { type: string; flags: string[] }[] = [
  kind("Sale"), kind(PAYOUT), kind("EngagementPayout", "HasEngagementPayout", "HasCreatorRewardsPayout"), kind("GroupEngagementPayout", "HasGroupEngagementPayout", "HasCreatorRewardsPayout"),
  kind("AffiliateSale"), kind("AffiliatePayout"), kind("PremiumStipend"), kind("CurrencyPurchase"), kind("TradeRobux"), kind("CurrencyTransfer", "HasTransfer"),
  kind("SubscriptionsRevsharePayout"), kind("GroupSubscriptionsRevsharePayout"), kind("AdsRevsharePayout"), kind("GroupAdsRevsharePayout"),
  kind("PrivateServerEngagementPayout"), kind("LicensingPayment"), kind("PublishingAdvanceRebates"), kind("CSAdjustment"),
];
type Flags = Readonly<Record<string, unknown>> | null | undefined;
/** Only a clear "no" for every flag leaves a kind out. */
export const relevantTypes = (flags: Flags): string[] => INCOMING.filter((k) => !k.flags.every((f) => flags?.[f] === false)).map((k) => k.type);

/** `complete`: read to the end. `truncated`: there was more, and nobody knows what. Neither: the rest is known to be released. */
export type History = { type: string; rows: RawTx[]; complete: boolean; truncated?: boolean };
export type Arrival = { earliestAt: number; latestAt: number };
export type Ready = {
  status: "ready"; low: number; high: number; pendingCount: number; pendingTotal: number; hold: { minMs: number; maxMs: number } | null;
  payoutHold: boolean; extrapolated: boolean; partial: boolean; nextArrival: Arrival | null; payoutArrival: Arrival | null;
};
export type Estimate = { status: "none" | "insufficient" | "too-many" } | Ready;

// ── the sums ──
type Row = { at: number; age: number; amount: number; pending: boolean | null };
const sum = (rows: readonly { amount: number }[]) => rows.reduce((n, r) => n + r.amount, 0);
const oldest = (rows: readonly Row[]) => Math.max(...rows.map((r) => r.age));

function usable(rows: readonly RawTx[], now: number, seen: Set<string | number>): Row[] {
  return rows.flatMap((r) => {
    const at = Date.parse(r.created), amount = r.currency?.amount;
    if (r.currency?.type !== "Robux" || typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 || !Number.isFinite(at) || !firstTransaction(r, seen)) return [];
    return [{ at, age: Math.max(0, now - at), amount, pending: typeof r.isPending === "boolean" ? r.isPending : null }];
  });
}
/** How long this kind stays pending, at least and at most. null: nothing to learn it from. */
function holdOf(payout: boolean, pending: Row[], released: Row[]): { min: number; max: number } | null {
  const youngest = Math.min(...released.map((r) => r.age)); // Infinity without any
  if (!payout && (!pending.length || !released.length)) return null;
  const max = payout ? PAYOUT_MAX : youngest, min = payout ? Math.min(PAYOUT_MIN, youngest) : Math.min(oldest(pending), max);
  return { min: max - min <= HOLD_BAND_MS ? max : min, max };
}
/** When the first of all these can come. */
function firstDue(list: Arrival[], now: number): Arrival | null {
  let from = Infinity, by = Infinity;
  for (const a of list) { from = Math.min(from, a.earliestAt); by = Math.min(by, a.latestAt); }
  from = Math.max(from, now);
  return list.length ? { earliestAt: from, latestAt: Math.max(from, by) } : null;
}

/** What arrives within a day. One history per kind; `pendingTotal` is Roblox's own sum, needed only when a history was cut short. */
export function estimate(histories: readonly History[], now: number, pendingTotal: number | null = null): Estimate {
  const seen = new Set<string | number>();
  const kinds = histories.map((h) => {
    const rows = usable(h.rows, now, seen), pending = rows.filter((r) => r.pending === true), released = rows.filter((r) => r.pending === false), payout = h.type === PAYOUT;
    return { rows, pending, released, payout, complete: h.complete, cut: !!h.truncated, hold: holdOf(payout, pending, released) };
  });
  const all = kinds.flatMap((k) => k.pending), read = sum(all), cut = kinds.some((k) => k.cut);
  if (!cut && !all.length) return { status: !kinds.length || kinds.some((k) => k.complete || k.released.length) ? "none" : "insufficient" };
  if (kinds.some((k) => k.pending.length && !k.cut && !k.hold)) return { status: "insufficient" };
  const total = pendingTotal !== null && pendingTotal >= 0 ? Math.max(pendingTotal, read) : null;
  if (cut && total === null) return { status: "too-many" };
  if (!all.length && total === 0) return { status: "none" };

  const cutPayouts = kinds.find((k) => k.cut && k.payout), cutOthers = kinds.filter((k) => k.cut && !k.payout), paced = cutOthers.filter((k) => k.pending.length);
  const unread = cut ? Math.max(0, total! - read) : 0;
  if (unread && !paced.length && !cutPayouts) return { status: "too-many" };

  let low = 0, high = 0;
  const spans: Arrival[] = [], payoutSpans: Arrival[] = [];
  for (const k of kinds) {
    if (!k.hold || (k.cut && !k.payout)) continue;
    for (const r of k.pending) {
      if (r.age + DAY >= k.hold.max) low += r.amount;
      if (r.age + DAY >= k.hold.min) high += r.amount;
      (k.payout ? payoutSpans : spans).push({ earliestAt: r.at + k.hold.min, latestAt: r.at + k.hold.max });
    }
  }
  // cut kinds that are no payouts: by their speed, within what Roblox's sum leaves for them
  const readCut = sum(paced.flatMap((k) => k.pending)), pool = paced.length ? Math.max(0, total! - (read - readCut)) : 0;
  const pace = Math.min(pool, Math.round(paced.reduce((n, k) => n + sum(k.pending) / Math.max(LEAST_AGE, oldest(k.pending)) * DAY, 0)));
  high += pace;
  low += cutPayouts ? Math.min(pace, readCut) : pace; // both cut: the unread sum may be all payouts
  if (pool) for (const { pending } of paced) {
    const first = oldest(pending), last = Math.min(...pending.map((r) => r.age)), step = (first - last) / Math.max(1, pending.length - 1);
    const oneGo = step < LEAST_AGE && last >= first - last; // sold together and quiet since: the distance says nothing, the quiet time does
    spans.push({ earliestAt: now, latestAt: now + (oneGo ? Math.max(LEAST_AGE, last) : step) });
  }
  if (cutPayouts && unread) {
    const age = cutPayouts.rows.length ? oldest(cutPayouts.rows) : 0; // the unread ones are older than this
    high += paced.length ? Math.min(unread, pool - pace) : unread;
    if (!cutOthers.length && age >= PAYOUT_MAX - DAY) low += unread;
    (cutOthers.length ? spans : payoutSpans).push({ earliestAt: now, latestAt: now + Math.max(0, PAYOUT_MAX - age) });
  }
  const holds = kinds.flatMap((k) => (k.hold && !k.payout ? [k.hold] : []));
  return {
    status: "ready", low, high, pendingCount: all.length, pendingTotal: read + unread,
    hold: holds.length ? { minMs: Math.min(...holds.map((x) => x.min)), maxMs: Math.max(...holds.map((x) => x.max)) } : null,
    payoutHold: kinds.some((k) => k.payout && k.pending.length) || (!!cutPayouts && unread > 0), extrapolated: paced.length > 0, partial: cut,
    nextArrival: firstDue([...spans, ...payoutSpans], now), payoutArrival: firstDue(payoutSpans, now),
  };
}

// ── the words ──
type Write = (ms: number, dateOnly: boolean) => string;
/** The day is left out when it is today. */
function plain(now: number): Write {
  const midnight = new Date(now).setHours(0, 0, 0, 0), next = new Date(now).setHours(24, 0, 0, 0);
  return (ms, dateOnly) => {
    if (dateOnly) return date(ms);
    return ms >= midnight && ms < next ? clock(ms) : dateTime(ms);
  };
}
function when({ earliestAt, latestAt }: Arrival, now: number, fmt: Write): string {
  const long = latestAt - earliestAt;
  if (latestAt - now <= SOON) return "any time now";
  const end = fmt(latestAt, long >= DAY);
  if (long < DAY && earliestAt - now <= SOON) return `by ${end}`;
  return long <= HOLD_BAND_MS ? `around ${end}` : `between ${fmt(earliestAt, long >= DAY)} and ${end}`;
}
const inDays = (ms: number) => Math.round(ms / DAY * 10) / 10;
function holdText({ minMs, maxMs }: { minMs: number; maxMs: number }): string {
  const min = inDays(minMs), max = inDays(maxMs);
  return maxMs < DAY ? "less than a day" : maxMs - minMs <= HOLD_BAND_MS || min === max ? `about ${many(max, "day")}` : min ? `between ${min} and ${many(max, "day")}` : `up to ${many(max, "day")}`;
}
export function describeEstimate(ready: Ready, now: number, fmt?: Write): { headline: string; lines: string[]; notes: string; pending: string; count: number } {
  const write = fmt ?? plain(now), low = robux(ready.low), high = robux(ready.high), next = ready.nextArrival, payout = ready.payoutArrival, lines: string[] = [], notes: string[] = [];
  if (next && !(payout && next.earliestAt === payout.earliestAt && next.latestAt === payout.latestAt)) lines.push(`Next Robux: probably ${when(next, now, write)}.`);
  if (payout) lines.push(`Next community payout: probably ${when(payout, now, write)}.`);
  if (ready.hold) notes.push(`Your sales seem to stay pending for ${holdText(ready.hold)}.`);
  if (ready.payoutHold) notes.push("Community payouts take 3 to 10 days, larger ones longer.");
  if (ready.partial) notes.push(`Not all of your history could be read. ${ready.extrapolated ? "Part of this estimate comes from how fast your latest sales came in." : "The estimate rests on the transactions that were read and on Roblox's own pending sum."}`);
  return { headline: `${ready.extrapolated ? "About " : ""}${low === high ? low : `${low} to ${high}`} in the next 24 hours`, lines, notes: notes.join(" "), pending: robux(ready.pendingTotal), count: ready.pendingCount };
}

// ── the reading ──
/** Runs what it is handed one after another, the starts at least `gap` ms apart: Roblox limits these records strictly. */
export function makeGate(gap = 700, now: () => number = Date.now, sleep: (ms: number) => Promise<unknown> = wait): <T>(go: () => Promise<T>) => Promise<T> {
  let line: Promise<unknown> = Promise.resolve(), last = -Infinity;
  return (go) => {
    const mine = line.then(async () => {
      const left = Math.min(gap, last + gap - now()); // never more than the gap, also when the computer's clock was set back
      if (left > 0) await sleep(left);
      last = now();
      return go();
    });
    line = mine.catch(() => {});
    return mine;
  };
}

export type Deps = {
  getTypes(): Promise<Flags>; getPage(type: string, cursor: string): Promise<{ data: RawTx[]; nextPageCursor?: string | null }>; getPendingTotal(): Promise<number | null>;
  now?(): number; sleep?(ms: number, signal?: AbortSignal): Promise<unknown>; onProgress?(text: string): void; cancel?: AbortSignal; maxPages?: number;
};
/** `error`: why the first page did not come. */
export type Failed = { status: "failed"; error?: unknown };
type Run = { stop: AbortController; result: Promise<Estimate | Failed>; /** When it was finished. */ at: number | null; tell: Deps["onProgress"]; text: string };
const runs = new Map<string, Run>();
const READING = "Looking up which sales have not paid out yet. Allow a minute or so.";

async function readAll(deps: Deps, run: Run): Promise<Estimate> {
  const { signal } = run.stop, now = deps.now ?? Date.now, sleep = deps.sleep ?? wait, max = deps.maxPages ?? MAX_PAGES;
  let limit = -Infinity; // starts with the records. Until then nothing is waited for: the flags get one try
  const gone = new Promise<never>((_, no) => signal.addEventListener("abort", () => no(signal.reason), { once: true }));
  gone.catch(() => {});
  let doing = "";
  const say = (text: string) => { run.text = text; run.tell?.(text); };
  /** Asks, and asks again after a passing failure. `free`: the time limit does not count. */
  const ask = async <T>(go: () => Promise<T>, free = false): Promise<T> => {
    for (let n = 0, last = 0, waited = 0; ; n++) {
      signal.throwIfAborted();
      say(doing);
      try { return await Promise.race([go(), gone]); } catch (e) {
        signal.throwIfAborted();
        const { status, retryAfter } = (e ?? {}) as { status?: number; retryAfter?: number | null }, named = (retryAfter ?? 0) * 1000;
        const ms = Math.max(WAITS[n] ?? Infinity, named, last + 5000);
        if (!passes(e ?? {}) || named > LONGEST_NAMED || waited + ms > ALL_WAITS || (!free && now() + ms > limit)) throw e;
        say(`${status === 429 ? "Roblox is limiting requests." : "Roblox gave no usable answer."} Trying again in ${many(Math.ceil(ms / 1000), "second")}.`);
        await Promise.race([sleep(ms, signal), gone]);
        last = ms; waited += ms;
      }
    }
  };
  /** The same for what we can do without. */
  const maybe = <T>(go: () => Promise<T>) => ask(go).catch(() => { signal.throwIfAborted(); return null; });

  doing = READING;
  const types = relevantTypes(await maybe(() => deps.getTypes())), histories: History[] = [];
  limit = now() + TIME_LIMIT;
  for (const type of types) {
    const h: History = { type, rows: [], complete: false }, asked = new Set<string>(), veryFirst = !histories.length;
    histories.push(h);
    for (let cursor = "", n = 0; ; n++) {
      if (n >= max || asked.has(cursor) || (n && now() > limit)) { h.truncated = true; break; }
      asked.add(cursor);
      doing = `${READING}${types.length > 1 ? ` Kind ${histories.length} of ${types.length}.` : ""}${n ? ` Page ${n + 1}.` : ""}`;
      let page: Awaited<ReturnType<Deps["getPage"]>>;
      try { page = await ask(() => deps.getPage(type, cursor), veryFirst && !n); } catch (e) {
        if (signal.aborted || (veryFirst && !n)) throw e;
        h.truncated = true; break;
      }
      h.rows.push(...page.data);
      if (!page.nextPageCursor) { h.complete = true; break; }
      // newest first: after a page without a pending row everything is released. A large payout can still be pending behind smaller ones, up to its longest hold.
      if (page.data.length && !page.data.some((r) => r.isPending === true) && (type !== PAYOUT || page.data.some((r) => now() - Date.parse(r.created) > PAYOUT_MAX))) break;
      cursor = page.nextPageCursor;
    }
  }
  const total = histories.some((h) => h.truncated) ? await maybe(() => deps.getPendingTotal()) : null;
  return estimate(histories, now(), total);
}

/** The estimate for this account: the running or the kept one, else a new reading. The latest caller hears the progress: that is the view on screen. */
export function runEstimate(key: string, deps: Deps): Promise<Estimate | Failed> {
  const now = deps.now ?? Date.now, old = runs.get(key);
  if (old && (old.at === null ? !old.stop.signal.aborted : now() - old.at < KEEP)) {
    if (deps.onProgress && old.at === null) { old.tell = deps.onProgress; if (old.text) old.tell(old.text); }
    return old.result;
  }
  const stop = new AbortController(), run = { stop, at: null, tell: deps.onProgress, text: "" } as unknown as Run;
  if (deps.cancel?.aborted) stop.abort();
  else deps.cancel?.addEventListener("abort", () => stop.abort(), { once: true });
  runs.set(key, run);
  return run.result = readAll(deps, run).then((r) => { run.at = now(); return r; }, (error: unknown) => {
    if (runs.get(key) === run) runs.delete(key); // a newer one stays
    return { status: "failed", error };
  });
}
/** Forget what is kept, and stop what is running. */
export function resetEstimate(key: string): void {
  runs.get(key)?.stop.abort();
  runs.delete(key);
}
