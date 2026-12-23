// roxtra_ads. Whatever can make an advertiser pay more goes through the spending rule: the total is agreed first, saved, then sent once.
import { type Answer, type Fetch } from "../../worker/roblox";
import { byStatus, priceGuard, priorSpend, shared, type Spend, spend, type Verdict } from "../../worker/spend";
import { bad, type Failure, fail, isObj, type Obj, pathId, posInt, qs, type Result, stable } from "../../worker/value";
import type { Job } from "../../areas";
import { host } from "../../worker/host";
import { cursor, maybeId, maybeText, oneOf, single, wordId } from "../args";
import { type Action, askObject, call, check, idOf, me, must, objectOf, type Req, req, str, transmit, twoStep, unsent, wrong } from "../kit";
import { AP, body, hiding, limit, look, looks } from "./shared";

const ADS = `${AP}/ads-management/v1`, SPONSOR = "https://adconfiguration.roblox.com/v2/sponsored-campaigns", DAY = 86_400_000;
const page = (p: Obj) => ({ maxPageSize: limit(p), pageToken: cursor(p) }), group = (p: Obj) => qs({ groupId: maybeId(p, "groupId") });
const campaign = (p: Obj) => `${ADS}/campaigns/${wordId(p, "campaignId")}`;
const o = (v: unknown): Obj => isObj(v) ? v : {};

/** What the campaign can cost in all, in micro-USD: the amount, times the days when it is per day. Null: there is no end to it. */
function total(c: Obj): number | null {
  const { amountMicros, type } = o(c.budget), days = o(c.schedule).durationInDays, amount = typeof amountMicros === "string" && /^\d{1,15}$/.test(amountMicros) ? Number(amountMicros) : NaN;
  const all = type === "LIFETIME" ? amount : type === "DAILY" && Number.isSafeInteger(days) && (days as number) > 0 ? amount * (days as number) : NaN;
  return Number.isSafeInteger(all) ? all : null;
}
function agreed(live: number | null, p: Obj): Failure | null {
  if (p.dryRun === true && p.expectedTotalMicros === undefined) return null; // the dry run is the quote
  if (live === null) return fail("spend_unbounded", "The total ad spend has no limit: set budget.type (DAILY or LIFETIME), budget.amountMicros and schedule.durationInDays above 0. Nothing was changed.");
  if (!Number.isSafeInteger(p.expectedTotalMicros)) return bad(`Pass expectedTotalMicros: the total spend the user agreed to, in micro-USD (this one is ${live}). Get it with dryRun:true.`);
  return live === p.expectedTotalMicros ? null : fail("price_changed", `The total ad spend is ${live} micro-USD ($${(live / 1e6).toFixed(2)}), not the expected ${String(p.expectedTotalMicros)}. Nothing was changed.`, { live, expected: p.expectedTotalMicros });
}
const quote = (micros: number | null) => ({ totalMicros: micros, totalUsd: micros === null ? null : micros / 1e6 });

/** The fields that move money. Roblox may read "Budget" like "budget"; the check would not see it, so another spelling is refused. */
const MONEY = ["budget", "schedule", "status", "autoReloadAdCreditEnabled"];
function moneyBody(p: Obj, names = MONEY): Obj {
  const b = body(p);
  for (const k of Object.keys(b)) { const real = names.find((m) => m.toLowerCase() === k.toLowerCase()); if (real && real !== k) wrong(`Write ${real} exactly like that, not ${k}.`); }
  for (const k of ["budget", "schedule"]) if (k in b && !isObj(b[k])) wrong(`body.${k} must be an object.`);
  return b;
}
async function live(url: string, f: Fetch): Promise<Obj> { return must(await askObject(url, f)).data; }

/** An answer that is no object confirms nothing. */
const verdict = (r: Answer): Verdict => r.ok && !isObj(r.data) ? "unknown" : byStatus(r);
/** After all checks. `make` gets the token under which Roblox drops a second copy. */
async function pay(s: Spend, p: Obj, f: Fetch, make: (token: string) => Req): Promise<unknown> {
  if (p.dryRun === true) return unsent(make("(set when sent)"), { quote: s.quote });
  const code = twoStep(p), x = await spend(s, p, (token) => transmit(make(token), f, code), verdict);
  return x.ok ? x.r.data : x;
}

/** Ids of the advertiser's campaigns with this name in this experience. Null when the list can't be read whole.
 *  Guess: {campaigns: [{id, name, targetUniverseId}], nextPageToken}. Another shape proves nothing, so a retry stays refused. */
