// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js (Trade Automation: whitelist L6/$6, thresholds O6, evaluated ids T6/Qv, audit store, run loop G6)
// Trade rules + dry-run decision engine. Pure logic (storage helpers at the bottom only touch
// chrome.storage when called). Verified by test/unit/tradeRules.test.mjs.
// Nothing here talks to Roblox: it only decides, the caller acts (and only on a user click).
import { summarize, type PriceOpts, type TradeDetail } from "./trade";
import { readScoped, writeScoped, type Area } from "./userScope";

export type Rules = {
  /** Decline when the gain is below this % (0 = never accept a loss). null = rule off. */
  minGainPct: number | null;
  /** Decline when the loss is bigger than this %. null = rule off. */
  maxLossPct: number | null;
  /** Decline when the RAP of what you would receive is below this. null = rule off. */
  minRap: number | null;
  /** Decline anything from these user ids. */
  blockedUserIds: number[];
  /** Decline any trade that asks for one of these asset ids from you. */
  protectedAssetIds: number[];
  /** Decline when the other side wants more than this many Robux from you. null = rule off. */
  maxRobuxDemanded: number | null;
  /** RoGold "Loss threshold (Robux)": flag a trade that loses this many Robux or more. null = rule off (0 means off too, as in RoGold). */
  maxLossRobux: number | null;
  /** RoGold "Trigger when": with both loss thresholds set, "either" flags when one is crossed, "both" only when both are. */
  lossMode: "either" | "both";
  /** RoGold whitelist: trades from these partners are never judged (ids, and lower-case usernames). */
  whitelistIds: number[];
  whitelistNames: string[];
  /** RoGold "Skip trades whose received items are projected": a loss-threshold hit is not acted on when you would receive a projected item (needs Rolimons). */
  skipProjected: boolean;
  /** RoGold autoDeclineInbound / autoCancelOutbound: which direction the rules apply to. */
  autoDeclineInbound: boolean;
  autoCancelOutbound: boolean;
};

export const emptyRules = (): Rules => ({
  minGainPct: null, maxLossPct: null, minRap: null, blockedUserIds: [], protectedAssetIds: [], maxRobuxDemanded: null,
  maxLossRobux: null, lossMode: "either", whitelistIds: [], whitelistNames: [], skipProjected: true, autoDeclineInbound: true, autoCancelOutbound: false,
});

export const hasAnyRule = (r: Rules) =>
  r.minGainPct !== null || r.maxLossPct !== null || r.minRap !== null || r.maxRobuxDemanded !== null || r.maxLossRobux !== null ||
  r.blockedUserIds.length > 0 || r.protectedAssetIds.length > 0;

/** RoGold's whitelist parser: comma separated, digits = user id, anything else = username (case-insensitive). A leading @ is ignored. */
export function parseWhitelist(v: unknown): { ids: number[]; names: string[] } {
  const parts = Array.isArray(v) ? v.map(String) : String(v ?? "").split(",");
  const ids: number[] = [], names: string[] = [];
  for (const p of parts) {
    const s = p.trim().replace(/^@/, "");
    if (!s) continue;
    if (/^\d+$/.test(s)) { const n = Number(s); if (Number.isFinite(n) && n > 0 && !ids.includes(n)) ids.push(n); }
    else if (!names.includes(s.toLowerCase())) names.push(s.toLowerCase());
  }
  return { ids, names };
}
export const isWhitelisted = (u: { id: number; name: string }, r: Pick<Rules, "whitelistIds" | "whitelistNames">) =>
  r.whitelistIds.includes(u.id) || r.whitelistNames.includes((u.name ?? "").toLowerCase());

const num = (v: unknown, min: number, max: number): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
};
/** Positive integers from "1, 2 3;4" (or an array), deduped, order kept. */
export function parseIdList(v: unknown): number[] {
  const parts = Array.isArray(v) ? v : String(v ?? "").split(/[\s,;]+/);
  const out: number[] = [];
  for (const p of parts) {
    const n = Number(p);
    if (Number.isInteger(n) && n > 0 && !out.includes(n)) out.push(n);
  }
  return out;
}
/** Make anything read from storage / a form into a valid Rules object. */
export function normalizeRules(raw: unknown): Rules {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  // A form sends one "whitelist" string; stored rules carry the already split arrays.
  const wl = "whitelist" in r ? parseWhitelist(r.whitelist) : { ids: parseIdList(r.whitelistIds), names: parseWhitelist(r.whitelistNames).names };
  const lossRobux = num(r.maxLossRobux, 0, 1e9);
  return {
    maxLossRobux: lossRobux ? lossRobux : null,
    lossMode: r.lossMode === "both" ? "both" : "either",
    whitelistIds: wl.ids, whitelistNames: wl.names,
    skipProjected: r.skipProjected === undefined ? true : r.skipProjected === true || r.skipProjected === "true",
    autoDeclineInbound: r.autoDeclineInbound === undefined ? true : r.autoDeclineInbound === true || r.autoDeclineInbound === "true",
    autoCancelOutbound: r.autoCancelOutbound === true || r.autoCancelOutbound === "true",
    minGainPct: num(r.minGainPct, -100, 1000),
    maxLossPct: num(r.maxLossPct, 0, 100),
    minRap: num(r.minRap, 0, 1e9),
    blockedUserIds: parseIdList(r.blockedUserIds),
    protectedAssetIds: parseIdList(r.protectedAssetIds),
    maxRobuxDemanded: num(r.maxRobuxDemanded, 0, 1e9),
  };
}

