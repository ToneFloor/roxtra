// Revenue analytics. The view itself belongs to Trades and money; this says where the numbers of a community come from.
import { h } from "../../core";
import { revenueView } from "../trades-money/public";
import { funds, groupRevenue, groupTransactions } from "./api";
import type { Tools } from "./config-tabs";

const TYPES = [["Sale", "Sales"], ["EngagementPayout", "Daily engagement rewards"], ["AdsRevsharePayout", "Immersive ads"], ["SubscriptionsRevsharePayout", "Subscriptions"], ["PublishingAdvanceRebates", "Publishing advance rebates"], ["AffiliateSale", "Affiliate sales"]] as const;
export async function revenue(c: Tools): Promise<HTMLElement> {
  const view = revenueView({
    label: `community-${c.gid}`, types: TYPES, currency: c.page.get("money.currency"), availableLabel: "Funds available", availableShort: "Funds", flip: ["GroupPayout"], // a payout leaves the community
    page: async (type, cursor, signal) => { const p = await groupTransactions({ signal }, c.gid, type, cursor); return p && { data: (p.raw as { data: never[] }).data, nextPageCursor: p.next }; },
    summary: async (period, signal) => { const r = await groupRevenue({ signal }, c.gid, period); return r && { lines: [...r.lines], pending: r.pending }; },
    available: (signal) => funds({ signal }, c.gid),
  });
  // that view is found and drawn in the page itself, so it lives next to our root and shows through a slot
  view.slot = "revenue";
  c.host.append(view);
  return h("div", null, h("slot", { name: "revenue" }));
}
