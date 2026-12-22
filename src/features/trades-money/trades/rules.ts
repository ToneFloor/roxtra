// Trade rules: they only judge. Nothing here talks to Roblox. The whitelist, the loss limits, "judged once" and the log follow RoGold 2.1.2
// (Alrovi ApS), used with the owner's permission; not covered by ROXTRA's GPL grant.
import { robux } from "../money/format";
import { sidesOf, summarize, type PriceOpts, type TradeDetail } from "../money/sum";

/** null: that rule is off. Stored: keep the shape. */
export type Rules = {
  minGainPct: number | null; maxLossPct: number | null; minRap: number | null; blockedUserIds: number[]; protectedAssetIds: number[]; maxRobuxDemanded: number | null;
  /** A loss of this many Robux or more. */
  maxLossRobux: number | null;
  /** With both loss limits set: is one enough, or must both be crossed? */
  lossMode: "either" | "both";
  /** Partners that are never judged. Names in lower case. */
  whitelistIds: number[]; whitelistNames: string[];
  /** Leave a loss alone when I would receive a projected item. */
  skipProjected: boolean;
  autoDeclineInbound: boolean; autoCancelOutbound: boolean;
};
export const emptyRules = (): Rules => ({
  minGainPct: null, maxLossPct: null, minRap: null, blockedUserIds: [], protectedAssetIds: [], maxRobuxDemanded: null, maxLossRobux: null, lossMode: "either",
  whitelistIds: [], whitelistNames: [], skipProjected: true, autoDeclineInbound: true, autoCancelOutbound: false,
});
const usesValue = (r: Rules): boolean => [r.minGainPct, r.maxLossPct, r.minRap, r.maxLossRobux].some((x) => x !== null);
export const hasAnyRule = (r: Rules): boolean => usesValue(r) || r.maxRobuxDemanded !== null || r.blockedUserIds.length + r.protectedAssetIds.length > 0;

