// Pure logic of the RoValra trade-lane ports (content/rvTrade.ts, rvPlus.ts, rvNav.ts). No DOM, no network: test/unit/rovalra-trade.test.mjs.
// Adapted from RoValra (GPL-3.0) src/content/features/trading/{confirmtrade,tradeProof,tradeQuickActions}.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/core/utils/trackers/robuxTransfers.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/navigation/{groupfunds,betaprograms}.js and sitewide/kidsThemeText.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const posInt = (v: unknown): number | null => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : null; };
export const R = (n: number) => `R$ ${Math.round(n).toLocaleString("en-US")}`;

// ── trade window ─────────────────────────────────────────────────────────────
/** A side heading of the trade window or of a trade: "Your Offer" / "Items you gave" -> give; "Your Request" / "... received" -> get. */
export function windowSide(text: string): "give" | "get" | null {
  const t = text.replace(/\s+/g, " ").trim().toLowerCase();
  if (t.length > 40) return null;
  if (/^your (offer|items)\b/.test(t)) return "give";
  if (/^your request\b/.test(t)) return "get";
  if (!/^items? you\b/.test(t)) return null;
  if (/\b(gave|give|giving|offer(ed|ing)?)\b/.test(t)) return "give";
  if (/\b(received|receive|receiving|get|got|getting|request(ed)?)\b/.test(t)) return "get";
  return null;
}
/** Text of the Roblox button that opens a trade confirmation. */
export const isTradeButton = (text: string): boolean => /^(make offer|send( offer| trade| request| trade request)?|accept( trade)?)$/i.test(text.replace(/\s+/g, " ").trim());
/** "/users/123/trade" (any locale) -> 123. */
export const tradeWindowPartner = (path: string): number | null => posInt(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?users\/(\d+)\/trade(?:\/|$)/i.exec(path)?.[1]);
/** trades.roblox.com/v2/users/{id}/tradableitems -> instance id -> {assetId, rap}. */
export function instanceMap(resp: unknown, into = new Map<string, { assetId: number; rap: number | null }>()) {
  const items = isObj(resp) && Array.isArray(resp.items) ? resp.items : isObj(resp) && Array.isArray(resp.data) ? resp.data : [];
  for (const it of items) {
    if (!isObj(it)) continue;
    const assetId = posInt(isObj(it.itemTarget) ? it.itemTarget.targetId : it.assetId);
    for (const i of Array.isArray(it.instances) ? it.instances : []) {
      if (!isObj(i) || typeof i.collectibleItemInstanceId !== "string" || !assetId) continue;
      into.set(i.collectibleItemInstanceId, { assetId, rap: posInt(i.recentAveragePrice) });
    }
  }
  return into;
}

