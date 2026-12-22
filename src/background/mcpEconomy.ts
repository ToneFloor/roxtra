// Part D, economy, trades, buying and inventory (roxtra_wallet, roxtra_trades, roxtra_buy, roxtra_inventory, roxtra_private_servers, roxtra_group_payouts, roxtra_watch, roxtra_favorites).
// Ops "eco.<tool name without roxtra_>", each with an `action` argument; list read-only actions with readActions().
// Money rule: every spend re-reads the live price or amount and refuses on any difference (priceGuard), passes Roblox's own guard
// fields and goes through spend(): never sent again while an earlier try has no known outcome.
import {
  bad, challengeOf, clampLimit, floorGuard, httpError, isObj, onlyOne, posInt, priceGuard, priorSpend, rbxRequest, requestError, robux, spend,
  type Failure, type RbxInit, type RbxResponse, type RpcResult, type Spend, type Verdict,
} from "./mcpRoblox";
import { readActions } from "./mcpLog";
import { pagePaid, settled, whyNot } from "../shared/payOnce";
import { detailsUrl, offerFromAsset, offerFromBundle, ownedUrl, purchaseRequest, readOutcome, type Offer } from "../shared/quickbuy";
import { cheapestListing, resaleRequest } from "../shared/copyOutfit";
import { normalise, normaliseAll, dayKey, type RawTx } from "../shared/transactions";
import { parseRolimonsRow } from "../shared/rolimons";
import { rolimonsRows } from "./rolimons";
import { normalizePs, NAME_MAX } from "../shared/privateServer";

type Obj = Record<string, unknown>;
type F = typeof fetch;
const AP = "https://apis.roblox.com", EC = "https://economy.roblox.com", TR = "https://trades.roblox.com", CA = "https://catalog.roblox.com";
const IN = "https://inventory.roblox.com", GM = "https://games.roblox.com", GR = "https://groups.roblox.com", BILL = "https://billing.roblox.com";
const MS = `${AP}/marketplace-sales/v1/item`;

readActions("eco.wallet", ["balance", "transactions", "totals", "sales_by_item", "devex_info", "premium"]);
readActions("eco.trades", ["list", "count", "get", "can_trade", "tradable_items", "values", "value_settings_get"]);
readActions("eco.buy", ["search", "details", "resellers", "resale_data", "owners", "is_owned"]);
readActions("eco.inventory", ["list", "collectibles", "can_view", "resellable_copies", "cloud_list"]);
readActions("eco.private_servers", ["list_game", "list_mine", "get"]);
readActions("eco.group_payouts", ["restriction", "eligibility", "recurring_get"]);
readActions("eco.watch", ["list"]);
readActions("eco.favorites", ["item_get", "game_get", "vote_get", "follow_get"]);

const str = (v: unknown) => typeof v === "string" ? v : "";
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : null;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: unknown) => typeof v === "string" && UUID.test(v) ? v : null;
const ok = (data: unknown): RpcResult => ({ ok: true, data });
const fail = (code: string, error: string, details?: unknown): Failure => ({ ok: false, code, error, ...(details !== undefined ? { details } : {}) });
const isFail = (x: unknown): x is Failure => isObj(x) && x.ok === false;
const snap = (v: unknown, allowed: number[], def: number) => allowed.find((n) => n >= clampLimit(v, def, allowed[allowed.length - 1])) ?? allowed[allowed.length - 1];
const qs = (o: Obj) => {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) for (const x of Array.isArray(v) ? v : [v]) if (x !== undefined && x !== null && x !== "") u.append(k, String(x));
  const s = u.toString();
  return s ? "?" + s : "";
};
const ids = (v: unknown, max = 100) => Array.isArray(v) ? [...new Set(v.map(posInt))].filter((x): x is number => x !== null).slice(0, max) : [];
const uuids = (v: unknown): string[] | null => v === undefined ? [] : Array.isArray(v) && v.length <= 40 && v.every((x) => uuid(x)) ? [...new Set(v as string[])] : null;

async function call(url: string, f: F, init: RbxInit = {}): Promise<{ ok: true; data: unknown } | Failure> {
  let r: RbxResponse;
  try { r = await rbxRequest(url, init, f); } catch (e) { return requestError(e); }
  return r.ok ? { ok: true, data: r.data } : challengeOf(r) ?? httpError(r);
}
const get = (url: string, f: F) => call(url, f);

async function me(f: F): Promise<number | Failure> {
  const r = await get("https://users.roblox.com/v1/users/authenticated", f);
  if (!r.ok) return r;
  return (isObj(r.data) && posInt(r.data.id)) || fail("logged_out", "No Roblox login in the browser.");
}
const userOr = async (p: Obj, f: F) => posInt(p.userId) ?? await me(f);

function twoStep(p: Obj): { twoStepCode?: string } | Failure {
  if (p.twoStepCode === undefined) return {};
  return typeof p.twoStepCode === "string" && /^\d{6}$/.test(p.twoStepCode) ? { twoStepCode: p.twoStepCode } : bad("twoStepCode must be the 6-digit code from the authenticator app.");
}
const dry = (method: string, url: string, body?: unknown, extra: Obj = {}) => ok({ dryRun: true, method, url, ...(body !== undefined ? { body } : {}), ...extra });
/** A non-spending write: dryRun returns the exact request; otherwise it is sent once (with twoStepCode when given). */
async function send(p: Obj, f: F, method: string, url: string, body?: unknown, extra: Obj = {}): Promise<RpcResult> {
  const ts = twoStep(p);
  if (isFail(ts)) return ts;
  if (p.dryRun === true) return dry(method, url, body, extra);
  const r = await call(url, f, { method, body, ...ts });
  return r.ok ? ok({ done: true, ...extra, result: r.data }) : r;
}

/** GETs `key`/nextPageCursor pages, waiting out short 429s (transaction-records throttles hard). */
async function pages(base: string, f: F, n: number, cursor = "", key = "data"): Promise<{ ok: true; rows: Obj[]; nextCursor: string | null; rateLimited?: boolean } | Failure> {
  const rows: Obj[] = [];
  let next: string | null = cursor || null;
  for (let i = 0; i < n; i++) {
    const url = next ? `${base}${base.includes("?") ? "&" : "?"}cursor=${encodeURIComponent(next)}` : base;
    let r: RbxResponse | null = null;
    for (let a = 0; a < 3; a++) {
      try { r = await rbxRequest(url, {}, f); } catch (e) { return requestError(e); }
      if (r.status !== 429) break;
      await new Promise((res) => setTimeout(res, 2000 * 2 ** a));
    }
    if (!r!.ok) return r!.status === 429 && rows.length ? { ok: true, rows, nextCursor: next, rateLimited: true } : challengeOf(r!) ?? httpError(r!);
    const d = r!.data;
    if (!isObj(d) || !Array.isArray(d[key])) return fail("bad_response", "Roblox did not return the expected list.");
    rows.push(...(d[key] as unknown[]).filter(isObj));
    next = str(d.nextPageCursor) || null;
    if (!next) break;
  }
  return { ok: true, rows, nextCursor: next };
}

/** What a marketplace answer means for spend(): Roblox can answer 200 with a refusal inside. */
function purchase(r: RbxResponse): Verdict {
  const ch = challengeOf(r);
  if (ch) return ch;
  const out = readOutcome(r.status === 408 ? 0 : r.status, r.data);
  return out.kind === "bought" ? out.pending ? "pending" : "done" : out.kind === "unknown" ? "unknown" : fail("purchase_refused", out.message, { reason: out.code });
}

const boughtOr = (pending: boolean) => pending ? { bought: false, pending: true, note: "Roblox has not finished this purchase. Do not buy again: is_owned shows when it is done." } : { bought: true };

// ── roxtra_wallet ─────────────────────────────────────────────────────────────
/** Splits a cash-out over Roblox's rate tiers exactly like the DevEx page (create.roblox.com, chunk 3_l81-uo1m9js `A`):
 *  O18 robux first, then robux at the old 0.0035 watermark, then the rest at the current rate. Null when a needed number is missing. */
