// Revenue analytics on /transactions (lazy ES module, built as content/revenue-ui.js; imported by content/transactions.ts only
// when the user opens the "Revenue analytics" section under Roblox's Summary table). Read-only GETs.
import { rbx } from "../shared/api";
import { getTransactionTotals } from "../shared/api";
import { orHidden } from "../shared/creatorApi";
import { timeFrame } from "../shared/creator";
import { userIncomeLines } from "../shared/revenue";
import { AN_CSS, revenueView, type Page } from "../shared/revenueView";
import type { MoneyCfg } from "../shared/creatorFinance";
import { h, injectStyle } from "../shared/dom";
import { sectionHead } from "../shared/sectionHead";
import { requireViewerId } from "../shared/session";
import { loadSettings } from "../shared/settingsCore";

export const USER_TYPES: [string, string][] = [
  ["Sale", "Sales"], ["AffiliateSale", "Affiliate sales"], ["GroupPayout", "Community payouts"], ["EngagementPayout", "Engagement payouts"],
  ["AdsRevsharePayout", "Immersive ads"], ["SubscriptionsRevsharePayout", "Subscriptions"], ["PrivateServerEngagementPayout", "Private server engagement"],
];

export function userAnalytics(uid: number, money: MoneyCfg): HTMLElement {
  return revenueView({
    label: "you", types: USER_TYPES, money, availableLabel: "Robux balance", availableShort: "Balance",
    page: (type, cursor) => orHidden(rbx<Page>(`https://apis.roblox.com/transaction-records/v1/users/${uid}/transactions?transactionType=${encodeURIComponent(type)}&limit=100&sortOrder=Desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      { private: true, ttl: 60_000, retry429: false })),
    summary: async (p) => { const t = await orHidden(getTransactionTotals(uid, timeFrame(p))); return t == null ? null : { lines: userIncomeLines(t), pending: null }; },
    available: () => orHidden(rbx<{ robux?: number }>(`https://economy.roblox.com/v1/users/${uid}/currency`, { private: true, ttl: 60_000, retry429: false }))
      .then((r) => (typeof r?.robux === "number" && Number.isFinite(r.robux) ? r.robux : null)).catch(() => null),
  });
}

/** The section under Roblox's Summary table. React redraws the summary when its period or tab changes; the SAME section (state kept)
 *  is put back shortly after a click, never by an observer. */
// The summary-table selector is from RoValra (GPL-3.0) src/content/features/transactions/spending.js ROW_SELECTOR @284a706, https://github.com/NotValra/RoValra.
export async function mountTx(summarySel = "#transactions-web-app .summary table.summary"): Promise<void> {
  if (document.getElementById("rx-revenue") || (await loadSettings())["transactions.analytics"] === false) return;
  const body = h("div");
  const show: HTMLButtonElement = h("button", { type: "button", class: "rx-an-btn", "aria-expanded": "false", onclick: async () => {
    if (body.childElementCount) { const open = body.hidden; body.hidden = !open; show.textContent = open ? "Hide" : "Show"; show.setAttribute("aria-expanded", String(open)); return; }
    show.disabled = true; show.textContent = "Loading…";
    try {
      const [uid, cfg] = await Promise.all([requireViewerId(), loadSettings()]);
      body.append(userAnalytics(uid, { code: typeof cfg["money.currency"] === "string" ? cfg["money.currency"] : "USD" }));
      show.textContent = "Hide"; show.setAttribute("aria-expanded", "true");
    } catch { show.textContent = "Show"; body.replaceChildren(h("div", { class: "rx-an-msg" }, "Could not load. Log in to Roblox and try again.")); }
    finally { show.disabled = false; }
  } }, "Show");
  injectStyle("roxtra-analytics", AN_CSS);
  const sec = h("section", { id: "rx-revenue", class: "rx-an", style: { margin: "24px 0" } }, sectionHead("Revenue analytics", "Revenue analytics", [show]), body);
  const put = () => {
    const t = document.querySelector(summarySel);
    if (t && t.nextElementSibling !== sec) t.insertAdjacentElement("afterend", sec);
  };
  put();
  addEventListener("click", () => { setTimeout(put, 400); setTimeout(put, 1500); }, { passive: true });
}
