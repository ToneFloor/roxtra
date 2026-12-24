// Judges one trade by the user's limits, and knows the form of what is saved about it. It only computes: no page, no network, no storage.
// What isn't known never flags a trade: that rule stays silent and a note says why.
import { robux } from "../../../core/format";
import { percent } from "../money/format";
import { gapWords, sidesOf, summarize, type PriceOpts, type Summary, type TradeDetail } from "../money/sum";

/** Saved. null: this limit is off. */
export type Rules = {
  minGainPct: number | null; maxLossPct: number | null; minRap: number | null; maxRobuxDemanded: number | null; maxLossRobux: number | null;
  /** Both loss limits set: is one enough, or must both be crossed? */
  lossMode: "either" | "both";
  /** The rules' own list, not Roblox's block list. */
  blockedUserIds: number[]; protectedAssetIds: number[];
  /** Never judged. Names in lower case. */
  whitelistIds: number[]; whitelistNames: string[];
  skipProjected: boolean;
  /** Only whether received and sent trades are judged: nothing is declined by these. */
  autoDeclineInbound: boolean; autoCancelOutbound: boolean;
};
export type Direction = "inbound" | "outbound";
export type Decision = {
  tradeId: number; userId: number | null; userName: string; decline: boolean;
  /** Why it is flagged; what could not be checked or was left alone on purpose. */
  reasons: string[]; notes: string[];
  direction: Direction; giveValue: number | null; receiveValue: number | null; delta: number | null; percent: number | null;
  skippedProjected: boolean; whitelisted: boolean;
  /** Not judged fully yet: ask again later. */
  waiting: boolean;
  /** The one of `notes` that names the projected items, for the log. */
  projectedNote?: string;
};
/** `projected` missing: Rolimons can't be asked. `waiting`: its values are not here yet. */
export type EvalCtx = { direction?: Direction; price?: PriceOpts; projected?: (assetId: number) => boolean; waiting?: boolean };
/** "unknown": nobody knows whether it worked. A version before it shows the word as it is. */
export type AuditOutcome = "would-decline" | "would-cancel" | "declined" | "cancelled" | "failed" | "unknown" | "skipped-projected" | "blocked";
/** Saved. Old entries have no direction (then inbound) and no numbers. */
export type AuditEntry = {
  at: string; tradeId: number; userId: number | null; userName: string; mode: "dry-run" | "live"; outcome: AuditOutcome; reasons: string[];
  direction?: Direction; giveValue?: number | null; receiveValue?: number | null; delta?: number | null; percent?: number | null; error?: string;
};
/** All that is saved for one account. `audit` newest first, `evaluated` (ids of judged trades) oldest first. */
export type Automation = { rules: Rules; audit: AuditEntry[]; evaluated: number[] };

// ── the rules: cleaning and merging ──
export const emptyRules = (): Rules => ({
  minGainPct: null, maxLossPct: null, minRap: null, maxRobuxDemanded: null, maxLossRobux: null, lossMode: "either",
  blockedUserIds: [], protectedAssetIds: [], whitelistIds: [], whitelistNames: [], skipProjected: true, autoDeclineInbound: true, autoCancelOutbound: false,
});
const NUMBERS = ["minRap", "minGainPct", "maxLossPct", "maxLossRobux", "maxRobuxDemanded"] as const;
export function hasAnyRule(r: Rules): boolean {
  if (r.protectedAssetIds.length || r.blockedUserIds.length) return true;
  return NUMBERS.some((k) => typeof r[k] === "number");
}

const record = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? v as Record<string, unknown> : {});
/** Saved data may be damaged: what is no list has no entries. */
function list(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  return [];
}
const words = (v: unknown, gap: RegExp): string[] => (typeof v === "string" ? v.split(gap) : list(v).map((x) => (typeof x === "string" || typeof x === "number" ? String(x) : ""))).map((x) => x.trim());
const isId = (s: string): boolean => /^\d+$/.test(s) && Number(s) > 0 && Number.isSafeInteger(Number(s));