export function devexQuote(amount: number, e: Obj) {
  const n = (k: string) => num(e[k]), show = e.shouldDisplayEffectiveO18Robux;
  const o18 = show === true ? n("effectiveO18Robux") : show === false ? 0 : null, r35 = n("robuxAt35WatermarkRobux");
  if (o18 === null || r35 === null) return null;
  const tiers: [string, number, number | null][] = [["O18", o18, n("effectiveO18ToUsdRate")], ["R35", r35, n("robuxAt35ToUsdRate")],
    ["R38", Math.max(0, amount - r35 - o18), n("robuxAt38ToUsdRate")]];
  const buckets: { key: string; robux: number; rate: number; usd: number }[] = [];
  let left = amount;
  for (const [key, balance, rate] of tiers) {
    const take = Math.min(left, balance);
    if (take > 0 && !rate) return null;
    if (take > 0 && rate) { buckets.push({ key, robux: take, rate, usd: take * rate }); left -= take; }
    if (left <= 0) break;
  }
  const total = buckets.reduce((s, b) => s + b.robux, 0), o18Robux = buckets.find((b) => b.key === "O18")?.robux ?? 0;
  const cashUsd = Math.round(buckets.reduce((s, b) => s + b.usd, 0) * 100) / 100;
  // The page sends the split only when the tiers cover the whole amount, else 0/0.
  return { robux: amount, cashUsd, buckets, standardAmount: total === amount ? total - o18Robux : 0, o18Amount: total === amount ? o18Robux : 0 };
}

async function devexState(f: F, robuxWanted: number | null) {
  const [info, eligibility, rate, eligibleRobux, est, wallet] = await Promise.all([
    get(`${EC}/v1/developer-exchange/info`, f), get(`${BILL}/v1/developer-exchange/eligibility`, f), get(`${BILL}/v1/developer-exchange-rate`, f),
    get(`${AP}/creator-devex-data-service/v1/devexEligibleRobux`, f), get(`${BILL}/v1/estimated-fiat?robuxAmount=0`, f), get(`${EC}/v1/user/currency`, f)]);
  const i = info.ok && isObj(info.data) ? info.data : null;
  const min = robux(i?.minRobuxToCashOut);
  // maxRobuxCanCashOut is Roblox's limit per cash-out (20 billion), not what you have. The DevEx page takes the lower of it and the balance;
  // the earned Robux that may be cashed out at all is eligibleRobux. All three must be readable.
  const caps = [i?.maxRobuxCanCashOut, wallet.ok && isObj(wallet.data) ? wallet.data.robux : null, eligibleRobux.ok && isObj(eligibleRobux.data) ? eligibleRobux.data.eligibleRobux : null].map(robux);
  const max = caps.some((x) => x === null) ? null : Math.min(...caps as number[]);
  const amount = robuxWanted ?? max;
  const quote = amount && est.ok && isObj(est.data) ? devexQuote(amount, est.data) : null;
  const val = (r: { ok: true; data: unknown } | Failure) => r.ok ? r.data : { error: r.error, code: r.code };
  return { i, max, min, amount, quote, eligibility, view: {
    info: val(info), eligibility: val(eligibility), rate: val(rate), eligibleRobux: val(eligibleRobux), balance: val(wallet), estimate: val(est), quote } };
}

