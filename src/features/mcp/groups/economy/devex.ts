// Cashing out Robux for money (DevEx). Roblox has no duplicate check here, so everything has to be readable and equal to what was confirmed.
import { type Fetch, request } from "../../worker/roblox";
import { priceGuard, priorSpend, type Spend, spend } from "../../worker/spend";
import { isObj, type Obj, posInt, robux } from "../../worker/value";
import { type Action, ask, check, dry, me, num, objectOf, stop, str, twoStep, wrong } from "../kit";

const EC = "https://economy.roblox.com/v1", BILL = "https://billing.roblox.com/v1", DATA = "https://apis.roblox.com/creator-devex-data-service/v1";

/** Splits a cash-out over Roblox's rates as its DevEx page does (create.roblox.com, chunk 3_l81-uo1m9js `A`): O18 Robux first, then Robux at
 *  the old 0.0035 mark, then the rest at today's rate. Null when a number it needs is missing. */
export function devexQuote(amount: number, e: Obj) {
  const o18 = e.shouldDisplayEffectiveO18Robux === true ? num(e.effectiveO18Robux) : e.shouldDisplayEffectiveO18Robux === false ? 0 : null, old = num(e.robuxAt35WatermarkRobux);
  if (o18 === null || old === null) return null;
  const buckets: { key: string; robux: number; rate: number; usd: number }[] = [];
  let left = amount;
  for (const [key, has, rate] of [["O18", o18, num(e.effectiveO18ToUsdRate)], ["R35", old, num(e.robuxAt35ToUsdRate)], ["R38", Math.max(0, amount - old - o18), num(e.robuxAt38ToUsdRate)]] as const) {
    const take = Math.min(left, has); if (take <= 0) continue;
    if (!rate) return null;
    buckets.push({ key, robux: take, rate, usd: take * rate }); left -= take;
  }
  const o18Amount = buckets.find((b) => b.key === "O18")?.robux ?? 0;
  // the page sends the split only when it covers everything
  return { robux: amount, cashUsd: Math.round(buckets.reduce((s, b) => s + b.usd, 0) * 100) / 100, buckets, standardAmount: left === 0 ? amount - o18Amount : 0, o18Amount: left === 0 ? o18Amount : 0 };
}

async function state(p: Obj, f: Fetch) {
  const [info, eligibility, rate, eligibleRobux, balance, estimate] = await Promise.all([`${EC}/developer-exchange/info`, `${BILL}/developer-exchange/eligibility`, `${BILL}/developer-exchange-rate`,
    `${DATA}/devexEligibleRobux`, `${EC}/user/currency`, `${BILL}/estimated-fiat?robuxAmount=0`].map((u) => ask(u, f))) as [Asked, Asked, Asked, Asked, Asked, Asked];
  const i = info.ok && isObj(info.data) ? info.data : null, decision = objectOf(eligibility).decision;
  // maxRobuxCanCashOut is Roblox's limit per cash-out (20 billion), not what you have. The lowest of the three counts, and all three must be readable.
  const caps = [i?.maxRobuxCanCashOut, objectOf(balance).robux, objectOf(eligibleRobux).eligibleRobux].map(robux), max = caps.includes(null) ? null : Math.min(...caps as number[]);
  const amount = posInt(p.robux) ?? max, quote = amount && estimate.ok && isObj(estimate.data) ? devexQuote(amount, estimate.data) : null;
  const seen = Object.fromEntries(Object.entries({ info, eligibility, rate, eligibleRobux, balance, estimate }).map(([k, r]) => [k, r.ok ? r.data : { error: r.error, code: r.code }]));
  return { i, max, min: robux(i?.minRobuxToCashOut), amount, quote, may: isObj(decision) && typeof decision.isEligible === "boolean" ? decision.isEligible : null, view: { ...seen, quote } };
}
type Asked = Awaited<ReturnType<typeof ask>>;

export const devexInfo: Action = async (p, f) => {
  const { i, max, min, may, view } = await state(p, f);
  return { ...view, cashableRobux: max, minRobux: min, canCashOutNow: may === true && i?.canProceedToCashout === true && max !== null && min !== null && max >= min,
    note: "cashableRobux is the lowest of your balance, your eligible (earned) Robux and Roblox's limit per cash-out. null = one of them could not be read." };
};

export const devexRequest: Action = async (p, f) => {
  const dryRun = p.dryRun === true, quoting = dryRun && p.expectedCash === undefined, cash = num(p.expectedCash);
  if (!quoting && (cash === null || cash < 0)) wrong("expectedCash must be the USD amount devex_info showed.");
  const firstName = str(p.firstName).trim(), lastName = str(p.lastName).trim(), emailAddress = str(p.email).trim(), password = str(p.password);
  if (!firstName || !lastName || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailAddress)) wrong("Give firstName, lastName and a valid email (your DevEx details).");
  if (!dryRun && !password) wrong("passwordFile is required: Roblox asks for your password on every cash-out.");
  const code = twoStep(p), uid = await me(f), since = Date.now(), { i, max, min, amount, quote, may, view } = await state(p, f);
  if (!i) return stop("price_unknown", "Could not read DevEx info. Nothing was requested.", view);
  const s: Spend = { uid, since, kind: "devex", target: "cash-out",
    check: "roxtra_wallet devex_info (lastImbursementSubmissionDate, lastImbursementStatus, cashable Robux) and Roblox's DevEx email. Roblox has no duplicate check for cash-outs." };
  // a submission newer than the open try proves that it reached Roblox
  const prior = await priorSpend(s, p, async (job) => Date.parse(str(i.lastImbursementSubmissionDate)) >= job.at ? { requested: true, robux: job.quote, lastImbursementStatus: i.lastImbursementStatus } : null);
  if (prior) return prior;
  if (may === null || min === null || max === null) return stop("price_unknown", "Could not read your DevEx eligibility or limits. Nothing was requested.", view);
  if (i.canProceedToCashout !== true || !may) stop("not_eligible", "Roblox says this account cannot cash out now. Nothing was requested.", view);
  if (max < min) wrong(`You can cash out ${max} Robux, below Roblox's minimum of ${min}. Nothing was requested.`);
  if (!amount || amount > max || amount < min) return wrong(`Cash-out must be between ${min} and ${max} Robux. Nothing was requested.`);
  check(priceGuard(amount, p.expectedRobux, "DevEx Robux amount", p.dryRun));
  if (!quote || quote.cashUsd <= 0) return stop("price_unknown", "Could not read the cash value. Nothing was requested.", view);
  if (!quoting && Math.round(cash! * 100) !== Math.round(quote.cashUsd * 100))
    stop("price_changed", `The cash value is now $${quote.cashUsd.toFixed(2)}, not the expected $${cash!.toFixed(2)}. Nothing was requested.`, { live: quote.cashUsd, expected: cash });
  const url = `${BILL}/developer-exchange-request`, body = { firstName, lastName, emailAddress, password, robuxAmount: amount, standardAmount: quote.standardAmount, o18Amount: quote.o18Amount };
  if (dryRun) return dry("POST", url, { ...body, password: "(read from passwordFile)" }, { quote, eligibility: (view as Obj).eligibility });
  const x = await spend({ ...s, quote: amount }, p, () => request(url, { method: "POST", body, ...code }, f));
  return x.ok ? { requested: true, robux: amount, cashUsd: quote.cashUsd, result: x.r.data, note: "Roblox reviews the request. Nothing is paid out until it approves: see lastImbursementStatus in devex_info." } : x;
};
