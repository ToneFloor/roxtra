// What the money tab of the dashboard adds up. No page, no network.
import { many } from "../../core/format";
import { isObj } from "./parse";

export const PERIODS = [["Day", "Last day"], ["Week", "Last week"], ["Month", "Last month"], ["Year", "Last year"]] as const;
export type Period = (typeof PERIODS)[number][0];
/** The totals that are creator income, which the Developer Exchange can cash out. Bought Robux, stipends, trades and transfers are not. */
const EARNED = [
  "salesTotal", "affiliateSalesTotal", "affiliatePayoutTotal", "groupPayoutsTotal", "premiumPayoutsTotal", "groupPremiumPayoutsTotal", "adsRevsharePayoutsTotal", "groupAdsRevsharePayoutsTotal",
  "subscriptionsRevshareTotal", "groupSubscriptionsRevshareTotal", "publishingAdvanceRebatesTotal", "licensingPaymentTotal", "privateServerEngagementPayoutsTotal",
] as const;
/** Kinds of income Roblox names without an amount. */
export const unread = (totals: unknown): number => (isObj(totals) ? EARNED.filter((k) => k in totals && !Number.isFinite(totals[k])).length : 0);
/** null: none of these totals was in the answer, or only zeros beside unreadable ones. That is not the same as having earned nothing. */
export function earned(totals: unknown): number | null {
  if (!isObj(totals)) return null;
  const known = EARNED.map((k) => totals[k]).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const sum = known.reduce((n, v) => n + Math.max(0, v), 0);
  return known.length && (sum || !unread(totals)) ? sum : null;
}
/** Payouts of a community and the viewer's own purchases leave, whatever sign Roblox gives them. */
export const outgoing = (sums: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(sums).map(([k, v]) => [k, typeof v === "number" && /^(groupPayoutRobux|purchasesTotal)$/.test(k) ? -Math.abs(v) : v]));
export const spent = (totals: unknown): number | null => { const v = isObj(totals) ? totals["purchasesTotal"] : null; return typeof v === "number" && Number.isFinite(v) ? Math.abs(v) : null; };
/** Roblox lists a payout as income. For the community it is money that leaves. */
export const signedFor = (type: string, amount: number): number => (type === "GroupPayout" ? -Math.abs(amount) : amount);
/** What the search for more communities found, in words that never claim more than was checked. */
export function checked(asked: number, found: number, failed: number, left: number): string {
  const s = (n: number) => many(n, "community", "communities");
  return [found ? `${s(found)} added to the list.` : asked > failed ? `None of the ${s(asked - failed)} checked share money with your role.` : "", failed ? `${s(failed)} couldn't be checked.` : "", left ? `${s(left)} not checked yet.` : ""].filter(Boolean).join(" ");
}