async function wallet(a: string, p: Obj, f: F): Promise<RpcResult> {
  const g = posInt(p.groupId);
  if (p.groupId !== undefined && !g) return bad("groupId must be a positive integer.");
  if (g && ["premium", "devex_info", "devex_request"].includes(a)) return bad(`${a} is about your own account: leave groupId out.`);
  switch (a) {
    case "balance": return get(g ? `${EC}/v1/groups/${g}/currency` : `${EC}/v1/user/currency`, f);
    case "premium": {
      const uid = await me(f);
      if (isFail(uid)) return uid;
      const r = await get(`https://premiumfeatures.roblox.com/v1/users/${uid}/validate-membership`, f);
      return r.ok ? ok({ userId: uid, premium: r.data === true, note: "Premium only. It does not show whether Roblox Plus discounts apply." }) : r;
    }
    case "totals": {
      const tf = ["Day", "Week", "Month", "Year"].includes(str(p.timeFrame)) ? str(p.timeFrame) : "Month";
      if (g) return get(`${EC}/v1/groups/${g}/revenue/summary/${tf}`, f);
      const uid = await me(f);
      if (isFail(uid)) return uid;
      return get(`${AP}/transaction-records/v1/users/${uid}/transaction-totals${qs({ timeFrame: tf, transactionType: "summary" })}`, f);
    }
    case "transactions": case "sales_by_item": {
      const type = a === "sales_by_item" ? "Sale" : str(p.transactionType) || "Purchase";
      if (!/^[A-Za-z]{2,40}$/.test(type)) return bad("transactionType must be a word like Sale, Purchase, GroupPayout or DevEx.");
      let owner = g ? `groups/${g}` : "";
      if (!owner) { const uid = await me(f); if (isFail(uid)) return uid; owner = `users/${uid}`; }
      const limit = a === "sales_by_item" ? 100 : snap(p.limit, [10, 25, 50, 100], 25);
      const pg = await pages(`${AP}/transaction-records/v1/${owner}/transactions${qs({ transactionType: type, limit, sortOrder: "Desc" })}`, f,
        clampLimit(p.pages, a === "sales_by_item" ? 5 : 1, 10), str(p.cursor));
      if (!pg.ok) return pg;
      const tx = normaliseAll(pg.rows as unknown as RawTx[]);
      const unreadable = pg.rows.filter((r) => !normalise(r as unknown as RawTx)).length;
      const more = { ...(unreadable ? { unreadableRows: unreadable } : {}), ...(pg.nextCursor ? { nextCursor: pg.nextCursor } : {}), ...(pg.rateLimited ? { rateLimited: true } : {}) };
      if (a === "transactions") return ok({ transactionType: type, count: tx.length, ...more,
        transactions: tx.map((t) => ({ at: new Date(t.at).toISOString(), type: t.type, name: t.name, itemId: t.itemId, itemType: t.itemType, counterparty: t.counterparty, amount: t.amount, pending: t.pending })) });
      // Counted from Sale rows, never the economy `Sales` field (wrong for community items).
      const by = new Map<string, { itemId: number | null; itemType: string; name: string; sales: number; robux: number; pendingRobux: number; days: Record<string, number> }>();
      for (const t of tx) {
        const k = `${t.itemType}:${t.itemId ?? t.name}`;
        const e = by.get(k) ?? { itemId: t.itemId, itemType: t.itemType, name: t.name, sales: 0, robux: 0, pendingRobux: 0, days: {} };
        e.sales++; e.robux += t.amount; if (t.pending) e.pendingRobux += t.amount;
        const d = dayKey(t.at, true); e.days[d] = (e.days[d] ?? 0) + 1;
        by.set(k, e);
      }
      const ats = tx.map((t) => t.at);
      return ok({ ...(g ? { groupId: g } : {}), sales: tx.length, from: ats.length ? new Date(Math.min(...ats)).toISOString() : null,
        to: ats.length ? new Date(Math.max(...ats)).toISOString() : null, complete: !pg.nextCursor, ...more,
        items: [...by.values()].sort((x, y) => y.robux - x.robux), note: "Days are UTC. complete:false means older sales exist past nextCursor." });
    }
    case "devex_info": {
      const s = await devexState(f, posInt(p.robux));
      const can = s.eligibility.ok && isObj(s.eligibility.data) && isObj(s.eligibility.data.decision) && s.eligibility.data.decision.isEligible === true && s.i?.canProceedToCashout === true;
      return ok({ ...s.view, cashableRobux: s.max, minRobux: s.min, canCashOutNow: can && s.max !== null && s.min !== null && s.max >= s.min,
        note: "cashableRobux is the lowest of your balance, your eligible (earned) Robux and Roblox's limit per cash-out. null = one of them could not be read." });
    }
    case "devex_request": {
      const quoteOnly = p.dryRun === true && p.expectedCash === undefined;
      if (!quoteOnly && (!Number.isFinite(p.expectedCash) || (p.expectedCash as number) < 0)) return bad("expectedCash must be the USD amount devex_info showed.");
      const firstName = str(p.firstName).trim(), lastName = str(p.lastName).trim(), email = str(p.email).trim();
      if (!firstName || !lastName || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return bad("Give firstName, lastName and a valid email (your DevEx details).");
      if (p.dryRun !== true && (typeof p.password !== "string" || !p.password)) return bad("passwordFile is required: Roblox asks for your password on every cash-out.");
      const ts = twoStep(p);
      if (isFail(ts)) return ts;
      const uid = await me(f);
      if (isFail(uid)) return uid;
      const s = await devexState(f, posInt(p.robux));
      if (!s.i) return fail("price_unknown", "Could not read DevEx info. Nothing was requested.", s.view);
      const i = s.i, sp: Spend = { uid, kind: "devex", target: "cash-out",
        check: "roxtra_wallet devex_info (lastImbursementSubmissionDate, lastImbursementStatus, cashable Robux) and Roblox's DevEx email. Roblox has no duplicate check for cash-outs." };
      // A submission newer than the open try proves that it reached Roblox.
      const prior = await priorSpend(sp, p, async (job) => Date.parse(str(i.lastImbursementSubmissionDate)) >= job.at ? { requested: true, robux: job.quote, lastImbursementStatus: i.lastImbursementStatus } : null);
      if (prior) return prior;
      const elig = s.eligibility.ok && isObj(s.eligibility.data) && isObj(s.eligibility.data.decision) ? s.eligibility.data.decision : null;
      if (typeof elig?.isEligible !== "boolean" || s.min === null || s.max === null) return fail("price_unknown", "Could not read your DevEx eligibility or limits. Nothing was requested.", s.view);
      if (i.canProceedToCashout !== true || !elig.isEligible) return fail("not_eligible", "Roblox says this account cannot cash out now. Nothing was requested.", s.view);
      if (!s.amount || s.amount > s.max || s.amount < s.min) return bad(s.max < s.min ? `You can cash out ${s.max} Robux, below Roblox's minimum of ${s.min}. Nothing was requested.` : `Cash-out must be between ${s.min} and ${s.max} Robux. Nothing was requested.`);
      const g1 = priceGuard(s.amount, p.expectedRobux, "DevEx Robux amount", p.dryRun);
      if (g1) return g1;
      if (!s.quote || s.quote.cashUsd <= 0) return fail("price_unknown", "Could not read the cash value. Nothing was requested.", s.view);
      if (!quoteOnly && Math.round((p.expectedCash as number) * 100) !== Math.round(s.quote.cashUsd * 100))
        return fail("price_changed", `The cash value is now $${s.quote.cashUsd.toFixed(2)}, not the expected $${(p.expectedCash as number).toFixed(2)}. Nothing was requested.`, { live: s.quote.cashUsd, expected: p.expectedCash });
      const url = `${BILL}/v1/developer-exchange-request`;
      const body = { firstName, lastName, emailAddress: email, password: str(p.password), robuxAmount: s.amount, standardAmount: s.quote.standardAmount, o18Amount: s.quote.o18Amount };
      if (p.dryRun === true) return dry("POST", url, { ...body, password: "(read from passwordFile)" }, { quote: s.quote, eligibility: s.view.eligibility });
      const x = await spend({ ...sp, quote: s.amount }, p, () => rbxRequest(url, { method: "POST", body, ...ts }, f));
      return x.ok ? ok({ requested: true, robux: s.amount, cashUsd: s.quote.cashUsd, result: x.r.data, note: "Roblox reviews the request. Nothing is paid out until it approves: see lastImbursementStatus in devex_info." }) : x;
    }
  }
  return bad(`Unknown action ${a}.`);
}

// ── roxtra_trades ─────────────────────────────────────────────────────────────
type Side = { userId: number; robux: number; items: Obj[] };
/** Both sides of a trade, or null unless every item and amount is readable: a gap would hide something from the accept check. */
function sides(d: unknown, uid: number): { mine: Side; theirs: Side; status: string } | null {
  if (!isObj(d)) return null;
  const side = (o: unknown): Side | null => {
    if (!isObj(o) || !isObj(o.user) || !posInt(o.user.id) || !Array.isArray(o.items)) return null;
    const amount = robux(o.robux), items = o.items.filter(isObj), inst = new Set(items.map((i) => uuid(i.collectibleItemInstanceId)));
    return amount === null || inst.has(null) || inst.size !== o.items.length ? null : { userId: o.user.id as number, robux: amount, items };
  };
  const a = side(d.participantAOffer), b = side(d.participantBOffer);
  if (!a || !b || (a.userId !== uid && b.userId !== uid)) return null;
  return a.userId === uid ? { mine: a, theirs: b, status: str(d.status) } : { mine: b, theirs: a, status: str(d.status) };
}
const instIds = (s: Side) => s.items.map((i) => str(i.collectibleItemInstanceId)).sort();
const sameSet = (a: string[], b: string[]) => a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);

/** Instance ids (not on hold) a user can trade, read fresh. */
async function tradable(uid: number, f: F): Promise<Set<string> | Failure> {
  const pg = await pages(`${TR}/v2/users/${uid}/tradableItems${qs({ limit: 50 })}`, f, 10, "", "items");
  if (!pg.ok) return pg;
  const out = new Set<string>();
  for (const it of pg.rows) for (const x of Array.isArray(it.instances) ? it.instances : []) if (isObj(x) && x.isOnHold !== true && uuid(x.collectibleItemInstanceId)) out.add(x.collectibleItemInstanceId as string);
  return out;
}

async function tradeOffer(p: Obj, f: F, uid: number, other: number): Promise<Obj | Failure> {
  const give = uuids(p.give), want = uuids(p.get), rg = robux(p.robuxGive ?? 0), rw = robux(p.robuxGet ?? 0);
  if (!give || !want || rg === null || rw === null) return bad("give/get must be lists of collectibleItemInstanceIds; robuxGive/robuxGet whole Robux.");
  if (!give.length && !want.length) return bad("A trade needs at least one item.");
  const [mine, theirs] = await Promise.all([tradable(uid, f), tradable(other, f)]);
  if (isFail(mine)) return mine;
  if (isFail(theirs)) return theirs;
  const missing = [...give.filter((x) => !mine.has(x)), ...want.filter((x) => !theirs.has(x))];
  if (missing.length) return fail("not_owned", "Some items are not (or no longer) tradable by their owner, or are on hold. Nothing was sent.", { missing });
  return { senderOffer: { userId: uid, robux: rg, collectibleItemInstanceIds: give }, recipientOffer: { userId: other, robux: rw, collectibleItemInstanceIds: want } };
}

async function values(assetIds: number[], f: F): Promise<Map<number, { value: number | null; rap: number; name: string }>> {
  const out = new Map<number, { value: number | null; rap: number; name: string }>();
  const r = await rolimonsRows(assetIds, { fetch: f });
  if (r.ok) for (const id of assetIds) { const it = parseRolimonsRow(id, r.rows[String(id)]); if (it) out.set(id, { value: it.value, rap: it.rap, name: it.name }); }
  return out;
}

