// roxtra_roblox_fetch may send a purchase by hand. It stays allowed, but it leaves the same record as the tool for it: while a payment has no
// known outcome, the same one is refused here and there. What only its own tool can record or check is refused here, with that tool's name.
import type { Job } from "../../areas";
import { host } from "../../worker/host";
import { type Answer, type Fetch, request } from "../../worker/roblox";
import { byStatus, marketVerdict, priorSpend, shared, type Spend, spend, type Verdict } from "../../worker/spend";
import { fail, type Failure, isFail, isObj, type Obj, qs, type Result } from "../../worker/value";
import { me } from "../../worker/who";
import { roleSpend, settleRole } from "./role";

type Paid = { kind: string; target: string; ids?: Obj };
/** What the payment gate does not know: community money and odd marketplace addresses. */
const RULES: readonly [method: string, address: RegExp, (m: RegExpExecArray) => Paid][] = [
  ["POST", /^groups\.roblox\.com\/v1\/groups\/(\d+)\/payouts$/, (m) => ({ kind: "payout", target: m[1]! })],
  ["POST", /^groups\.roblox\.com\/v1\/groups\/create$/, () => ({ kind: "group.create", target: "new" })],
  ["PATCH", /^groups\.roblox\.com\/v1\/groups\/(\d+)\/name$/, (m) => ({ kind: "group.rename", target: m[1]! })],
  ["POST", /purchase|^apis\.roblox\.com\/(?:marketplace-sales|game-passes|developer-products|marketplace-fiat-service)\/.*products\/\d|^auth\.roblox\.com\/v\d+\/username$|\/ads-management\/.*(?:billing|credit)/,
    (m) => ({ kind: "raw", target: m.input })],
];
/** These cost Robux or ad money too, and only their tool reads the live price and knows how to find out what a lost try did. */
const REFUSED: readonly [method: RegExp, address: RegExp, tool: string][] = [
  [/^POST$/, /^itemconfiguration\.roblox\.com\/v\d+\/collectibles\/[^/]+\/restock$/, "roxtra_listing restock"],
  [/^POST$/, /^itemconfiguration\.roblox\.com\/v\d+\/collectibles$/, "roxtra_listing publish"],
  [/^POST$/, /^itemconfiguration\.roblox\.com\/v\d+\/bundles$/, "roxtra_creations bundle_create"],
  [/^POST$/, /^apis\.roblox\.com\/assets\/(?:user-auth\/)?v\d+\/assets$/, "roxtra_upload upload"],
  [/^POST$/, /^badges\.roblox\.com\/v\d+\/universes\/\d+\/badges$/, "roxtra_badge create"],
  [/^POST$/, /^billing\.roblox\.com\/v\d+\/developer-exchange-request$/, "roxtra_wallet devex_request"],
  [/^POST$/, /^trades\.roblox\.com\/v\d+\/trades\/(?:send|\d+\/(?:counter|accept))$/, "roxtra_trades send, counter or accept"],
  [/^POST$/, /^apis\.roblox\.com\/transfer\/v\d+\/robux-transfer\//, "the Send Robux window on a profile, pressed by a person"],
  [/^(?:POST|PATCH|PUT)$/, /^apis\.roblox\.com\/ads-management\/v\d+\/campaigns(?:\/|$)/, "roxtra_ads"],
  [/^POST$/, /^adconfiguration\.roblox\.com\/v\d+\/sponsored-campaigns\/create$/, "roxtra_ads sponsor_create"],
];
/** The tool that can send it again with force. */
const TOOL: Readonly<Record<string, string>> = { buy: "roxtra_buy", buy_resale: "roxtra_buy buy_resale", ps_renew: "roxtra_private_servers subscription", ps_create: "roxtra_private_servers create",
  payout: "roxtra_group_payouts one_time", "group.create": "roxtra_group_settings create_group", "group.rename": "roxtra_group_settings rename" };
/** One spelling per address: Roblox may read %70urchase, a double slash or capitals like the plain one. */
function plainUrl(url: URL): URL {
  const u = new URL(url); let path = url.pathname;
  for (let was = ""; was !== path;) { was = path; path = path.replace(/%[0-7][0-9a-f]/gi, decodeURIComponent); } // one by one, also what was encoded twice: a broken % elsewhere must not hide the rest
  u.pathname = path; // the browser's own reading first: it takes out dots, tabs and backslashes, which can leave a double or last slash
  u.pathname = host().pay.noZeros(u.pathname.replace(/\/{2,}/g, "/").replace(/(.)\/$/, "$1")).toLowerCase();
  return u;
}
/** What a raw request pays for, or null. */
function paidBy(url: URL, method: string, body: unknown): Paid | null {
  const known = host().pay.spendOf(method, url.href, body); if (known) return known;
  const at = url.hostname + url.pathname;
  for (const [verb, re, make] of RULES) { const m = verb === method ? re.exec(at) : null; if (m) return make(m); }
  return null;
}

/** A slow answer, and a list that is behind. */
const LATE_MS = 180_000;
/** What became of the first try. Owning the item proves it, as in roxtra_buy. A purchase in the history proves nothing: its rows don't say which
 *  request made them. No purchase at all around that time, in a list that reaches back that far: nothing was bought. That counts only for a payment that
 *  was sent once, from here, and that Roblox did not call pending. `listed`: this kind of payment always shows in that list. */
const settleBuy = (uid: number, listed: boolean, f: Fetch) => async (job: Job): Promise<Obj | null | false> => {
  const ids = job.ids ?? {}, item = /^(Asset|Bundle|GamePass):(\d+)$/.exec(String(ids.target));
  if (item) { const r = await request(host().pay.ownedUrl(uid, item[1] as "Asset", Number(item[2])), {}, f); if (r.ok && r.data === true) return { bought: true, alreadyOwned: true }; }
  if (!listed || !(ids.raw || job.kind === "raw") || ids.again || ids.pending || Date.now() < job.at + LATE_MS) return null;
  const r = await request(`https://apis.roblox.com/transaction-records/v1/users/${uid}/transactions${qs({ transactionType: "Purchase", limit: 100, sortOrder: "Desc" })}`, { patience: 10_000 }, f);
  const data = r.ok && isObj(r.data) ? r.data : {}, from = job.at - 60_000, to = job.at + LATE_MS; // a minute between two clocks
  const at = Array.isArray(data.data) ? (data.data as unknown[]).map((x) => isObj(x) ? Date.parse(String(x.created)) : NaN) : null;
  if (!at || at.some((t) => Number.isNaN(t) || (t >= from && t <= to))) return null;
  return at.some((t) => t < from) || !data.nextPageCursor ? false : null;
};

/** Send a raw write; one that pays goes through the record first. */
export async function rawSpend(given: URL, method: string, body: unknown, send: () => Promise<Answer>, f: Fetch): Promise<Answer | Failure | Extract<Result, { ok: true }>> {
  const url = plainUrl(given), at = url.hostname + url.pathname, own = REFUSED.find(([verb, re]) => verb.test(method) && re.test(at));
  if (own) return fail("use_tool", `This request can cost Robux or money, so ROXTRA sends it only through ${own[2]}, which checks the price and keeps a record. Nothing was sent.`);
  const role = method === "POST" ? /^groups\.roblox\.com\/v1\/groups\/(\d+)\/rolesets\/create$/.exec(at) : null, b = isObj(body) ? body : {}, rank = Number(b.rank);
  let s: Spend, settle, verdict: (r: Answer) => Verdict = byStatus;
  if (role) {
    s = roleSpend(Number(role[1]), String(b.name ?? ""), rank); settle = settleRole(Number(role[1]), String(b.name ?? ""), rank, f);
  } else {
    const paid = paidBy(url, method, body); if (!paid) return send();
    const uid = await me(f); if (isFail(uid)) return uid;
    const { kind, target } = paid, buys = kind === "buy" || kind === "buy_resale";
    const what = { since: Date.now(), kind, target, ids: { ...paid.ids, raw: 1 }, noForce: true, check: "Look at roxtra_wallet transactions (transactionType Purchase)." + (TOOL[kind] ? ` If it did not go through, ${TOOL[kind]} takes force:true.`
      : " It is sent again only when your purchase history shows no purchase at all in the three minutes after the first try. Otherwise finish it on Roblox.") };
    s = kind === "payout" || kind === "group.rename" ? await shared(what) : { ...what, uid }; // a community's money: one record for all its managers
    if (buys || kind === "raw") settle = settleBuy(uid, buys || !/fiat|username|ads-management/.test(target), f);
    if (buys) verdict = marketVerdict;
    else if (kind === "raw") verdict = (r) => isObj(r.data) && "purchased" in r.data ? marketVerdict(r) : byStatus(r);
  }
  const prior = await priorSpend(s, {}, settle); if (prior) return prior as Failure;
  const got: { r?: Answer } = {}, x = await spend(s, {}, async () => got.r = await send(), verdict);
  if (x.ok) return x.r;
  return x.code === "purchase_refused" && got.r ? got.r : x; // a refusal inside a 200: the chat gets Roblox's own words, as before
}
