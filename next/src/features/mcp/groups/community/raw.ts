// roxtra_roblox_fetch may send a purchase by hand. It stays allowed, but it leaves the same record as the tool for it: while a payment has no
// known outcome, the same one is refused here and there.
import { spendOf } from "../../../catalog-buying/public.worker.shared";
import { type Answer, type Fetch, request } from "../../worker/roblox";
import { priorSpend, type Spend, spend } from "../../worker/spend";
import { type Failure, isFail, isObj, type Obj, qs, type Result } from "../../worker/value";
import { me } from "../../worker/who";
import { roleSpend, settleRole } from "./role";

type Paid = { kind: string; target: string; ids?: Obj };
/** What the payment gate does not know: community money and odd marketplace addresses. */
const RULES: readonly [method: string, address: RegExp, (m: RegExpExecArray) => Paid][] = [
  ["POST", /^groups\.roblox\.com\/v1\/groups\/(\d+)\/payouts\/?$/i, (m) => ({ kind: "payout", target: m[1]! })],
  ["POST", /^groups\.roblox\.com\/v1\/groups\/create\/?$/i, () => ({ kind: "group.create", target: "new" })],
  ["PATCH", /^groups\.roblox\.com\/v1\/groups\/(\d+)\/name\/?$/i, (m) => ({ kind: "group.rename", target: m[1]! })],
  ["POST", /^(?:economy\.roblox\.com\/.*purchase|apis\.roblox\.com\/(?:marketplace-sales|game-passes|developer-products|marketplace-fiat-service|creator-marketplace-purchasing-service)\/.*(?:purchase|products\/\d+))/i,
    (m) => ({ kind: "raw", target: m.input.toLowerCase() })],
];
/** The tool that can send it again with force. */
const TOOL: Readonly<Record<string, string>> = { buy: "roxtra_buy", buy_resale: "roxtra_buy buy_resale", ps_renew: "roxtra_private_servers subscription", ps_create: "roxtra_private_servers create",
  payout: "roxtra_group_payouts one_time", "group.create": "roxtra_group_settings create_group", "group.rename": "roxtra_group_settings rename" };
/** What a raw request pays for, or null. */
export function paidBy(url: URL, method: string, body: unknown): Paid | null {
  const known = spendOf(method, url.href, body); if (known) return known;
  const at = url.hostname + url.pathname;
  for (const [verb, re, make] of RULES) { const m = verb === method ? re.exec(at) : null; if (m) return make(m); }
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
    s = { uid, kind: paid.kind, target: paid.target, ids: paid.ids, noForce: true, check: "Look at roxtra_wallet transactions (transactionType Purchase)." + (TOOL[paid.kind] ? ` If it did not go through, ${TOOL[paid.kind]} takes force:true.` : " Call again after three minutes: the purchase history is read first, and nothing is sent when it is there.") };
    settle = paid.kind === "payout" ? undefined : settleByHistory(uid, paid.kind.startsWith("buy") || (paid.kind === "raw" && !paid.target.includes("fiat")), f);
  }
  const prior = await priorSpend(s, {}, settle); if (prior) return prior as Failure;
  const x = await spend(s, {}, send);
  return x.ok ? x.r : x;
}