async function trades(a: string, p: Obj, f: F): Promise<RpcResult> {
  const t = str(p.tradeType), id = posInt(p.tradeId);
  if ((a === "list" || a === "count") && !["Inbound", "Outbound", "Completed", "Inactive"].includes(t)) return bad("tradeType must be Inbound, Outbound, Completed or Inactive.");
  if (["get", "counter", "accept", "decline", "cancel"].includes(a) && !id) return bad("tradeId must be a positive integer.");
  switch (a) {
    case "list": return get(`${TR}/v1/trades/${t}${qs({ limit: snap(p.limit, [10, 25, 50, 100], 25), sortOrder: "Desc", cursor: p.cursor })}`, f);
    case "count": {
      if (t !== "Outbound") return get(`${TR}/v1/trades/${t}/count`, f);
      // Outbound/count answers 400, so count the list.
      const pg = await pages(`${TR}/v1/trades/Outbound${qs({ limit: 100, sortOrder: "Desc" })}`, f, 5);
      return pg.ok ? ok({ count: pg.rows.length, ...(pg.nextCursor ? { atLeast: true } : {}) }) : pg;
    }
    case "get": {
      const [uid, r] = await Promise.all([me(f), get(`${TR}/v2/trades/${id}`, f)]);
      if (isFail(uid)) return uid;
      if (!r.ok) return r;
      const s = sides(r.data, uid);
      if (!s) return ok({ tradeId: id, raw: r.data, note: "Some items or Robux amounts of this trade could not be read, so it cannot be checked or accepted here. Open it on roblox.com." });
      const assetOf = (i: Obj) => isObj(i.itemTarget) && i.itemTarget.itemType === "Asset" ? posInt(i.itemTarget.targetId) : null;
      const v = await values([...s.mine.items, ...s.theirs.items].map(assetOf).filter((x): x is number => x !== null), f);
      const view = (x: Side) => {
        const items = x.items.map((i) => ({ collectibleItemInstanceId: i.collectibleItemInstanceId, name: i.itemName, assetId: assetOf(i), serial: i.serialNumber,
          rap: num(i.recentAveragePrice), value: v.get(assetOf(i) ?? 0)?.value ?? null }));
        // An unknown RAP makes the total unknown, never smaller.
        const sum = (list: (number | null)[]) => list.reduce((n: number | null, x) => n === null || x === null ? null : n + x, 0);
        return { userId: x.userId, robux: x.robux, items, totalRap: sum(items.map((i) => i.rap)), totalValue: sum(items.map((i) => i.value ?? i.rap)) };
      };
      return ok({ tradeId: id, status: s.status, you: view(s.mine), them: view(s.theirs), accept: { give: instIds(s.mine), get: instIds(s.theirs), robuxGive: s.mine.robux, robuxGet: s.theirs.robux } });
    }
    case "can_trade": {
      const u = posInt(p.userId);
      return get(u ? `${TR}/v2/users/${u}/can-trade-with` : `${TR}/v2/users/me/can-trade`, f);
    }
    case "tradable_items": {
      const uid = await userOr(p, f);
      return isFail(uid) ? uid : get(`${TR}/v2/users/${uid}/tradableItems${qs({ limit: clampLimit(p.limit, 50), cursor: p.cursor })}`, f);
    }
    case "values": {
      const list = ids(p.assetIds);
      if (!list.length) return bad("assetIds must list asset ids.");
      const v = await values(list, f);
      return ok({ source: "Rolimons", items: list.map((i) => ({ assetId: i, ...(v.get(i) ?? { value: null, rap: null, name: null }) })) });
    }
    case "value_settings_get": return get("https://accountsettings.roblox.com/v1/trade-value", f);
    case "value_settings_set": {
      const v = { None: 1, Low: 2, Medium: 3, High: 4 }[str(p.tradeValue)];
      return v ? send(p, f, "POST", "https://accountsettings.roblox.com/v1/trade-value", { tradeValue: v }) : bad("tradeValue must be None, Low, Medium or High.");
    }
    case "decline": case "cancel": return send(p, f, "POST", `${TR}/v1/trades/${id}/decline`, {}, { tradeId: id });
    case "send": case "counter": case "accept": {
      const ts = twoStep(p);
      if (isFail(ts)) return ts;
      const uid = await me(f);
      if (isFail(uid)) return uid;
      let other = posInt(p.userId);
      if (a !== "send") {
        const r = await get(`${TR}/v2/trades/${id}`, f);
        if (!r.ok) return r;
        const s = sides(r.data, uid);
        if (!s) return fail("bad_response", "Could not read every item and Robux amount of this trade. Nothing was sent.");
        if (p.userId !== undefined && other !== s.theirs.userId) return bad(`This trade is with user ${s.theirs.userId}, not ${p.userId}.`);
        other = s.theirs.userId;
        if (a === "accept") {
          const live = { give: instIds(s.mine), get: instIds(s.theirs), robuxGive: s.mine.robux, robuxGet: s.theirs.robux };
          const give = uuids(p.give), want = uuids(p.get), look = p.dryRun === true && [p.give, p.get, p.robuxGive, p.robuxGet].every((x) => x === undefined);
          if (!look && (!give || !want || !sameSet(give, live.give) || !sameSet(want, live.get) || p.robuxGive !== live.robuxGive || p.robuxGet !== live.robuxGet))
            return fail("trade_changed", "The trade is not what you expected. Nothing was accepted. Re-read it with get.", { live });
          if (p.dryRun === true) return dry("POST", `${TR}/v1/trades/${id}/accept`, {}, { tradeId: id, live });
          const res = await call(`${TR}/v1/trades/${id}/accept`, f, { method: "POST", body: {}, ...ts });
          return res.ok ? ok({ accepted: true, tradeId: id }) : res;
        }
      }
      if (!other || other === uid) return bad("userId must be the other trader.");
      const body = await tradeOffer(p, f, uid, other);
      if (isFail(body)) return body;
      const url = a === "send" ? `${TR}/v2/trades/send` : `${TR}/v2/trades/${id}/counter`;
      if (p.dryRun === true) return dry("POST", url, body);
      const res = await call(url, f, { method: "POST", body, ...ts });
      return res.ok ? ok({ sent: true, result: res.data }) : res;
    }
  }
  return bad(`Unknown action ${a}.`);
}

// ── roxtra_buy ────────────────────────────────────────────────────────────────
type Kind = "Asset" | "Bundle" | "GamePass";
async function liveOffer(kind: Kind, id: number, f: F): Promise<Offer | Failure> {
  if (kind === "GamePass") {
    const r = await get(`${AP}/game-passes/v1/game-passes/${id}/product-info`, f);
    if (!r.ok) return r;
    const d = isObj(r.data) ? r.data : {}, c = isObj(d.Creator) ? d.Creator : {};
    const price = robux(d.PriceInRobux), productId = posInt(d.ProductId), sellerId = posInt(c.CreatorTargetId) ?? posInt(c.Id);
    if (d.IsForSale !== true) return fail("not_buyable", "This game pass is off sale.");
    if (price === null || !productId || !sellerId) return fail("price_unknown", "Could not read the game pass price.");
    return { kind: "Asset", id, name: str(d.Name), price, sellerId, sellerType: c.CreatorType === "Group" ? "Group" : "User", sellerName: str(c.Name) || null,
      collectibleItemId: null, collectibleProductId: null, productId };
  }
  const r = await get(detailsUrl(kind, id), f);
  if (!r.ok) return r;
  const o = kind === "Bundle" ? offerFromBundle(r.data) : offerFromAsset(r.data);
  return o.ok ? o.offer : fail("not_buyable", o.reason === "limited" ? "This is a Limited: use buy_resale." : `Not buyable on the website (${o.reason}).`, { name: o.name });
}

