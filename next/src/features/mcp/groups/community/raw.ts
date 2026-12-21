// roxtra_roblox_fetch may send a purchase by hand. It stays allowed, but it leaves the same record as the tool for it: while a payment has no
// known outcome, the same one is refused here and there.
import { type Answer, type Fetch, request } from "../../worker/roblox";
import { priorSpend, type Spend, spend } from "../../worker/spend";
import { type Failure, isFail, isObj, type Obj, qs, type Result } from "../../worker/value";
import { me } from "../../worker/who";
import { roleSpend, settleRole } from "./role";

type Paid = { kind: string; target: string; tool?: string; body?: Obj };
const RULES: readonly [method: string, address: RegExp, (m: RegExpExecArray, body: Obj) => Paid][] = [
  ["POST", /^apis\.roblox\.com\/marketplace-sales\/v1\/item\/([\w-]+)\/purchase-resale\/?$/, (m) => ({ kind: "buy_resale", target: m[1]!, tool: "roxtra_buy buy_resale" })],
  ["PATCH", /^games\.roblox\.com\/v1\/vip-servers\/(\d+)\/subscription\/?$/, (m) => ({ kind: "ps_renew", target: m[1]!, tool: "roxtra_private_servers subscription" })],
  ["POST", /^games\.roblox\.com\/v1\/games\/vip-servers\/(\d+)\/?$/, (m, b) => ({ kind: "ps_create", target: `${m[1]}:${String(b.name ?? "").trim()}`, tool: "roxtra_private_servers create" })],
  ["POST", /^groups\.roblox\.com\/v1\/groups\/(\d+)\/payouts\/?$/, (m) => ({ kind: "payout", target: m[1]!, tool: "roxtra_group_payouts one_time" })],
  ["POST", /^groups\.roblox\.com\/v1\/groups\/create\/?$/, () => ({ kind: "group.create", target: "new", tool: "roxtra_group_settings create_group" })],
  ["PATCH", /^groups\.roblox\.com\/v1\/groups\/(\d+)\/name\/?$/, (m) => ({ kind: "group.rename", target: m[1]!, tool: "roxtra_group_settings rename" })],
  ["POST", /^(?:economy\.roblox\.com\/v\d+\/(?:purchases\/products\/|user-products\/.*purchase)|apis\.roblox\.com\/(?:marketplace-sales|game-passes|developer-products|marketplace-fiat-service|creator-marketplace-purchasing-service)\/.*(?:purchase|products\/\d+))/i,
    (m) => ({ kind: "raw", target: m.input })],
];
/** What a raw request pays for, or null. */
export function paidBy(url: URL, method: string, body: unknown): Paid | null {
  const at = url.hostname + url.pathname, b = isObj(body) ? body : {};
  for (const [verb, re, make] of RULES) { const m = verb === method ? re.exec(at) : null; if (m) return make(m, b); }
  return null;
}

/** The account's purchases just after the first try. One there: it counts as bought, and the chat sees what it was. None in a list that reaches
 *  back that far: nothing was bought. `sure`: this kind of payment always shows in that list. */
const settleByHistory = (uid: number, sure: boolean, f: Fetch) => async (job: { at: number }): Promise<Obj | null | false> => {
  const from = job.at - 60_000, to = job.at + 180_000; // two clocks, and a slow answer
  if (Date.now() < to) return null;
  const r = await request(`https://apis.roblox.com/transaction-records/v1/users/${uid}/transactions${qs({ transactionType: "Purchase", limit: 100, sortOrder: "Desc" })}`, { patience: 10_000 }, f);
  const rows = r.ok && isObj(r.data) && Array.isArray(r.data.data) ? (r.data.data as unknown[]).map((x) => ({ x, at: isObj(x) ? Date.parse(String(x.created)) : NaN })) : null;
  if (!rows || rows.some((x) => Number.isNaN(x.at))) return null;
  const near = rows.filter((x) => x.at >= from && x.at <= to);
  if (near.length) return { note: "Purchases were made around that time: see whether this one is among them. Nothing new was sent now.", purchasesThen: near.map((x) => x.x) };
  if (!sure) return null;
  const whole = isObj(r.data) && !r.data.nextPageCursor;
  return whole || rows.some((x) => x.at < from) ? false : null; // the list must reach back to that moment
};

/** Send a raw write; one that pays goes through the record first. */
export async function rawSpend(url: URL, method: string, body: unknown, send: () => Promise<Answer>, f: Fetch): Promise<Answer | Failure | Extract<Result, { ok: true }>> {
  const role = /^groups\.roblox\.com\/v1\/groups\/(\d+)\/rolesets\/create\/?$/.exec(url.hostname + url.pathname), b = isObj(body) ? body : {}, rank = Number(b.rank);
  let s: Spend, settle;
  if (method === "POST" && role) {
    s = roleSpend(Number(role[1]), String(b.name ?? ""), rank); settle = settleRole(Number(role[1]), String(b.name ?? ""), rank, f);
  } else {
    const paid = paidBy(url, method, body); if (!paid) return send();
    const uid = await me(f); if (isFail(uid)) return uid;
    s = { uid, kind: paid.kind, target: paid.target, noForce: true, check: "Look at roxtra_wallet transactions (transactionType Purchase)." + (paid.tool ? ` If it did not go through, ${paid.tool} takes force:true.` : " Call again after three minutes: the purchase history is read first, and nothing is sent when it is there.") };
    settle = paid.kind === "payout" ? undefined : settleByHistory(uid, paid.kind === "buy_resale" || (paid.kind === "raw" && !paid.target.includes("fiat")), f);
  }
  const prior = await priorSpend(s, {}, settle); if (prior) return prior as Failure;
  const x = await spend(s, {}, send);
  return x.ok ? x.r : x;
}