export function parseIdList(v: unknown): number[] {
  const found = new Set<number>();
  for (const word of words(v, /[\s,;]+/)) if (isId(word)) found.add(Number(word));
  return Array.from(found);
}
export function parseWhitelist(v: unknown): { ids: number[]; names: string[] } {
  const all = words(v, /,/).map((x) => x.replace(/^[@\s]+/, "").toLowerCase()).filter(Boolean); // every "@", so that cleaning twice changes nothing
  return { ids: parseIdList(all), names: [...new Set(all.filter((x) => !/^\d+$/.test(x)))] };
}
/** Only spaces, true, lists and the like are no number, though Number() makes a 0 or 1 of them. */
const limit = (v: unknown, least: number, most: number): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isNaN(n) ? null : Math.min(most, Math.max(least, n));
};
const BILLION = 1_000_000_000;
export function normalizeRules(raw: unknown): Rules {
  const r = record(raw), start = emptyRules(), on = (v: unknown, missing: boolean) => (v === undefined || v === null ? missing : v === true || v === "true");
  const white = parseWhitelist(r.whitelist ?? [...list(r.whitelistIds), ...list(r.whitelistNames)]);
  return {
    minGainPct: limit(r.minGainPct, -100, 1000), maxLossPct: limit(r.maxLossPct, 0, 100), minRap: limit(r.minRap, 0, BILLION), maxRobuxDemanded: limit(r.maxRobuxDemanded, 0, BILLION),
    maxLossRobux: limit(r.maxLossRobux, 0, BILLION) || null, // 0 would flag every even trade
    lossMode: r.lossMode === "both" ? "both" : "either",
    blockedUserIds: parseIdList(r.blockedUserIds), protectedAssetIds: parseIdList(r.protectedAssetIds), whitelistIds: white.ids, whitelistNames: white.names,
    skipProjected: on(r.skipProjected, start.skipProjected), autoDeclineInbound: on(r.autoDeclineInbound, start.autoDeclineInbound), autoCancelOutbound: on(r.autoCancelOutbound, start.autoCancelOutbound),
  };
}
/** An id is a number and a name a text, so one set holds both. */
export function isWhitelisted(who: { id: number; name: string }, { whitelistIds, whitelistNames }: Pick<Rules, "whitelistIds" | "whitelistNames">): boolean {
  const spared = new Set<number | string>([...whitelistNames, ...whitelistIds]);
  return spared.has(who.id) || (who.name ? spared.has(who.name.toLowerCase()) : false);
}

/** What the user changed in the form (`was` to `form`), done to what is saved now: a protected item another tab added meanwhile must not get lost. */
export function mergeRules(now: Rules, was: Rules, form: Rules): Rules {
  const merge = (n: unknown, w: unknown, f: unknown): unknown => (Array.isArray(n) && Array.isArray(w) && Array.isArray(f)
    ? [...new Set([...n.filter((x) => f.includes(x) || !w.includes(x)), ...f.filter((x) => !w.includes(x))])] : f !== w ? f : n);
  return Object.fromEntries((Object.keys(emptyRules()) as (keyof Rules)[]).map((k) => [k, merge(now[k], was[k], form[k])])) as Rules;
}

// ── judging ──
/** 70 of 1,000 is 7.000000000000001% for a computer. Less than this is no difference. */
const HAIR = 1e-9;
/** A limit as it was set: every place it has, 0.0000001 too, and never "-0". */
const exact = (n: number): string => (n || 0).toLocaleString("en-US", { maximumFractionDigits: 20 });
/** The result in percent, with as many places as it takes to stand on its own side of the limit: 7.22 as 7.2 would seem to keep a limit of 7.21. */
function beside(result: number, limit: number): string {
  let places = 1;
  while (places < 12 && Math.sign(Number(result.toFixed(places)) - limit) !== Math.sign(result - limit)) places++;
  return places === 1 ? percent(result) : `${result > 0 ? "+" : ""}${result.toFixed(places)}%`;
}
/** A limit may have parts of a Robux; rounded, it could read the same as the result. */
const amount = (n: number): string => { const part = exact(n).split(".")[1]; return part ? `${robux(Math.trunc(n))}.${part}` : robux(n); };
/** The names of the items whose id passes, each item once. */
function namesWhere(items: readonly { assetId: number; name: string }[], passes: (assetId: number) => boolean): string[] {
  const found = new Map<number, string>();
  for (const { assetId, name } of items) if (passes(assetId)) found.set(assetId, name || `item ${assetId}`);
  return [...found.values()];
}