export type Decision = {
  tradeId: number; userId: number | null; userName: string;
  /** true = at least one rule says decline. */
  decline: boolean;
  reasons: string[];
  /** Rules that could not be checked (e.g. missing RAP). Never causes a decline. */
  notes: string[];
  /** Which list the trade came from; for "outbound" a flagged trade is cancelled, not declined. */
  direction: Direction;
  /** Totals on the basis used (RAP, or Rolimons Value when loaded), Robux you receive after the 30% tax. null = not computed. */
  giveValue: number | null; receiveValue: number | null; delta: number | null; percent: number | null;
  /** RoGold "skipped-projected": a loss threshold was crossed but a received item is projected, so it was not acted on. */
  skippedProjected: boolean;
  /** The partner is on the whitelist: no rule was applied. */
  whitelisted: boolean;
};
export type Direction = "inbound" | "outbound";
/** What the evaluation can use besides the trade itself. */
export type EvalCtx = {
  direction?: Direction;
  /** Rolimons pricing from summarize() (undefined = RAP only). */
  price?: PriceOpts;
  /** true when Rolimons marks the asset as projected (undefined = no Rolimons data, nothing can be skipped). */
  projected?: (assetId: number) => boolean;
};

const R = (n: number) => `R$ ${Math.round(n).toLocaleString()}`;
const pct = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}%`;

/**
 * Evaluate one inbound trade against the rules. Conservative on purpose: if we cannot tell which
 * side is the viewer, or RAP data is missing, value rules are skipped (noted) and never decline.
 */
export function evaluateTrade(t: TradeDetail, myId: number | null, rules: Rules, ctx: EvalCtx = {}): Decision {
  const direction = ctx.direction ?? "inbound";
  const d: Decision = {
    tradeId: t.id, userId: null, userName: "", decline: false, reasons: [], notes: [], direction,
    giveValue: null, receiveValue: null, delta: null, percent: null, skippedProjected: false, whitelisted: false,
  };
  const mineIdx = myId == null ? -1 : (t.offers ?? []).findIndex((o) => o.user.id === myId);
  if (!t.offers || t.offers.length < 2 || mineIdx < 0) {
    d.notes.push("Could not tell which side of the trade is yours; no rule was applied.");
    return d;
  }
  const mine = t.offers[mineIdx], theirs = t.offers[mineIdx === 0 ? 1 : 0];
  d.userId = theirs.user.id; d.userName = theirs.user.displayName || theirs.user.name;
  // RoGold's direction switches (autoDeclineInbound / autoCancelOutbound): a switched-off direction is never judged.
  if (direction === "inbound" ? !rules.autoDeclineInbound : !rules.autoCancelOutbound) {
    d.notes.push(direction === "inbound" ? "Rules for incoming trades are switched off; no rule was applied." : "Rules for outgoing trades are switched off; no rule was applied.");
    return d;
  }
  // RoGold whitelist: a whitelisted partner is skipped before any rule runs.
  if (isWhitelisted(theirs.user, rules)) {
    d.whitelisted = true; d.notes.push(`${d.userName} is on your whitelist; no rule was applied.`);
    return d;
  }

  if (rules.blockedUserIds.includes(theirs.user.id)) d.reasons.push(`${d.userName} is on your blocked list`);

  const asked = (mine.userAssets ?? []).filter((a) => rules.protectedAssetIds.includes(a.assetId));
  if (asked.length) d.reasons.push(`Asks for protected item${asked.length > 1 ? "s" : ""}: ${asked.map((a) => a.name || a.assetId).join(", ")}`);

  const giveRobux = Math.max(0, mine.robux ?? 0);
  if (rules.maxRobuxDemanded !== null && giveRobux > rules.maxRobuxDemanded)
    d.reasons.push(`Wants ${R(giveRobux)} from you (limit ${R(rules.maxRobuxDemanded)})`);

  const valueRules = rules.minGainPct !== null || rules.maxLossPct !== null || rules.minRap !== null || rules.maxLossRobux !== null;
  if (valueRules) {
    const s = summarize(t, myId, 0, ctx.price)!;
    const unknown = s.basis === "value" ? s.give.unknownValue + s.get.unknownValue : s.give.unknownRap + s.get.unknownRap;
    const what = s.basis === "value" ? "Value or RAP" : "RAP";
    d.giveValue = s.giveTotal; d.receiveValue = s.getTotal; d.delta = s.diff; d.percent = s.diffPct;
    if (unknown > 0) {
      d.notes.push(`Value rules skipped: ${unknown} item(s) have no ${what}.`);
    } else {
      if (rules.minRap !== null && s.getRapTotal < rules.minRap)
        d.reasons.push(`You would receive ${R(s.getRapTotal)}, below your minimum of ${R(rules.minRap)}`);
      // diffPct is null when you give nothing: a gift passes the percentage rules.
      if (s.diffPct !== null && rules.minGainPct !== null && s.diffPct < rules.minGainPct)
        d.reasons.push(`Gain ${pct(s.diffPct)} is below your minimum of ${pct(rules.minGainPct)}`);
      // Loss thresholds (RoGold O6): percent and Robux, "either" or "both" must be crossed. The percent limit keeps
      // Roxtra's strict "worse than" meaning; the Robux threshold is RoGold's (a loss of that much or more).
      const pctSet = rules.maxLossPct !== null, robSet = rules.maxLossRobux !== null;
      const pctHit = pctSet && s.diffPct !== null && s.diffPct < -rules.maxLossPct!;
      const robHit = robSet && s.diff <= -rules.maxLossRobux!;
      const trigger = rules.lossMode === "both" ? (!pctSet || pctHit) && (!robSet || robHit) && (pctHit || robHit) : pctHit || robHit;
      if (trigger) {
        const loss: string[] = [];
        if (pctHit) loss.push(`Loss ${pct(s.diffPct!)} exceeds your limit of ${rules.maxLossPct}%`);
        if (robHit) loss.push(`Loss ${R(-s.diff)} reaches your Robux threshold of ${R(rules.maxLossRobux!)}`);
        // RoGold filterProjected: a loss-threshold hit is not acted on when a received item is projected / manipulated.
        const projectedIn = rules.skipProjected && ctx.projected ? (theirs.userAssets ?? []).filter((a) => ctx.projected!(a.assetId)) : [];
        if (projectedIn.length) {
          d.skippedProjected = true;
          d.notes.push(`Loss rule not applied: you would receive projected item${projectedIn.length > 1 ? "s" : ""} (${projectedIn.map((a) => a.name || a.assetId).join(", ")}).`);
        } else {
          if (rules.skipProjected && !ctx.projected) d.notes.push("Projected items could not be checked (Rolimons data is not loaded).");
          d.reasons.push(...loss);
        }
      }
    }
  }
  d.decline = d.reasons.length > 0;
  return d;
}

/** The trade ids a live batch would decline: exactly the decisions flagged `decline`, once each. */
export const batchToDecline = (ds: Decision[], direction?: Direction): number[] =>
  [...new Set(ds.filter((d) => d.decline && (!direction || (d.direction ?? "inbound") === direction)).map((d) => d.tradeId))];

/** RoGold only judges open trades (E6): Open, Pending, or the numeric status 2. */
export const isOpenTrade = (status: unknown) => status === "Open" || status === "Pending" || status === 2;

/** Pause before the next decline of a live batch (ms): base pace, doubled for every rate-limit hit, capped. */
export const DECLINE_PACE_MS = 300, DECLINE_BACKOFF_CAP_MS = 8000, DECLINE_MAX_RETRIES = 2;
export const backoffMs = (rateLimitHits: number, retryAfterSec = 0) =>
  Math.min(DECLINE_BACKOFF_CAP_MS, Math.max(retryAfterSec * 1000, DECLINE_PACE_MS * 2 ** Math.max(0, rateLimitHits)));

// ── Audit log ────────────────────────────────────────────────────────────────
export const AUDIT_CAP = 200;
/** RoGold records: declined, cancelled, dry-run-skipped, skipped-projected, failed. Roxtra names: would-decline / would-cancel for dry runs. */
export type AuditOutcome = "would-decline" | "would-cancel" | "declined" | "cancelled" | "failed" | "skipped-projected" | "blocked";
export type AuditEntry = {
  at: string; tradeId: number; userId: number | null; userName: string;
  mode: "dry-run" | "live";
  outcome: AuditOutcome;
  reasons: string[];
  /** Added with the RoGold port; entries stored before it have none (read as inbound). */
  direction?: Direction;
  giveValue?: number | null; receiveValue?: number | null; delta?: number | null; percent?: number | null;
  /** Why a live action failed (RoGold stores the error message). */
  error?: string;
};

/** What a dry run would do / what a live action did, by direction. */
export const wouldOutcome = (dir: Direction): AuditOutcome => (dir === "outbound" ? "would-cancel" : "would-decline");
export const doneOutcome = (dir: Direction): AuditOutcome => (dir === "outbound" ? "cancelled" : "declined");

// Dry-run style entries are logged once per trade+reasons; real outcomes (declined, failed, ...) are always logged.
const ONCE: AuditOutcome[] = ["would-decline", "would-cancel", "skipped-projected"];
/** Newest first, capped. A repeat dry-run entry (same trade, mode, outcome and reasons) is not logged twice. */
export function addAudit(log: AuditEntry[], entries: AuditEntry[], cap = AUDIT_CAP): AuditEntry[] {
  const out = [...log];
  for (const e of entries) {
    if (ONCE.includes(e.outcome) && out.some((x) => x.tradeId === e.tradeId && x.mode === e.mode && x.outcome === e.outcome && x.reasons.join("|") === e.reasons.join("|"))) continue;
    out.unshift(e);
  }
  return out.slice(0, cap);
}

export const auditFor = (d: Decision, mode: AuditEntry["mode"], outcome: AuditEntry["outcome"], at = new Date().toISOString(), error?: string): AuditEntry => {
  const e: AuditEntry = { at, tradeId: d.tradeId, userId: d.userId, userName: d.userName, mode, outcome, reasons: d.reasons, direction: d.direction ?? "inbound",
    giveValue: d.giveValue ?? null, receiveValue: d.receiveValue ?? null, delta: d.delta ?? null, percent: d.percent ?? null };
  if (error) e.error = error;
  return e;
};
/** The audit row for a loss rule that was crossed but not acted on because a received item is projected. */
export const skippedAudit = (d: Decision, at = new Date().toISOString()): AuditEntry =>
  auditFor({ ...d, reasons: d.notes.filter((n) => /projected/i.test(n)) }, "dry-run", "skipped-projected", at);

/** RoGold's "5m ago" label (M6). */
export function timeAgo(then: number, now = Date.now()): string {
  const ms = now - then;
  if (!(ms >= 60_000)) return "just now";
  const m = Math.floor(ms / 60_000);
  if (m < 60) return `${m}m ago`;
  const hrs = Math.floor(m / 60);
  return hrs < 24 ? `${hrs}h ago` : `${Math.floor(hrs / 24)}d ago`;
}

// ── "Judged once" memory (RoGold rgu_trade_automation_evaluated_ids: 1000 ids, oldest dropped first) ──
export const EVALUATED_CAP = 1000;
/** Oldest first. Adds `id` when new and drops the oldest ids past the cap; returns the same array when nothing changed. */
export function markEvaluated(ids: number[], id: number, cap = EVALUATED_CAP): number[] {
  if (ids.includes(id)) return ids;
  const out = [...ids, id];
  return out.length > cap ? out.slice(out.length - cap) : out;
}

// ── Storage (own key, separate from settings) ────────────────────────────────
const KEY = "roxtra.tradeRules";
/** `evaluated` = trade ids already judged under the current rules (cleared whenever the rules are saved). */
export type Automation = { rules: Rules; audit: AuditEntry[]; evaluated?: number[] };

// Rules, audit log and evaluated ids belong to ONE Roblox account (key roxtra.tradeRules@<user id>). `userId` unknown (logged out):
// nothing is read (empty rules) and nothing is saved. The caller runs migrateGroup(G_TRADERULES) first (src/shared/userData.ts).
export const AUTOMATION_KEY = KEY;
const area = () => chrome.storage.local as unknown as Area;
export async function loadAutomation(userId: unknown): Promise<Automation> {
  const got = (await readScoped(area(), userId, [KEY]))?.[KEY] as { rules?: unknown; audit?: unknown; evaluated?: unknown } | undefined;
  const ev = Array.isArray(got?.evaluated) ? (got!.evaluated as unknown[]).filter((n): n is number => typeof n === "number" && Number.isFinite(n)).slice(-EVALUATED_CAP) : [];
  return { rules: normalizeRules(got?.rules), audit: Array.isArray(got?.audit) ? (got!.audit as AuditEntry[]).slice(0, AUDIT_CAP) : [], evaluated: ev };
}
export async function saveAutomation(userId: unknown, a: Automation): Promise<boolean> {
  return writeScoped(area(), userId, { [KEY]: { rules: normalizeRules(a.rules), audit: a.audit.slice(0, AUDIT_CAP), evaluated: (a.evaluated ?? []).slice(-EVALUATED_CAP) } });
}