async function sameCampaigns(w: Obj, f: Fetch): Promise<string[] | null> {
  const d = objectOf(await askObject(`${ADS}/campaigns${qs({ groupId: w.group, maxPageSize: 100 })}`, f));
  return !w.name || !Array.isArray(d.campaigns) || d.nextPageToken ? null : d.campaigns.filter((c) => isObj(c) && pathId(c.id) && c.name === w.name && posInt(c.targetUniverseId) === w.universe).map((c) => String(c.id));
}
async function sha256(s: string): Promise<string> { return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join(""); }

async function create(p: Obj, f: Fetch): Promise<unknown> {
  if (p.groupId !== undefined) wrong("campaign_create does not send groupId. Name the advertiser in body.");
  const b = moneyBody(p), cost = total(b); check(agreed(cost, p));
  const uid = await me(f), universe = posInt(b.targetUniverseId), by = posInt(b.groupId) ?? undefined;
  const what = { since: Date.now(), kind: "ads.campaign_create", target: `${by ? `group:${by}` : "user"}:${universe ?? "other"}`, check: "the campaign list (roxtra_ads campaigns) and billing.", quote: quote(cost) };
  const s: Spend = by ? await shared(what) : { ...what, uid }; // a community's campaign: one record for all its managers
  const prior = await priorSpend(s, p, async ({ ids = {} }) => { // proof: a campaign that was not there before
    const before = ids.before, now = Array.isArray(before) ? await sameCampaigns(ids, f) : null, made = now?.find((x) => !(before as unknown[]).includes(x));
    return made ? { campaignId: made, name: ids.name } : null;
  });
  if (prior) return prior;
  // Roblox remembers the key for 24 hours: the same campaign again, with its fields in any order, takes the same key and so cannot be made twice.
  // Another manager gets the old key only while that try is open. After a clear answer theirs is a campaign of its own.
  const mine = (j: Job) => j.creator === `user:${uid}` || j.ids?.sender === uid || (!!by && (j.state === "sending" || j.state === "unknown"));
  const hash = await sha256(stable(b)), same = await host().findJob((j) => j.kind === s.kind && mine(j) && j.ids?.hash === hash && Date.now() - j.at < DAY - 3_600_000);
  const key = str(b.idempotencyKey) || str(same?.ids?.key) || same?.token;
  if (p.dryRun !== true) { const who = { name: b.name, universe, group: by }; s.ids = { hash, key, sender: uid, ...who, before: await sameCampaigns(who, f) }; }
  return pay(s, p, f, (token) => req("POST", `${ADS}/campaigns`, { ...b, idempotencyKey: key ?? token }));
}

/** Every value of `want` is in `now`. */
const covers = (now: unknown, want: unknown): boolean => isObj(want) ? isObj(now) && Object.keys(want).every((k) => covers(now[k], want[k])) : stable(now) === stable(want);
async function update(p: Obj, f: Fetch): Promise<unknown> {
  const url = campaign(p), id = wordId(p, "campaignId"), b = moneyBody(p), request = req("PATCH", url, b);
  // Only stopping is free of checks; a status we don't know may start it.
  const dearer = "budget" in b || "schedule" in b || b.autoReloadAdCreditEnabled === true || ("status" in b && b.status !== "PAUSED" && b.status !== "CANCELLED");
  if (!dearer) return call(() => request)(p, f, "");
  const want = Object.fromEntries(MONEY.filter((k) => k in b).map((k) => [k, b[k]]));
  await me(f); // signed in? The record is the campaign's, whoever asks
  const s = await shared({ since: Date.now(), kind: "ads.campaign_update", target: id, check: "the campaign's live budget, schedule and status (roxtra_ads campaigns with campaignId).", ids: { want } });
  const prior = await priorSpend(s, p, async (job) => covers(await live(url, f), job.ids?.want) ? { campaignId: id, applied: job.ids?.want } : null);
  if (prior) return prior;
  const now = await live(url, f), cost = total({ budget: { ...o(now.budget), ...o(b.budget) }, schedule: { ...o(now.schedule), ...o(b.schedule) } }); check(agreed(cost, p));
  return pay({ ...s, quote: quote(cost) }, p, f, () => request);
}
async function toggle(p: Obj, f: Fetch): Promise<unknown> {
  const status = oneOf(p, "status", ["ACTIVE", "PAUSED"]), url = campaign(p), adId = wordId(p, "adId"), request = req("PATCH", `${url}/ads/${adId}`, { status });
  if (status === "PAUSED") return call(() => request)(p, f, "");
  await me(f); // signed in?
  const s = await shared({ since: Date.now(), kind: "ads.ad_toggle", target: `${wordId(p, "campaignId")}:${adId}`, check: "the ad's live status (roxtra_ads ads with campaignId)." });
  const prior: Result | null = await priorSpend(s, p, async () => { const { ads } = await live(`${url}/ads`, f); return Array.isArray(ads) && ads.some((x) => isObj(x) && String(x.id) === adId && x.status === "ACTIVE") ? { adId, status } : null; });
  if (prior) return prior;
  const cost = total(await live(url, f)); check(agreed(cost, p));
  return pay({ ...s, quote: quote(cost) }, p, f, () => request);
}

