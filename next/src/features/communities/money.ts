// What the money tab of the dashboard adds up. No page, no network.
import { isObj } from "./parse";

export const PERIODS = [["Day", "Last day"], ["Week", "Last week"], ["Month", "Last month"], ["Year", "Last year"]] as const;
export type Period = (typeof PERIODS)[number][0];
/** The totals that are creator income, which the Developer Exchange can cash out. Bought Robux, stipends, trades and transfers are not. */
const EARNED = [
  "salesTotal", "affiliateSalesTotal", "affiliatePayoutTotal", "groupPayoutsTotal", "premiumPayoutsTotal", "groupPremiumPayoutsTotal", "adsRevsharePayoutsTotal", "groupAdsRevsharePayoutsTotal",
  "subscriptionsRevshareTotal", "groupSubscriptionsRevshareTotal", "publishingAdvanceRebatesTotal", "licensingPaymentTotal", "privateServerEngagementPayoutsTotal",
] as const;
/** null: none of these totals was in the answer, which is not the same as having earned nothing. */
export function earned(totals: unknown): number | null {
  if (!isObj(totals)) return null;
  const known = EARNED.map((k) => totals[k]).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  return known.length ? known.reduce((n, v) => n + Math.max(0, v), 0) : null;
}
export const spent = (totals: unknown): number | null => { const v = isObj(totals) ? totals["purchasesTotal"] : null; return typeof v === "number" && Number.isFinite(v) ? Math.abs(v) : null; };
/** Roblox lists a payout as income. For the community it is money that leaves. */
export const signedFor = (type: string, amount: number): number => (type === "GroupPayout" ? -Math.abs(amount) : amount);
/** What the search for more communities found, in words that never claim more than was checked. */
export function checked(asked: number, found: number, failed: number, left: number): string {
  const s = (n: number) => `${n} ${n === 1 ? "community" : "communities"}`;
  return [found ? `${s(found)} added to the list.` : asked > failed ? `None of the ${s(asked - failed)} checked share money with your role.` : "", failed ? `${s(failed)} could not be checked.` : "", left ? `${s(left)} not checked yet.` : ""].filter(Boolean).join(" ");
}