async function buyItem(p: Obj, f: F): Promise<RpcResult> {
  const two = onlyOne(p, "id", "gamePassId");
  if (two) return two;
  const kind: Kind = p.gamePassId !== undefined ? "GamePass" : p.itemType === "Bundle" ? "Bundle" : "Asset";
  const id = posInt(p.gamePassId ?? p.id);
  if (!id) return bad("Give id (with itemType) or gamePassId.");
  const ts = twoStep(p);
  if (isFail(ts)) return ts;
  const uid = await me(f);
  if (isFail(uid)) return uid;
  const s: Spend = { uid, kind: "buy", target: `${kind}:${id}`, check: "your inventory and roxtra_wallet transactions (transactionType Purchase)." };
  const readAt = Date.now();
  const [offer, owned] = await Promise.all([liveOffer(kind, id, f), get(ownedUrl(uid, kind as "Asset", id), f)]);
  const prior = await priorSpend(s, p, async () => owned.ok && owned.data === true ? { bought: true, alreadyOwned: true } : null);
  if (prior) return prior;
  if (isFail(offer)) return offer;
  const g = priceGuard(offer.price, p.expectedPrice, "price", p.dryRun);
  if (g) return g;
  if (!owned.ok) return owned;
  if (owned.data === true) return ok({ bought: false, alreadyOwned: true });
  const quote = { name: offer.name, price: offer.price, sellerId: offer.sellerId, sellerType: offer.sellerType };
  if (p.dryRun === true) { const q = purchaseRequest(offer, uid, crypto.randomUUID()); return dry("POST", q.url, q.body, { quote }); }
  if (owned.data !== false) return fail("owned_unknown", "Could not read whether you already own this. Nothing was bought.");
  let page: Awaited<ReturnType<typeof pagePaid>> = null;
  const x = await spend({ ...s, quote: offer.price }, p, async (token) => {
    // The job is saved now; a page saves its key and then looks at the jobs, so at least one of the two sees the other. force: only a newer one counts.
    const last = await pagePaid(uid, s.target);
    if (last && (p.force === true ? last.at > readAt : !settled(last, readAt))) { page = last; throw Object.assign(new Error("not sent"), { name: "NotSentError" }); }
    const q = purchaseRequest(offer, uid, token);
    return rbxRequest(q.url, { method: "POST", body: q.body, ...ts }, f);
  }, purchase);
  if (page) return fail("unknown_outcome", `${whyNot(page)} It was paid for from a Roblox page. Check first: ${s.check} Repeat with force:true only if it did not go through.`);
  return x.ok ? ok({ ...boughtOr(x.pending), ...quote }) : x;
}

/** Limiteds moved to collectible ids: the old routes by asset id answer 410 (resellers) or end in January 2025 (resale-data). */
async function collectibleOf(asset: number, f: F): Promise<string | Failure> {
  const r = await get(`${EC}/v2/assets/${asset}/details`, f);
  if (!r.ok) return r;
  return uuid(isObj(r.data) ? r.data.CollectibleItemId : null) ?? fail("not_collectible", `Asset ${asset} has no collectibleItemId, so it is not a Limited and has no resellers or resale data.`);
}

async function buy(a: string, p: Obj, f: F): Promise<RpcResult> {
  const c = uuid(p.collectibleItemId), asset = posInt(p.assetId), lim = clampLimit(p.limit, 25);
  const two = onlyOne(p, "collectibleItemId", "assetId") ?? onlyOne(p, "id", "ids", "gamePassId");
  if (two) return two;
  switch (a) {
    case "search": return get(`${CA}/v2/search/items/details${qs({ Keyword: p.keyword, CreatorType: p.creatorType, CreatorTargetId: p.creatorId,
      MinPrice: p.minPrice, MaxPrice: p.maxPrice, limit: snap(p.limit, [10, 28, 30, 50, 60, 100, 120], 30), cursor: p.cursor })}`, f);
    case "details": {
      const type = p.itemType === "Bundle" ? "Bundle" : "Asset";
      if (posInt(p.gamePassId)) return get(`${AP}/game-passes/v1/game-passes/${posInt(p.gamePassId)}/product-info`, f);
      const list = ids(p.ids, 120);
      if (list.length) return call(`${CA}/v1/catalog/items/details`, f, { method: "POST", body: { items: list.map((id) => ({ itemType: type, id })) } });
      return posInt(p.id) ? get(`${CA}/v1/catalog/items/${posInt(p.id)}/details?itemType=${type}`, f) : bad("Give id, ids or gamePassId.");
    }
    case "resellers": case "resale_data": {
      const tail = a === "resellers" ? `resellers${qs({ limit: lim, cursor: p.cursor })}` : "resale-data";
      const item = c ?? (asset ? await collectibleOf(asset, f) : bad("Give collectibleItemId or assetId."));
      return isFail(item) ? item : get(`${MS}/${item}/${tail}`, f);
    }
    case "owners": return c ? get(`${IN}/v2/collectible-items/${c}/owners${qs({ limit: snap(p.limit, [10, 25, 50, 100], 25), cursor: p.cursor, sortOrder: "Asc" })}`, f) : bad("collectibleItemId must be a UUID.");
    case "is_owned": {
      const uid = await userOr(p, f), id = posInt(p.id);
      if (isFail(uid)) return uid;
      return id ? get(ownedUrl(uid, p.itemType === "Bundle" ? "Bundle" : "Asset", id), f) : bad("id must be a positive integer.");
    }
    case "buy": return buyItem(p, f);
    case "buy_resale": {
      if (!c) return bad("collectibleItemId must be a UUID.");
      const ts = twoStep(p);
      if (isFail(ts)) return ts;
      const uid = await me(f);
      if (isFail(uid)) return uid;
      const s: Spend = { uid, kind: "buy_resale", target: c, check: "roxtra_inventory resellable_copies and roxtra_wallet transactions (transactionType Purchase)." };
      // Keyed by the item, not the copy: the next cheapest listing is another copy, so buying it would be a second purchase.
      const prior = await priorSpend(s, p, async (job) => {
        const copy = await myCopy(c, str(job.ids?.instance), uid, f);
        return isFail(copy) ? null : { bought: true, collectibleItemInstanceId: job.ids?.instance };
      });
      if (prior) return prior;
      const r = await get(`${MS}/${c}/resellers?limit=100`, f);
      if (!r.ok) return r;
      const l = cheapestListing(r.data);
      if (!l) return fail("not_buyable", "No resale listing right now. Nothing was bought.");
      const g = priceGuard(l.price, p.expectedPrice, "cheapest resale price", p.dryRun);
      if (g) return g;
      if (p.expectedSellerId !== undefined && l.sellerId !== p.expectedSellerId) return fail("price_changed", `The cheapest seller is now ${l.sellerId}, not ${p.expectedSellerId}. Nothing was bought.`);
      const quote = { price: l.price, sellerId: l.sellerId, collectibleItemInstanceId: l.collectibleItemInstanceId };
      if (p.dryRun === true) { const q = resaleRequest(c, l, uid, crypto.randomUUID()); return dry("POST", q.url, q.body, { quote }); }
      const x = await spend({ ...s, quote: l.price, ids: { instance: l.collectibleItemInstanceId } }, p,
        (token) => { const q = resaleRequest(c, l, uid, token); return rbxRequest(q.url, { method: "POST", body: q.body, ...ts }, f); }, purchase);
      return x.ok ? ok({ ...boughtOr(x.pending), ...quote }) : x;
    }
  }
  return bad(`Unknown action ${a}.`);
}

// ── roxtra_inventory ──────────────────────────────────────────────────────────
async function myCopy(c: string, instanceId: string, uid: number, f: F): Promise<Obj | Failure> {
  const pg = await pages(`${MS}/${c}/resellable-instances${qs({ ownerType: "User", ownerId: uid, limit: 100 })}`, f, 5, "", "itemInstances");
  if (!pg.ok) return pg;
  // Roblox's item page reads collectibleInstanceId here (ItemDetailsLimitedInventory.js); the older name is accepted too.
  const row = pg.rows.find((x) => (x.collectibleInstanceId ?? x.collectibleItemInstanceId) === instanceId);
  return row ?? fail("not_owned", "You do not own that copy (or it cannot be resold). Nothing was changed.");
}