/** Robux, not dollars: the daily bid times the days. ROXTRA knows no list of sponsored items, so an unanswered try stays open until force:true. */
async function sponsor(p: Obj, f: Fetch): Promise<unknown> {
  if (p.groupId !== undefined) wrong("sponsor_create does not send groupId. Name the advertiser in body.");
  const b = moneyBody(p, ["dailyBidAmountInRobux", "startDate", "endDate"]), dailyBid = b.dailyBidAmountInRobux as number, days = Math.ceil((Date.parse(String(b.endDate)) - Date.parse(String(b.startDate))) / DAY);
  if (!Number.isSafeInteger(dailyBid) || dailyBid < 1 || !(days > 0)) wrong("body needs dailyBidAmountInRobux (whole Robux) and a startDate before endDate.");
  check(priceGuard(dailyBid * days, p.expectedPrice, "total bid (daily bid × days)", p.dryRun));
  await me(f); // signed in?
  const s = await shared({ since: Date.now(), kind: "ads.sponsor_create", target: `${posInt(b.campaignTargetType) ?? "other"}:${posInt(b.campaignTargetId) ?? "other"}`,
    check: "sponsored items in Ads Manager on create.roblox.com, and your Robux transactions (roxtra_wallet).", quote: { robux: dailyBid * days, dailyBid, days } });
  return await priorSpend(s, p) ?? pay(s, p, f, () => req("POST", `${SPONSOR}/create`, b));
}

const card = (k: string, v: unknown) => k === "paymentMethods" && Array.isArray(v) ? `(${v.length} payment methods hidden)` : /^(card|expiration|last4|displayLabel)/i.test(k) ? "(hidden)" : undefined;
export const ads: Record<string, Action> = hiding(card, {
  campaigns: look((p) => { single(p, "campaignId", "groupId"); return req("GET", p.campaignId !== undefined ? campaign(p) : `${ADS}/campaigns${qs({ groupId: maybeId(p, "groupId"), ...page(p) })}`); }),
  ads: look((p) => req("GET", `${campaign(p)}/ads${qs(page(p))}`)),
  advertisable: look((p) => req("GET", `${ADS}/advertisable-universes${group(p)}`)),
  validate: look((p) => req("POST", `${ADS}/campaigns:validate`, body(p))),
  campaign_create: create, campaign_update: update, ad_toggle: toggle,
  estimates: look((p) => req("POST", `${ADS}/${oneOf(p, "kind", ["audience", "performance"])}-estimates`, body(p))),
  options: look((p) => req("GET", `${ADS}/campaign-options${qs({ universeId: maybeId(p, "universeId"), objective: maybeText(p, "objective", 200, 1) })}`)),
  creatives: look((p) => req("GET", p.creativeId !== undefined ? `${ADS}/creatives/${wordId(p, "creativeId")}${group(p)}`
    : `${ADS}/creatives${qs({ groupId: maybeId(p, "groupId"), universeId: maybeId(p, "universeId"), isArchived: typeof p.archived === "boolean" ? p.archived : undefined, ...page(p) })}`)),
  creative_create: call((p) => req("POST", `${ADS}/creatives${group(p)}`, { assetId: String(idOf(p, "assetId")), universeId: String(idOf(p, "universeId")) })),
  creative_update: call((p) => req("PATCH", `${ADS}/creatives/${wordId(p, "creativeId")}${group(p)}`, body(p))),
  billing: look((p) => {
    single(p, "billingAccountId", "groupId");
    if (p.billingAccountId === undefined) return req("GET", `${ADS}/billing-accounts${qs({ groupId: maybeId(p, "groupId"), ...page(p) })}`);
    const one = `${ADS}/billing-accounts/${wordId(p, "billingAccountId")}`;
    return req("GET", p.ledger === undefined ? one : `${one}/payment-activities${qs({ ledger: oneOf(p, "ledger", ["CARD", "AD_CREDIT"]), ...page(p) })}`);
  }),
  sponsor_targets: looks((p) => ({ assetTypeIds: req("GET", `${SPONSOR}/eligible-asset-type-ids`), ...(p.body !== undefined ? { targets: req("POST", `${SPONSOR}/eligible-campaign-targets`, body(p)) } : {}) })),
  sponsor_create: sponsor,
  sponsor_stop: call((p) => req("POST", `${SPONSOR}/stop`, { adSetId: idOf(p, "adSetId") })),
});