export function evaluateTrade(t: TradeDetail, myId: number | null, rules: Rules, ctx: EvalCtx = {}): Decision {
  const direction = ctx.direction ?? "inbound", sides = sidesOf(t, myId), them = sides?.theirs.user;
  const d: Decision = { tradeId: t.id, userId: them?.id ?? null, userName: them?.displayName || them?.name || "", decline: false, reasons: [], notes: [], direction,
    giveValue: null, receiveValue: null, delta: null, percent: null, skippedProjected: false, whitelisted: false, waiting: false };
  const { reasons, notes } = d, unjudged = (why: string, more: Partial<Decision> = {}): Decision => ({ ...d, notes: [why], ...more });
  if (!sides || !them) return unjudged("Couldn't tell which side of this trade is yours, so no rule was applied.");
  if (!(direction === "outbound" ? rules.autoCancelOutbound : rules.autoDeclineInbound)) return unjudged(`Rules for ${direction === "outbound" ? "sent" : "received"} trades are switched off.`);
  if (isWhitelisted(them, rules)) return unjudged("This person is on your whitelist, so no rule was applied.", { whitelisted: true });
  if (!them.name && rules.whitelistNames.length) return unjudged("Roblox did not give this person's user name. They may be on your whitelist, so no rule was applied yet.", { waiting: true });

  if (rules.blockedUserIds.includes(them.id)) reasons.push(`${d.userName || `user ${them.id}`} is on your list of blocked users`);
  const guarded = new Set(rules.protectedAssetIds), kept = namesWhere(sides.mine.userAssets, (id) => guarded.has(id));
  if (kept.length) reasons.push(`you would give ${kept.length > 1 ? "protected items" : "a protected item"}: ${kept.join(", ")}`);
  if (rules.maxRobuxDemanded !== null) {
    const asked = sides.mine.robux;
    if (typeof asked !== "number" || !(asked >= 0)) notes.push("The Robux you would give couldn't be read, so your limit for them was not checked.");
    else if (asked > rules.maxRobuxDemanded) reasons.push(`you would give ${amount(asked)}, but ${amount(rules.maxRobuxDemanded)} is the most you allow`);
  }
  judgeValue(d, t, myId, rules, ctx);
  d.decline = reasons.length > 0;
  return d;
}
/** What both sides are worth, or in words what is missing for that. */
function weigh(t: TradeDetail, myId: number | null, price?: PriceOpts): string | (Summary & { diffPct: number }) {
  const all = summarize(t, myId, 0, price);
  if (!all) return "a side is missing";
  const { diffPct, verdict, basis, give, get } = all;
  return verdict === "unknown" || diffPct === null ? gapWords([give, get], basis) : { ...all, diffPct };
}
/** The four rules about value. Adds to `d`. */
function judgeValue(d: Decision, t: TradeDetail, myId: number | null, { minGainPct, maxLossPct, minRap, maxLossRobux, lossMode, skipProjected }: Rules, ctx: EvalCtx): void {
  const { reasons, notes } = d;
  if ([minGainPct, maxLossPct, minRap, maxLossRobux].every((n) => n === null)) return;
  if (ctx.waiting) { d.waiting = true; notes.push("Rules about value wait for the values from Rolimons."); return; }
  const s = weigh(t, myId, ctx.price);
  if (typeof s === "string") { notes.push(`Rules about value were not applied: ${s}.`); return; }
  ({ diff: d.delta, diffPct: d.percent, giveTotal: d.giveValue, getTotal: d.receiveValue } = s);

  if (minRap !== null) {
    if (s.get.unknownRap) notes.push("Something you would receive has no RAP, so your least RAP was not checked.");
    else if (s.getRapTotal < minRap) reasons.push(`you would receive ${amount(s.getRapTotal)} in RAP and Robux, but want ${amount(minRap)} or more`);
  }
  if (minGainPct !== null && s.diffPct < minGainPct - HAIR) reasons.push(`the result of ${beside(s.diffPct, minGainPct)} misses your smallest gain of ${exact(minGainPct)}%`);

  const loss = -s.diff, lossPct = -s.diffPct, crossed: string[] = [];
  if (loss <= 0) return;
  if (maxLossPct !== null && lossPct > maxLossPct + HAIR) crossed.push(`a loss of ${beside(lossPct, maxLossPct).replace("+", "")} goes past the ${exact(maxLossPct)}% you accept`);
  if (maxLossRobux !== null && loss >= maxLossRobux) crossed.push(`a loss of ${amount(loss)} reaches your limit of ${amount(maxLossRobux)}`);
  const needed = lossMode === "both" && maxLossPct !== null && maxLossRobux !== null ? 2 : 1;
  if (crossed.length < needed) return;
  if (skipProjected) {
    const pushed = ctx.projected && namesWhere(sidesOf(t, myId)!.theirs.userAssets, ctx.projected);
    if (pushed?.length) {
      d.skippedProjected = true;
      d.projectedNote = `The loss was left alone because you would receive ${pushed.length > 1 ? "projected items" : "a projected item"}: ${pushed.join(", ")}.`;
      notes.push(d.projectedNote);
      return;
    }
    if (!pushed) notes.push("Without Rolimons nobody could check whether you would receive a projected item.");
  }
  reasons.push(...crossed);
}