async function inventory(a: string, p: Obj, f: F): Promise<RpcResult> {
  const c = uuid(p.collectibleItemId), inst = uuid(p.instanceId);
  switch (a) {
    case "list": case "collectibles": case "can_view": {
      const uid = await userOr(p, f);
      if (isFail(uid)) return uid;
      const page = { limit: snap(p.limit, [10, 25, 50, 100], 25), sortOrder: "Desc", cursor: p.cursor };
      if (a === "can_view") return get(`${IN}/v1/users/${uid}/can-view-inventory`, f);
      if (a === "collectibles") return get(`${IN}/v1/users/${uid}/assets/collectibles${qs(page)}`, f);
      return posInt(p.assetTypeId) ? get(`${IN}/v2/users/${uid}/inventory/${posInt(p.assetTypeId)}${qs(page)}`, f) : bad("assetTypeId must be a positive integer.");
    }
    case "resellable_copies": {
      if (!c) return bad("collectibleItemId must be a UUID.");
      const uid = await me(f);
      if (isFail(uid)) return uid;
      const [copies, params] = await Promise.all([get(`${MS}/${c}/resellable-instances${qs({ ownerType: "User", ownerId: uid, limit: clampLimit(p.limit, 100), cursor: p.cursor })}`, f),
        get(`${MS}/${c}/get-resale-parameters`, f)]);
      if (!copies.ok) return copies;
      return ok({ copies: copies.data, resaleParameters: params.ok ? params.data : null });
    }
    case "sell": case "unsell": {
      if (!c || !inst) return bad("collectibleItemId and instanceId must be UUIDs.");
      const ts = twoStep(p);
      if (isFail(ts)) return ts;
      const uid = await me(f);
      if (isFail(uid)) return uid;
      const copy = await myCopy(c, inst, uid, f);
      if (isFail(copy)) return copy;
      const productId = uuid(copy.collectibleProductId);
      if (!productId) return fail("bad_response", "Roblox did not return this copy's product id. Nothing was changed.");
      const url = `${MS}/${c}/instance/${inst}/resale`;
      if (a === "unsell") return send(p, f, "PATCH", url, { isOnSale: false, sellerId: uid, sellerType: "User", collectibleProductId: productId });
      const price = posInt(p.price), min = posInt(p.minPrice);
      if (!price || !min) return bad("price and minPrice must be positive whole Robux.");
      if (price < min) return fail("price_floor", `${price} Robux is below your minPrice of ${min}. Nothing was listed.`);
      const [params, rd] = await Promise.all([get(`${MS}/${c}/get-resale-parameters`, f), get(`${MS}/${c}/resale-data`, f)]);
      const floor = params.ok && isObj(params.data) ? params.data.priceFloor : null;
      const fg = floorGuard(price, floor);
      if (fg) return fg;
      const rap = rd.ok && isObj(rd.data) ? num(rd.data.recentAveragePrice) : null;
      return send(p, f, "PATCH", url, { price, isOnSale: true, sellerId: uid, sellerType: "User", collectibleProductId: productId },
        { price, rap, priceFloor: floor, feePercent: params.ok && isObj(params.data) ? params.data.resalePercentageFee : null });
    }
    case "delete_item": return posInt(p.assetId) ? send(p, f, "DELETE", `${IN}/v2/inventory/asset/${posInt(p.assetId)}`, undefined, { assetId: posInt(p.assetId), note: "Removed for good: buy it again to get it back." }) : bad("assetId must be a positive integer.");
    case "collection_add": case "collection_remove": {
      const id = posInt(p.id);
      if (!id || (p.itemType !== "Asset" && p.itemType !== "Bundle")) return bad("Give itemType (Asset or Bundle) and id.");
      return send(p, f, a === "collection_add" ? "POST" : "DELETE", `${IN}/v1/collections/items/${p.itemType}/${id}`);
    }
    case "cloud_list": return bad("cloud_list runs in the local helper with an Open Cloud key.");
  }
  return bad(`Unknown action ${a}.`);
}

// ── roxtra_private_servers ────────────────────────────────────────────────────
async function privateServers(a: string, p: Obj, f: F): Promise<RpcResult> {
  const id = posInt(p.privateServerId), vip = `${GM}/v1/vip-servers/${id}`;
  if (["get", "update", "rotate_link", "access", "subscription"].includes(a) && !id) return bad("privateServerId must be a positive integer.");
  switch (a) {
    case "list_game": return posInt(p.placeId) ? get(`${GM}/v1/games/${posInt(p.placeId)}/private-servers${qs({ limit: 100, cursor: p.cursor })}`, f) : bad("placeId must be a positive integer.");
    case "list_mine": return get(`${GM}/v1/private-servers/my-private-servers${qs({ privateServersTab: p.tab === 1 ? 1 : 0, itemsPerPage: 25, cursor: p.cursor })}`, f);
    case "get": {
      const r = await get(vip, f);
      return r.ok ? ok({ server: normalizePs(r.data), raw: r.data }) : r;
    }
    case "update": {
      const body: Obj = {};
      if (p.name !== undefined) { const n = str(p.name).trim(); if (!n || n.length > NAME_MAX) return bad(`name must be 1-${NAME_MAX} characters.`); body.name = n; }
      if (p.active !== undefined) { if (typeof p.active !== "boolean") return bad("active must be true or false."); body.active = p.active; }
      return Object.keys(body).length ? send(p, f, "PATCH", vip, body) : bad("Give name and/or active.");
    }
    case "rotate_link": return send(p, f, "PATCH", vip, { newJoinCode: true });
    case "access": {
      const body: Obj = {};
      if (typeof p.friendsAllowed === "boolean") body.friendsAllowed = p.friendsAllowed;
      if (p.usersToAdd !== undefined) body.usersToAdd = ids(p.usersToAdd, 50);
      if (p.usersToRemove !== undefined) body.usersToRemove = ids(p.usersToRemove, 50);
      return Object.keys(body).length ? send(p, f, "PATCH", `${vip}/permissions`, body) : bad("Give friendsAllowed, usersToAdd or usersToRemove.");
    }
    case "subscription": {
      if (typeof p.active !== "boolean") return bad("active must be true or false.");
      const r = await get(vip, f);
      if (!r.ok) return r;
      const ps = normalizePs(r.data);
      if (!ps) return fail("bad_response", "Could not read this private server.");
      const url = `${vip}/subscription`, price = robux(((r.data as Obj).subscription as Obj).price); // normalizePs turns a missing price into 0
      const body = { active: p.active, price }, extra = { renewalPrice: price };
      if (price === null) return fail("price_unknown", "Could not read the renewal price. Nothing was changed.");
      // Turning renewal on spends the live price each period; turning it off spends nothing.
      if (!p.active) return send(p, f, "PATCH", url, body, extra);
      const ts = twoStep(p);
      if (isFail(ts)) return ts;
      const uid = await me(f);
      if (isFail(uid)) return uid;
      const s: Spend = { uid, kind: "ps_renew", target: String(id), quote: price, check: "roxtra_private_servers get (subscription) and roxtra_wallet transactions (transactionType Purchase)." };
      const prior = await priorSpend(s, p, async () => ps.sub.active === true ? { active: true } : null);
      if (prior) return prior;
      const g = priceGuard(price, p.expectedPrice, "renewal price", p.dryRun);
      if (g) return g;
      if (p.dryRun === true) return dry("PATCH", url, body, extra);
      const x = await spend(s, p, () => rbxRequest(url, { method: "PATCH", body, ...ts }, f));
      return x.ok ? ok({ done: true, ...extra, result: x.r.data }) : x;
    }
    case "create": {
      const u = posInt(p.universeId), name = str(p.name).trim(), price = robux(p.expectedPrice);
      if (!u || !name || name.length > NAME_MAX || (price === null && !(p.dryRun === true && p.expectedPrice === undefined))) return bad(`Give universeId, name (1-${NAME_MAX} characters) and expectedPrice.`);
      const ts = twoStep(p);
      if (isFail(ts)) return ts;
      const uid = await me(f);
      if (isFail(uid)) return uid;
      const s: Spend = { uid, kind: "ps_create", target: `${u}:${name}`, check: "roxtra_private_servers list_mine (a server with this name) and roxtra_wallet transactions (transactionType Purchase)." };
      const prior = await priorSpend(s, p);
      if (prior) return prior;
      // shortcut: no buyer-side read of the private server price was found, so Roblox's own expectedPrice check is the guard; add a re-read if one turns up.
      const url = `${GM}/v1/games/vip-servers/${u}`, body = { name, expectedPrice: price, isPurchaseConfirmed: true };
      if (p.dryRun === true) return dry("POST", url, body, price === null ? { note: "ROXTRA cannot read this price. Look at the Servers tab of the experience and pass it as expectedPrice; Roblox refuses a different one." } : {});
      const x = await spend({ ...s, quote: price }, p, (idempotencyKey) => rbxRequest(url, { method: "POST", body: { ...body, idempotencyKey }, ...ts }, f));
      return x.ok ? ok({ ...(isObj(x.r.data) && posInt(x.r.data.vipServerId) ? { done: true, pricePaid: price } : { agreedPrice: price, note: "Roblox did not name the new server. Check list_mine before another try." }), result: x.r.data }) : x;
    }
  }
  return bad(`Unknown action ${a}.`);
}