// ── proof picture ────────────────────────────────────────────────────────────
export type ProofItem = { name: string; value: number; serial: number | null };
export type ProofSide = { items: ProofItem[]; robux: number; total: number };
export type Proof = { me: string; partner: string; date: string; tradeId: number; give: ProofSide; get: ProofSide };
export const proofFileName = (p: Proof) => `roxtra-trade-${p.tradeId}.png`;
/** MM/DD/YYYY, or "" for an unreadable date. */
export function shortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getMonth() + 1)}/${p(d.getDate())}/${d.getFullYear()}`;
}
/** Which completed trade matches the open one: the same asset ids on both sides (order does not matter). */
export function sameItems(give: number[], get: number[], mine: number[], theirs: number[]): boolean {
  const key = (a: number[]) => [...a].sort((x, y) => x - y).join(",");
  return give.length + get.length > 0 && key(give) === key(mine) && key(get) === key(theirs);
}

// ── Robux transfer limits (a 24 h and a rolling 30 day window of what you sent) ───────────────────────────
export const DAY_MS = 86_400_000, MONTH_MS = 30 * DAY_MS;
/** transaction-records CurrencyTransfer rows -> net Robux sent per request (refunds taken off), newest first. */
export function sentTransfers(rows: unknown[], uid: number): { at: number; amount: number }[] {
  const by = new Map<string, { at: number; amount: number }>();
  for (const t of rows) {
    if (!isObj(t) || !isObj(t.details) || !isObj(t.currency)) continue;
    const d = t.details, role = d.transferRole, amount = Number(t.currency.amount), at = Date.parse(String(t.created));
    if (String(d.senderTargetId) !== String(uid) || (role !== "Sender" && role !== "SenderRefund") || !Number.isFinite(amount) || !Number.isFinite(at)) continue;
    const key = String(d.transferRequestId ?? t.idHash ?? `${t.created}:${amount}`);
    const cur = by.get(key) ?? { at, amount: 0 };
    if (role === "Sender" && amount < 0) { cur.amount += -amount; cur.at = Math.min(cur.at, at); }
    else if (role === "SenderRefund" && amount > 0) cur.amount -= amount;
    by.set(key, cur);
  }
  return [...by.values()].map((x) => ({ at: x.at, amount: Math.max(0, x.amount) })).filter((x) => x.amount > 0).sort((a, b) => b.at - a.at);
}
export type Limits = { daily: number; monthly: number };
export function parseLimits(resp: unknown): (Limits & { perTransfer: number | null }) | null {
  if (!isObj(resp)) return null;
  const daily = Number(resp.dailyLimit), monthly = Number(resp.monthlyLimit);
  return Number.isFinite(daily) && Number.isFinite(monthly) && resp.dailyLimit != null && resp.monthlyLimit != null ? { daily, monthly, perTransfer: posInt(resp.perTransferLimit) } : null;
}
export type LimitStats = { sentDay: number; sentMonth: number; leftDay: number; leftMonth: number; refill: { at: number; amount: number } | null };
export function limitStats(sent: { at: number; amount: number }[], l: Limits, now: number): LimitStats {
  const sum = (from: number) => sent.filter((t) => t.at > from).reduce((n, t) => n + t.amount, 0);
  const sentDay = sum(now - DAY_MS), sentMonth = sum(now - MONTH_MS);
  const next = sent.filter((t) => t.at + MONTH_MS > now).sort((a, b) => a.at - b.at)[0];
  return { sentDay, sentMonth, leftDay: Math.max(0, l.daily - sentDay), leftMonth: Math.max(0, l.monthly - sentMonth), refill: next ? { at: next.at + MONTH_MS, amount: next.amount } : null };
}

// ── sending Robux ────────────────────────────────────────────────────────────
/** The typed amount: a plain whole number of Robux, 1 or more, at most `max` when Roblox gives one. null = not sendable. */
export function sendAmount(text: string, max: number | null): number | null {
  if (!/^\d{1,9}$/.test(text.trim())) return null;
  const n = Number(text.trim());
  return n > 0 && (max === null || n <= max) ? n : null;
}
/** Roblox's answer to process-transfer: null = sent, else why not. */
export function transferProblem(resp: unknown): string | null {
  if (!isObj(resp)) return null;
  const rec = resp.ampRecourseActions;
  if (Array.isArray(rec) && rec.includes("ParentConsentRecourse")) return "This needs a parent's permission. Finish it in the Roblox app.";
  if (typeof resp.failureReason === "string" && resp.failureReason && resp.failureReason !== "None") return `Roblox did not send it: ${resp.errorMessage ?? resp.failureReason}`.slice(0, 200);
  return null;
}

// ── community funds ──────────────────────────────────────────────────────────
export function parseIds(text: unknown, cap = 20): number[] {
  return [...new Set(String(text ?? "").split(/[^0-9]+/).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))].slice(0, cap);
}
/** Communities the viewer owns (rank 255) out of groups/v1/users/{id}/groups/roles. */
export function ownedGroups(resp: unknown, cap = 10): { id: number; name: string }[] {
  const out: { id: number; name: string }[] = [];
  for (const r of isObj(resp) && Array.isArray(resp.data) ? resp.data : []) {
    if (!isObj(r) || !isObj(r.group) || !isObj(r.role) || r.role.rank !== 255) continue;
    const id = posInt(r.group.id);
    if (id && out.length < cap) out.push({ id, name: String(r.group.name ?? id) });
  }
  return out;
}

// ── beta programs ────────────────────────────────────────────────────────────
export type Beta = { id: string; name: string; desc: string };
export function parseBetas(resp: unknown): Beta[] {
  const list = isObj(resp) && Array.isArray(resp.betaPrograms) ? resp.betaPrograms : [];
  const out: Beta[] = [];
  for (const p of list) {
    if (!isObj(p)) continue;
    const id = String(p.id ?? p.programId ?? "");
    if (id && !out.some((o) => o.id === id)) out.push({ id, name: String(p.displayName ?? id).slice(0, 80), desc: String(p.description ?? "").slice(0, 300) });
  }
  return out;
}
export const optedInto = (resp: unknown): string => (isObj(resp) && isObj(resp.optIn) ? String(resp.optIn.programId ?? "") : "");

// ── age badge / theme ────────────────────────────────────────────────────────
export const THEME_CLASSES = ["age-roblox-theme", "age-kids-theme", "age-select-theme", "age-startmode-theme"];
export const themeClass = (v: unknown): string => ({ normal: "age-roblox-theme", kids: "age-kids-theme", select: "age-select-theme", startmode: "age-startmode-theme" } as Record<string, string>)[String(v)] ?? "";
export const badgeText = (v: unknown): string => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 30);