export const isOpenTrade = (status: unknown): boolean => status === "Open" || status === "Pending" || status === 2;
/** Decisions of old versions have no direction: inbound. */
export function batchToDecline(judged: readonly Decision[], only?: Direction): number[] {
  const ids = new Set<number>();
  for (const { tradeId, decline, direction: way } of judged) {
    const wanted = !only || only === (way ?? "inbound");
    if (decline && wanted) ids.add(tradeId);
  }
  return Array.from(ids);
}

// ── the pace of a run ──
/** Three dozen trades cost under half a minute of pauses: short enough to keep watching. */
export const DECLINE_PACE_MS = 700;
/** The window shows no movement meanwhile: longer looks broken. */
export const DECLINE_BACKOFF_CAP_MS = 15_000;
/** Only after a clear "slow down" (429). */
export const DECLINE_MAX_RETRIES = 3;
export function backoffMs(refusals: number, askedSec = 0): number {
  let wait = DECLINE_PACE_MS;
  for (let left = refusals; left > 0 && wait < DECLINE_BACKOFF_CAP_MS; left--) wait += wait;
  if (askedSec * 1000 > wait) wait = askedSec * 1000;
  return wait > DECLINE_BACKOFF_CAP_MS ? DECLINE_BACKOFF_CAP_MS : wait;
}

// ── the log ──
/** All of it is written again at each change, so not thousands. Never lower: that would delete entries people have. */
export const AUDIT_CAP = 500;
export const EVALUATED_CAP = 5000;
/** Roblox knows one request for both; the log calls it by who sent the trade. */
const CALLED: Record<Direction, { planned: AuditOutcome; sent: AuditOutcome }> = {
  inbound: { planned: "would-decline", sent: "declined" },
  outbound: { planned: "would-cancel", sent: "cancelled" },
};
/** Decisions of old versions have no direction: inbound. */
const called = (way?: Direction) => CALLED[way ?? "inbound"];
export const wouldOutcome = (d: Direction): AuditOutcome => called(d).planned;
export const doneOutcome = (d: Direction): AuditOutcome => called(d).sent;
export const auditFor = (d: Decision, mode: AuditEntry["mode"], outcome: AuditOutcome, at = new Date().toISOString(), error?: string): AuditEntry => ({
  at, tradeId: d.tradeId, userId: d.userId, userName: d.userName, mode, outcome, reasons: d.reasons, direction: d.direction,
  giveValue: d.giveValue, receiveValue: d.receiveValue, delta: d.delta, percent: d.percent, ...(error === undefined ? {} : { error }),
});
export const skippedAudit = (d: Decision, at?: string): AuditEntry => ({ ...auditFor(d, "dry-run", "skipped-projected", at), reasons: d.projectedNote ? [d.projectedNote] : [] });

/** What only would have happened is written once; what did happen always. */
const ONCE: readonly AuditOutcome[] = ["would-decline", "would-cancel", "skipped-projected"];
const same = (a: AuditEntry, b: AuditEntry): boolean => a.tradeId === b.tradeId && a.mode === b.mode && a.outcome === b.outcome && JSON.stringify(a.reasons) === JSON.stringify(b.reasons);
export function addAudit(log: readonly AuditEntry[], add: readonly AuditEntry[], cap = AUDIT_CAP): AuditEntry[] {
  const all = [...log];
  for (const e of add) if (!ONCE.includes(e.outcome) || !all.some((x) => same(x, e))) all.unshift(e);
  return all.slice(0, cap);
}
/** The very same list when the id is in it: then nothing needs saving. */
export function markEvaluated(judged: number[], tradeId: number, most = EVALUATED_CAP): number[] {
  if (judged.includes(tradeId)) return judged;
  const tooMany = Math.max(0, judged.length + 1 - most);
  return judged.slice(tooMany).concat(tradeId);
}

/** One damaged entry must not break the log, so it is dropped. A strange time or outcome does no harm. */
const isEntry = (v: unknown): v is AuditEntry => { const e = record(v); return Number.isFinite(e.tradeId) && Array.isArray(e.reasons); };
export function parseAutomation(raw: unknown): Automation {
  const a = record(raw);
  return { rules: normalizeRules(a.rules), audit: list(a.audit).filter(isEntry).slice(0, AUDIT_CAP), evaluated: list(a.evaluated).filter((x): x is number => Number.isFinite(x)).slice(-EVALUATED_CAP) };
}