// ── roxtra_group_payouts ──────────────────────────────────────────────────────
// Body as Roblox's own payout page sends it (GroupPayouts.js): enum names, not numbers.
const recipients = (rows: [number, number][]) => rows.map(([recipientId, amount]) => ({ recipientId, recipientType: "User", amount }));
async function groupPayouts(a: string, p: Obj, f: F): Promise<RpcResult> {
  const g = posInt(p.groupId);
  if (!g) return bad("groupId must be a positive integer.");
  const base = `${GR}/v1/groups/${g}`;
  const eligibility = (users: number[]) => get(`${EC}/v1/groups/${g}/users-payout-eligibility${qs({ userIds: users })}`, f);
  switch (a) {
    case "restriction": return get(`${base}/payout-restriction`, f);
    case "recurring_get": return get(`${base}/payouts`, f);
    case "eligibility": { const u = ids(p.userIds); return u.length ? eligibility(u) : bad("userIds must list user ids."); }
    case "one_time": case "set_recurring": {
      const ts = twoStep(p);
      if (isFail(ts)) return ts;
      const list = Array.isArray(p.recipients) ? p.recipients.filter(isObj) : [];
      const field = a === "one_time" ? "amount" : "percent";
      const rows = list.map((x) => ({ userId: posInt(x.userId), value: x[field] }));
      if (!rows.length || rows.length !== (p.recipients as unknown[]).length || rows.some((x) => !x.userId || !(a === "one_time" ? posInt(x.value) : robux(x.value) !== null && (x.value as number) <= 100))
        || new Set(rows.map((x) => x.userId)).size !== rows.length) return bad(`recipients must be unique [{userId, ${field}}] with whole ${a === "one_time" ? "Robux above 0" : "percents 0-100"}.`);
      if (a === "one_time") {
        const total = rows.reduce((s, x) => s + (x.value as number), 0), paid = rows.map((x) => `${x.userId}=${x.value}`);
        const uid = await me(f);
        if (isFail(uid)) return uid;
        // Keyed by the community alone: while one payout is open, neither its order, its amounts nor its recipients make it a new one.
        const s: Spend = { uid, kind: "payout", target: String(g), ids: { paid }, quote: total, check: `roxtra_wallet transactions (groupId ${g}, transactionType GroupPayout) and the community's funds.` };
        const prior = await priorSpend(s, p, async (job) => {
          const pg = await pages(`${AP}/transaction-records/v1/groups/${g}/transactions${qs({ transactionType: "GroupPayout", limit: 100, sortOrder: "Desc" })}`, f, 1);
          // Guess: agent is the recipient. If it is not, nothing matches and the payout stays open.
          const seen = new Set(pg.ok ? pg.rows.filter((t) => Date.parse(str(t.created)) >= job.at && isObj(t.agent) && isObj(t.currency)).map((t) => `${(t.agent as Obj).id}=${Math.abs(Number((t.currency as Obj).amount))}`) : []);
          const want = job.ids?.paid;
          return Array.isArray(want) && want.length && want.every((x) => seen.has(x)) ? { paid: want } : null;
        });
        if (prior) return prior;
        const gd = priceGuard(total, p.expectedTotal, "payout total", p.dryRun);
        if (gd) return gd;
        const [funds, elig] = await Promise.all([get(`${EC}/v1/groups/${g}/currency`, f), eligibility(rows.map((x) => x.userId as number))]);
        if (!funds.ok) return funds;
        if (!elig.ok) return elig;
        const have = isObj(funds.data) ? robux(funds.data.robux) : null, status = isObj(elig.data) && isObj(elig.data.usersGroupPayoutEligibility) ? elig.data.usersGroupPayoutEligibility : null;
        if (have === null || !status) return fail("price_unknown", "Could not read the community's funds or the payout eligibility. Nothing was paid.", { funds: funds.data, eligibility: elig.data });
        if (have < total) return fail("insufficient_funds", `The community has ${have} Robux and the payout needs ${total}. Nothing was paid.`);
        // Roblox's payout page accepts "Eligible" only.
        const blocked = rows.filter((x) => status[String(x.userId)] !== "Eligible").map((x) => ({ userId: x.userId, status: status[String(x.userId)] ?? "unknown" }));
        if (blocked.length) return fail("not_eligible", "Some recipients cannot be paid now. Nothing was paid.", { blocked });
        const url = `${base}/payouts`, body = { PayoutType: "FixedAmount", Recipients: recipients(rows.map((x) => [x.userId as number, x.value as number])) };
        if (p.dryRun === true) return dry("POST", url, body, { total, funds: have, eligibility: status });
        // Roblox's API reference documents IdempotencyKey, but not for how long it holds: spend() is the real guard.
        const x = await spend(s, p, (IdempotencyKey) => rbxRequest(url, { method: "POST", body: { ...body, IdempotencyKey }, ...ts }, f));
        return x.ok ? ok({ done: true, total, result: x.r.data }) : x;
      }
      // Recurring: Roblox replaces the whole list, so read, merge, then write.
      const cur = await get(`${base}/payouts`, f);
      if (!cur.ok) return cur;
      const before = new Map<number, number>(), now = isObj(cur.data) && Array.isArray(cur.data.data) && !cur.data.nextPageCursor ? cur.data.data : null;
      for (const x of now ?? []) {
        const uid = isObj(x) && isObj(x.user) ? posInt(x.user.userId) ?? posInt(x.user.id) : null, pct = isObj(x) ? robux(x.percentage) : null;
        if (uid && pct !== null) before.set(uid, pct);
      }
      // A recipient that cannot be read would be dropped by this write.
      const whole = !!now && before.size === now.length;
      if (!whole && p.replaceAll !== true) return fail("bad_response", "Could not read the whole current split, and writing would remove the missing recipients. Nothing was changed. replaceAll:true sets a new list on purpose.", { current: cur.data });
      const after = new Map(p.replaceAll === true ? [] : before);
      for (const x of rows) if (x.value === 0) after.delete(x.userId as number); else after.set(x.userId as number, x.value as number);
      const sum = [...after.values()].reduce((s, v) => s + v, 0);
      if (sum > 100) return bad(`The split would total ${sum}%; it must be 100% or less.`);
      const body = { PayoutType: "Percentage", Recipients: recipients([...after]) };
      const removed = [...before.keys()].filter((u) => !after.has(u));
      return send(p, f, "POST", `${base}/payouts/recurring`, body, { before: Object.fromEntries(before), after: Object.fromEntries(after), removed, ...(whole ? {} : { note: "The old split was not fully readable, so before and removed are incomplete." }) });
    }
  }
  return bad(`Unknown action ${a}.`);
}

// ── roxtra_watch ──────────────────────────────────────────────────────────────
type Watch = { id: string; kind: "item" | "asset" | "trades"; itemType?: string; targetId?: number; at: number; last: Obj };
const WATCH_KEY = "eco.watches", WATCH_MAX = 50;
const readWatches = async (): Promise<Watch[]> => { const v = (await chrome.storage.local.get(WATCH_KEY))?.[WATCH_KEY]; return Array.isArray(v) ? v : []; };
const writeWatches = (w: Watch[]) => chrome.storage.local.set({ [WATCH_KEY]: w });
const ITEM_FIELDS = ["name", "price", "lowestPrice", "lowestResalePrice", "priceStatus", "unitsAvailableForConsumption", "isOffSale", "offSaleDeadline"];

