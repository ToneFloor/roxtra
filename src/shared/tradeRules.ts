// Trade rules + dry-run decision engine. Pure logic (storage helpers at the bottom only touch
// chrome.storage when called). Verified by test/unit/tradeRules.test.mjs.
// Nothing here talks to Roblox: it only decides, the caller acts (and only on a user click).
import { summarize, type TradeDetail } from "./trade";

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
};

export const emptyRules = (): Rules => ({
  minGainPct: null, maxLossPct: null, minRap: null, blockedUserIds: [], protectedAssetIds: [], maxRobuxDemanded: null,
});

export const hasAnyRule = (r: Rules) =>
  r.minGainPct !== null || r.maxLossPct !== null || r.minRap !== null || r.maxRobuxDemanded !== null ||
  r.blockedUserIds.length > 0 || r.protectedAssetIds.length > 0;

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
  return {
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
};

const R = (n: number) => `R$ ${Math.round(n).toLocaleString()}`;
const pct = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}%`;

/**
 * Evaluate one inbound trade against the rules. Conservative on purpose: if we cannot tell which
 * side is the viewer, or RAP data is missing, value rules are skipped (noted) and never decline.
 */
export function evaluateTrade(t: TradeDetail, myId: number | null, rules: Rules): Decision {
  const d: Decision = { tradeId: t.id, userId: null, userName: "", decline: false, reasons: [], notes: [] };
  const mineIdx = myId == null ? -1 : (t.offers ?? []).findIndex((o) => o.user.id === myId);
  if (!t.offers || t.offers.length < 2 || mineIdx < 0) {
    d.notes.push("Could not tell which side of the trade is yours; no rule was applied.");
    return d;
  }
  const mine = t.offers[mineIdx], theirs = t.offers[mineIdx === 0 ? 1 : 0];
  d.userId = theirs.user.id; d.userName = theirs.user.displayName || theirs.user.name;

  if (rules.blockedUserIds.includes(theirs.user.id)) d.reasons.push(`${d.userName} is on your blocked list`);

  const asked = (mine.userAssets ?? []).filter((a) => rules.protectedAssetIds.includes(a.assetId));
  if (asked.length) d.reasons.push(`Asks for protected item${asked.length > 1 ? "s" : ""}: ${asked.map((a) => a.name || a.assetId).join(", ")}`);

  const giveRobux = Math.max(0, mine.robux ?? 0);
  if (rules.maxRobuxDemanded !== null && giveRobux > rules.maxRobuxDemanded)
    d.reasons.push(`Wants ${R(giveRobux)} from you (limit ${R(rules.maxRobuxDemanded)})`);

  const valueRules = rules.minGainPct !== null || rules.maxLossPct !== null || rules.minRap !== null;
  if (valueRules) {
    const s = summarize(t, myId, 0)!;
    const unknown = s.give.unknownRap + s.get.unknownRap;
    if (unknown > 0) {
      d.notes.push(`Value rules skipped: ${unknown} item(s) have no RAP.`);
    } else {
      if (rules.minRap !== null && s.getTotal < rules.minRap)
        d.reasons.push(`You would receive ${R(s.getTotal)}, below your minimum of ${R(rules.minRap)}`);
      // diffPct is null when you give nothing: a gift passes the percentage rules.
      if (s.diffPct !== null) {
        if (rules.minGainPct !== null && s.diffPct < rules.minGainPct)
          d.reasons.push(`Gain ${pct(s.diffPct)} is below your minimum of ${pct(rules.minGainPct)}`);
        if (rules.maxLossPct !== null && s.diffPct < -rules.maxLossPct)
          d.reasons.push(`Loss ${pct(s.diffPct)} exceeds your limit of ${rules.maxLossPct}%`);
      }
    }
  }
  d.decline = d.reasons.length > 0;
  return d;
}

/** The trade ids a live batch would decline: exactly the decisions flagged `decline`, once each. */
export const batchToDecline = (ds: Decision[]): number[] => [...new Set(ds.filter((d) => d.decline).map((d) => d.tradeId))];

// ── Audit log ────────────────────────────────────────────────────────────────
export const AUDIT_CAP = 200;
export type AuditEntry = {
  at: string; tradeId: number; userId: number | null; userName: string;
  mode: "dry-run" | "live";
  outcome: "would-decline" | "declined" | "failed";
  reasons: string[];
};

/** Newest first, capped. A repeat dry-run "would-decline" (same trade, same reasons) is not logged twice. */
export function addAudit(log: AuditEntry[], entries: AuditEntry[], cap = AUDIT_CAP): AuditEntry[] {
  const out = [...log];
  for (const e of entries) {
    if (e.outcome === "would-decline" && out.some((x) => x.tradeId === e.tradeId && x.mode === e.mode && x.outcome === e.outcome && x.reasons.join("|") === e.reasons.join("|"))) continue;
    out.unshift(e);
  }
  return out.slice(0, cap);
}

export const auditFor = (d: Decision, mode: AuditEntry["mode"], outcome: AuditEntry["outcome"], at = new Date().toISOString()): AuditEntry =>
  ({ at, tradeId: d.tradeId, userId: d.userId, userName: d.userName, mode, outcome, reasons: d.reasons });

// ── Storage (own key, separate from settings) ────────────────────────────────
const KEY = "roxtra.tradeRules";
export type Automation = { rules: Rules; audit: AuditEntry[] };

export async function loadAutomation(): Promise<Automation> {
  const got = (await chrome.storage.local.get(KEY))[KEY] as { rules?: unknown; audit?: unknown } | undefined;
  return { rules: normalizeRules(got?.rules), audit: Array.isArray(got?.audit) ? (got!.audit as AuditEntry[]).slice(0, AUDIT_CAP) : [] };
}
export async function saveAutomation(a: Automation): Promise<void> {
  await chrome.storage.local.set({ [KEY]: { rules: normalizeRules(a.rules), audit: a.audit.slice(0, AUDIT_CAP) } });
}