const parts = (v: unknown, split: RegExp): string[] => (Array.isArray(v) ? v.map(String) : String(v ?? "").split(split)).map((s) => s.trim()).filter(Boolean);
/** "1, 2 3;4" or a list. */
export const parseIdList = (v: unknown): number[] => [...new Set(parts(v, /[\s,;]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
/** Commas between; digits are a user id, the rest a user name, with or without @. */
export function parseWhitelist(v: unknown): { ids: number[]; names: string[] } {
  const all = parts(v, /,/).map((s) => s.replace(/^@/, "")).filter(Boolean), isId = (s: string) => /^\d+$/.test(s);
  return { ids: [...new Set(all.filter(isId).map(Number).filter((n) => n > 0 && Number.isFinite(n)))], names: [...new Set(all.filter((s) => !isId(s)).map((s) => s.toLowerCase()))] };
}
export const isWhitelisted = (u: { id: number; name: string }, r: Pick<Rules, "whitelistIds" | "whitelistNames">): boolean => r.whitelistIds.includes(u.id) || r.whitelistNames.includes((u.name ?? "").toLowerCase());

/** Rules out of storage or a form. A form has one `whitelist` text, storage has the two lists. */
export function normalizeRules(raw: unknown): Rules {
  const r = (raw !== null && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown, min: number, max: number) => { const n = v === null || v === undefined || v === "" ? NaN : Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null; };
  const yes = (v: unknown, unset: boolean) => (v === undefined ? unset : v === true || v === "true");
  const list = "whitelist" in r ? parseWhitelist(r.whitelist) : { ids: parseIdList(r.whitelistIds), names: parseWhitelist(r.whitelistNames).names };
  return {
    minGainPct: num(r.minGainPct, -100, 1000), maxLossPct: num(r.maxLossPct, 0, 100), minRap: num(r.minRap, 0, 1e9), blockedUserIds: parseIdList(r.blockedUserIds), protectedAssetIds: parseIdList(r.protectedAssetIds),
    maxRobuxDemanded: num(r.maxRobuxDemanded, 0, 1e9), maxLossRobux: num(r.maxLossRobux, 0, 1e9) || null, lossMode: r.lossMode === "both" ? "both" : "either", whitelistIds: list.ids, whitelistNames: list.names,
    skipProjected: yes(r.skipProjected, true), autoDeclineInbound: yes(r.autoDeclineInbound, true), autoCancelOutbound: yes(r.autoCancelOutbound, false),
  };
}

/** What was changed in a form, put on top of what is saved now, so another tab's new entries stay. `was`: what the form showed. */
export function mergeRules(now: Rules, was: Rules, form: Rules): Rules {
  const out: Record<string, unknown> = { ...now };
  for (const k of Object.keys(form) as (keyof Rules)[]) {
    if (!Array.isArray(form[k])) { if (form[k] !== was[k]) out[k] = form[k]; continue; }
    const mine = form[k] as unknown[], old = was[k] as unknown[], saved = now[k] as unknown[];
    out[k] = [...saved.filter((x) => mine.includes(x) || !old.includes(x)), ...mine.filter((x) => !saved.includes(x) && !old.includes(x))];
  }
  return normalizeRules(out);
}

export type Direction = "inbound" | "outbound";
export type Decision = {
  tradeId: number; userId: number | null; userName: string; decline: boolean; reasons: string[];
  /** What could not be checked, or was left alone on purpose. Shown in the confirm too. */
  notes: string[];
  direction: Direction; giveValue: number | null; receiveValue: number | null; delta: number | null; percent: number | null; skippedProjected: boolean; whitelisted: boolean;
  /** Not judged yet: the values the user chose have not arrived. */
  waiting: boolean;
};
export type EvalCtx = {
  direction?: Direction; price?: PriceOpts; projected?: (assetId: number) => boolean;
  /** Rolimons is on but its values are not here (loading, or it can't be reached): rules about value stay silent instead of guessing. */
  waiting?: boolean;
};
const pct = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}%`;

/** When something is unknown, the rule that needs it doesn't fire. */
export function evaluateTrade(t: TradeDetail, myId: number | null, rules: Rules, ctx: EvalCtx = {}): Decision {
  const direction = ctx.direction ?? "inbound", sides = sidesOf(t, myId);
  const d: Decision = { tradeId: t.id, userId: null, userName: "", decline: false, reasons: [], notes: [], direction, giveValue: null, receiveValue: null, delta: null, percent: null, skippedProjected: false, whitelisted: false, waiting: false };
  const stop = (why: string) => { d.notes.push(`${why}; no rule was applied.`); return d; };
  if (!sides) return stop("Could not tell which side of the trade is yours");
  const { mine, theirs } = sides, names = (list: { name: string; assetId: number }[]) => list.map((a) => a.name || a.assetId).join(", ");
  d.userId = theirs.user.id; d.userName = theirs.user.displayName || theirs.user.name;
  if (direction === "inbound" ? !rules.autoDeclineInbound : !rules.autoCancelOutbound) return stop(`Rules for ${direction === "inbound" ? "incoming" : "outgoing"} trades are switched off`);
  if (isWhitelisted(theirs.user, rules)) { d.whitelisted = true; return stop(`${d.userName} is on your whitelist`); }

  if (rules.blockedUserIds.includes(theirs.user.id)) d.reasons.push(`${d.userName} is on your blocked list`);
  const asked = (mine.userAssets ?? []).filter((a) => rules.protectedAssetIds.includes(a.assetId));
  if (asked.length) d.reasons.push(`Asks for protected item${asked.length > 1 ? "s" : ""}: ${names(asked)}`);
  if (rules.maxRobuxDemanded !== null) {
    if (mine.robux === null) d.notes.push("The Robux you would give could not be read.");
    else if (mine.robux > rules.maxRobuxDemanded) d.reasons.push(`Wants ${robux(mine.robux)} from you (limit ${robux(rules.maxRobuxDemanded)})`);
  }
  if (usesValue(rules) && ctx.waiting) { d.waiting = true; d.notes.push("Rules about value wait for Rolimons values."); }
  else if (usesValue(rules)) values();
  d.decline = d.reasons.length > 0;
  return d;

  function values(): void {
    const s = summarize(t, myId, 0, ctx.price);
    if (!s) return;
    Object.assign(d, { giveValue: s.giveTotal, receiveValue: s.getTotal, delta: s.diff, percent: s.diffPct });
    if (s.verdict === "unknown") {
      const gaps = s.basis === "value" ? s.give.unknownValue + s.get.unknownValue : s.give.unknownRap + s.get.unknownRap;
      d.notes.push(gaps ? `Value rules skipped: ${gaps} item(s) have no ${s.basis === "value" ? "Value or RAP" : "RAP"}.` : "Value rules skipped: the Robux in this trade could not be read.");
      return;
    }
    if (rules.minRap !== null && s.get.unknownRap) d.notes.push("Minimum RAP skipped because an item has no RAP.");
    else if (rules.minRap !== null && s.getRapTotal < rules.minRap) d.reasons.push(`You would receive ${robux(s.getRapTotal)}, below your minimum of ${robux(rules.minRap)}`);
    // I give nothing: there is no percentage, and a gift is no loss
    if (s.diffPct !== null && rules.minGainPct !== null && s.diffPct < rules.minGainPct) d.reasons.push(`Gain ${pct(s.diffPct)} is below your minimum of ${pct(rules.minGainPct)}`);
    const { maxLossPct, maxLossRobux } = rules, loss: string[] = [];
    if (maxLossPct !== null && s.diffPct !== null && s.diffPct < -maxLossPct) loss.push(`Loss ${pct(s.diffPct)} exceeds your limit of ${maxLossPct}%`); // exactly the limit is still fine
    if (maxLossRobux !== null && s.diff <= -maxLossRobux) loss.push(`Loss ${robux(-s.diff)} reaches your Robux threshold of ${robux(maxLossRobux)}`);
    const set = Number(maxLossPct !== null) + Number(maxLossRobux !== null);
    if (loss.length < (rules.lossMode === "both" ? Math.max(1, set) : 1)) return;
    const fake = rules.skipProjected && ctx.projected ? (theirs.userAssets ?? []).filter((a) => ctx.projected?.(a.assetId)) : [];
    if (fake.length) { d.skippedProjected = true; d.notes.push(`Loss rule not applied: you would receive projected item${fake.length > 1 ? "s" : ""} (${names(fake)}).`); return; }
    if (rules.skipProjected && !ctx.projected) d.notes.push("Projected items could not be checked (Rolimons data is not loaded).");
    d.reasons.push(...loss);
  }
}

export const isOpenTrade = (status: unknown): boolean => status === "Open" || status === "Pending" || status === 2;
/** The trades a run would act on: the flagged ones, each once. */
export const batchToDecline = (list: readonly Decision[], direction?: Direction): number[] => [...new Set(list.filter((d) => d.decline && (!direction || (d.direction ?? "inbound") === direction)).map((d) => d.tradeId))];

export const DECLINE_PACE_MS = 300, DECLINE_BACKOFF_CAP_MS = 8000, DECLINE_MAX_RETRIES = 2;
/** The pause before the next try: twice as long after every refusal, or what Roblox asks for. */
export const backoffMs = (hits: number, retryAfterSec = 0): number => Math.min(DECLINE_BACKOFF_CAP_MS, Math.max(retryAfterSec * 1000, DECLINE_PACE_MS * 2 ** Math.max(0, hits)));

// ── the log ──
export const AUDIT_CAP = 200, EVALUATED_CAP = 1000;
export type AuditOutcome = "would-decline" | "would-cancel" | "declined" | "cancelled" | "failed" | "skipped-projected" | "blocked";
/** Stored: keep the shape. Old entries have no direction (inbound) and no numbers. */
export type AuditEntry = {
  at: string; tradeId: number; userId: number | null; userName: string; mode: "dry-run" | "live"; outcome: AuditOutcome; reasons: string[]; direction?: Direction;
  giveValue?: number | null; receiveValue?: number | null; delta?: number | null; percent?: number | null; error?: string;
};
export const wouldOutcome = (d: Direction): AuditOutcome => (d === "outbound" ? "would-cancel" : "would-decline");
export const doneOutcome = (d: Direction): AuditOutcome => (d === "outbound" ? "cancelled" : "declined");
const REAL: readonly AuditOutcome[] = ["declined", "cancelled", "failed", "blocked"];
/** Newest first. What only would have happened is written once; what really happened always. */
export function addAudit(log: readonly AuditEntry[], add: readonly AuditEntry[], cap = AUDIT_CAP): AuditEntry[] {
  const out = [...log], id = (e: AuditEntry) => [e.tradeId, e.mode, e.outcome, ...e.reasons].join("|");
  for (const e of add) if (REAL.includes(e.outcome) || !out.some((x) => id(x) === id(e))) out.unshift(e);
  return out.slice(0, cap);
}
export function auditFor(d: Decision, mode: AuditEntry["mode"], outcome: AuditOutcome, at = new Date().toISOString(), error?: string): AuditEntry {
  return { at, tradeId: d.tradeId, userId: d.userId, userName: d.userName, mode, outcome, reasons: d.reasons, direction: d.direction ?? "inbound", giveValue: d.giveValue ?? null, receiveValue: d.receiveValue ?? null, delta: d.delta ?? null, percent: d.percent ?? null, ...(error ? { error } : {}) };
}
export const skippedAudit = (d: Decision, at?: string): AuditEntry => auditFor({ ...d, reasons: d.notes.filter((n) => /projected/i.test(n)) }, "dry-run", "skipped-projected", at);
export function timeAgo(then: number, now = Date.now()): string {
  const m = Math.floor((now - then) / 60_000);
  return !(m >= 1) ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
}
/** Oldest first; the same list when nothing changed. */
export const markEvaluated = (ids: number[], id: number, cap = EVALUATED_CAP): number[] => (ids.includes(id) ? ids : [...ids, id].slice(-cap));

/** Everything stored for one account under roxtra.tradeRules. */
export type Automation = { rules: Rules; audit: AuditEntry[]; evaluated: number[] };
export function parseAutomation(raw: unknown): Automation {
  const r = (raw !== null && typeof raw === "object" ? raw : {}) as Record<string, unknown>, list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  return { rules: normalizeRules(r.rules), audit: (list(r.audit) as AuditEntry[]).slice(0, AUDIT_CAP), evaluated: list(r.evaluated).filter((n): n is number => typeof n === "number" && Number.isFinite(n)).slice(-EVALUATED_CAP) };
}