async function readWatch(w: Pick<Watch, "kind" | "itemType" | "targetId">, f: F): Promise<Obj | Failure> {
  const catalog = async (itemType: string, id: number): Promise<Obj | Failure> => {
    const r = await call(`${CA}/v1/catalog/items/details`, f, { method: "POST", body: { items: [{ itemType, id }] } });
    if (!r.ok) return r;
    const row = isObj(r.data) && Array.isArray(r.data.data) && isObj(r.data.data[0]) ? r.data.data[0] : null;
    if (!row) return fail("bad_response", "Roblox did not return this item.");
    return Object.fromEntries(ITEM_FIELDS.filter((k) => k in row).map((k) => [k, row[k]]));
  };
  if (w.kind === "item") return catalog(w.itemType ?? "Asset", w.targetId!);
  if (w.kind === "asset") {
    const [d, c] = await Promise.all([call("https://itemconfiguration.roblox.com/v1/creations/get-asset-details", f, { method: "POST", body: { AssetIds: [w.targetId] } }), catalog("Asset", w.targetId!)]);
    if (!d.ok) return d;
    const row = Array.isArray(d.data) && isObj(d.data[0]) ? d.data[0] : null;
    if (!row) return fail("bad_response", "Roblox did not return this asset.");
    return { status: row.status ?? null, name: row.name ?? null, ...(isFail(c) ? {} : { price: c.price ?? null, priceStatus: c.priceStatus ?? null }) };
  }
  const [n, l] = await Promise.all([get(`${TR}/v1/trades/Inbound/count`, f), get(`${TR}/v1/trades/Inbound?limit=10&sortOrder=Desc`, f)]);
  if (!n.ok) return n;
  return { count: isObj(n.data) ? n.data.count ?? null : null, newest: l.ok && isObj(l.data) && Array.isArray(l.data.data) ? l.data.data.filter(isObj).map((t) => t.id) : [] };
}

async function watch(a: string, p: Obj, f: F): Promise<RpcResult> {
  const all = await readWatches();
  switch (a) {
    case "list": return ok({ watches: all });
    case "add": {
      const kind = p.kind, two = onlyOne(p, "id", "assetId");
      if (two) return two;
      const targetId = kind === "item" ? posInt(p.id) : kind === "asset" ? posInt(p.assetId) ?? posInt(p.id) : undefined;
      if ((kind !== "item" && kind !== "asset" && kind !== "trades") || (kind !== "trades" && !targetId)) return bad("kind item needs itemType + id; kind asset needs assetId; kind trades needs nothing.");
      const w = { kind, ...(kind === "item" ? { itemType: p.itemType === "Bundle" ? "Bundle" : "Asset" } : {}), ...(targetId ? { targetId } : {}) } as Pick<Watch, "kind" | "itemType" | "targetId">;
      const dup = all.find((x) => x.kind === w.kind && x.targetId === w.targetId && x.itemType === w.itemType);
      if (dup) return ok({ watch: dup, note: "Already watched." });
      if (all.length >= WATCH_MAX) return bad(`At most ${WATCH_MAX} watches: remove one first.`);
      const last = await readWatch(w, f);
      if (isFail(last)) return last;
      const nw: Watch = { ...w, id: crypto.randomUUID().slice(0, 8), at: Date.now(), last };
      if (p.dryRun === true) return ok({ dryRun: true, wouldAdd: nw });
      await writeWatches([...all, nw]);
      return ok({ watch: nw });
    }
    case "remove": {
      const w = all.find((x) => x.id === p.watchId);
      if (!w) return bad("No watch with that watchId (see list).");
      if (p.dryRun === true) return ok({ dryRun: true, wouldRemove: w });
      await writeWatches(all.filter((x) => x !== w));
      return ok({ removed: w });
    }
    case "check": {
      const changes: Obj[] = [], errors: Obj[] = [];
      for (const w of all) {
        const now = await readWatch(w, f);
        if (isFail(now)) { errors.push({ watchId: w.id, code: now.code, error: now.error }); continue; }
        const diff: Obj = {};
        for (const k of new Set([...Object.keys(w.last), ...Object.keys(now)])) if (JSON.stringify(w.last[k]) !== JSON.stringify(now[k])) diff[k] = { from: w.last[k] ?? null, to: now[k] ?? null };
        if (Object.keys(diff).length) changes.push({ watchId: w.id, kind: w.kind, ...(w.targetId ? { targetId: w.targetId } : {}), changes: diff });
        if (p.dryRun !== true) w.last = now;
      }
      // Merge into a fresh read so a watch added meanwhile is kept. A dry run leaves the baseline, so the next real check still reports the change.
      if (p.dryRun !== true) await writeWatches((await readWatches()).map((x) => all.find((y) => y.id === x.id) ?? x));
      return ok({ ...(p.dryRun === true ? { dryRun: true } : {}), checked: all.length, changed: changes, ...(errors.length ? { errors } : {}) });
    }
  }
  return bad(`Unknown action ${a}.`);
}

// ── roxtra_favorites ──────────────────────────────────────────────────────────
async function favorites(a: string, p: Obj, f: F): Promise<RpcResult> {
  const u = posInt(p.universeId), id = posInt(p.id);
  if (a.startsWith("item_")) {
    if (!id || (p.itemType !== "Asset" && p.itemType !== "Bundle")) return bad("Give itemType (Asset or Bundle) and id.");
    const uid = await me(f);
    if (isFail(uid)) return uid;
    const url = `${CA}/v1/favorites/users/${uid}/${p.itemType === "Bundle" ? "bundles" : "assets"}/${id}/favorite`;
    if (a === "item_get") { const r = await get(url, f); return r.ok ? ok({ favorited: r.data !== null && r.data !== "" && r.data !== "null" }) : r; }
    return a === "item_add" ? send(p, f, "POST", url) : a === "item_remove" ? send(p, f, "DELETE", url) : bad(`Unknown action ${a}.`);
  }
  if (!u) return bad("universeId must be a positive integer.");
  switch (a) {
    case "game_get": return get(`${GM}/v1/games/${u}/favorites`, f);
    case "game_favorite": case "game_unfavorite": return send(p, f, "POST", `${GM}/v1/games/${u}/favorites`, { isFavorited: a === "game_favorite" });
    case "vote_get": return get(`${GM}/v1/games/${u}/votes/user`, f);
    case "vote": return p.vote === null || typeof p.vote === "boolean" ? send(p, f, "PATCH", `${GM}/v1/games/${u}/user-votes`, { vote: p.vote }) : bad("vote must be true, false or null.");
    case "follow_get": case "follow_game": case "unfollow_game": {
      const uid = await me(f);
      if (isFail(uid)) return uid;
      const url = `https://followings.roblox.com/v1/users/${uid}/universes/${u}`;
      return a === "follow_get" ? get(`${url}/status`, f) : send(p, f, a === "follow_game" ? "POST" : "DELETE", url);
    }
  }
  return bad(`Unknown action ${a}.`);
}

const TOOLS: Record<string, (a: string, p: Obj, f: F) => Promise<RpcResult>> = {
  "eco.wallet": wallet, "eco.trades": trades, "eco.buy": buy, "eco.inventory": inventory, "eco.private_servers": privateServers,
  "eco.group_payouts": groupPayouts, "eco.watch": watch, "eco.favorites": favorites,
};

export async function handleEconomyRpc(op: string, p: Record<string, unknown>, fetchImpl: typeof fetch): Promise<RpcResult> {
  const tool = TOOLS[op];
  if (!tool) return bad(`Unknown op ${op}.`);
  if (!isObj(p) || typeof p.action !== "string") return bad("action is required.");
  try { return await tool(p.action, p, fetchImpl); }
  catch (e) { return requestError(e); }
}
