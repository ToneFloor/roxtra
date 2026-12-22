// "Revenue analytics" under Roblox's Summary table. Nothing is asked before Show is pressed.
// The selector of that table is from RoValra (GPL-3.0) src/content/features/transactions/spending.js @284a706, https://github.com/NotValra/RoValra.
import { h, type Feature, type Start } from "../../../core";
import { button, enter, mount } from "../../../ui";
import { whoIs } from "../net";
import { revenueView } from "../public";
import { balance, records, totals } from "./api";

const TABLE = "#transactions-web-app .summary table.summary";
export const feature: Feature = { on: "transactions.analytics", pages: ["transactions"], when: { near: TABLE } };
const TYPES = [["Sale", "Sales"], ["AffiliateSale", "Affiliate sales"], ["GroupPayout", "Community payouts"], ["EngagementPayout", "Engagement payouts"], ["AdsRevsharePayout", "Immersive ads"], ["SubscriptionsRevsharePayout", "Subscriptions"], ["PrivateServerEngagementPayout", "Private server engagement"]] as const;

export const start: Start = (ctx) => {
  const host = h("div", { id: "rx-revenue", style: "margin:24px 0" }), root = mount(host, { signal: ctx.signal, css: "header{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:40px}" }), body = h("div", { hidden: true }, h("slot"));
  let view: HTMLElement | null = null;
  const says = h("p", { role: "status", class: "muted" }), b = button({ label: "Show", size: "s", pressed: false, onPress: async () => {
    if (!view) {
      b.set({ busy: true }); says.textContent = "";
      const uid = await whoIs(ctx);
      b.set({ busy: false });
      if (!uid) { says.textContent = "Log in to Roblox to see this."; return; }
      const { userIncomeLines } = await import("./revenue");
      view = revenueView({ label: "you", types: TYPES, currency: ctx.get("money.currency"), availableLabel: "Robux balance", availableShort: "Balance",
        page: async (type, cursor, signal) => { const p = await records({ signal }, uid, type, cursor, false); return { data: p.data, nextPageCursor: p.next }; },
        summary: async (p, signal) => ({ lines: userIncomeLines(await totals({ signal }, uid, p)), pending: null }), available: (signal) => balance({ signal }, uid) });
      host.append(view);
    }
    const open = !!body.hidden;
    body.hidden = !open; b.set({ label: open ? "Hide" : "Show", pressed: open });
    if (open) void enter(body, { from: "fade" });
  } });
  root.box.append(h("header", null, h("h2", null, "Revenue analytics"), b.el), says, body);
  // Roblox draws this table again when its period changes: the same section goes back under the new one
  ctx.place(host, { at: TABLE, where: "after" });
};
