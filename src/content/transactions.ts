// Spending panel on /transactions. Read-only: only GETs, nothing is bought, sold or changed.
// Lazy: nothing is requested until the user opens the panel (100 rows). More rows only on "Load more"
// (hard cap MAX_PAGES), totals and private servers only when their section is opened.
// The button and the panel sit under the page title (shared/dock.ts inPage); without a title they float clear of Roblox's chat.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, closeAnimated, waitFor } from "../shared/dom";
import { inPage } from "../shared/inpage";
import { icon } from "../shared/icons";
import { pendingSection } from "./unpendingUi";
import { requireViewerId } from "../shared/session";
import {
  ApiError, getMyPrivateServers, getTransactions, getTransactionTotals,
  type PrivateServerSub, type TxTimeFrame,
} from "../shared/api";
import {
  TX_TYPES, dayKey, filterTx, grandTotals, normaliseAll, toCsv, totalsByDay, totalsByItem, totalsByMonth,
  type Bucket, type RawTx, type Tx,
} from "../shared/transactions";

const MAX_PAGES = 10;      // 10 x 100 = 1000 rows at most, ever
const LIST_ROWS = 100;     // rows drawn in the list
const CHART_MAX = 60;      // bars drawn

const CSS = `
#rx-spend{font:13px var(--rx-font);color:var(--rx-text)}
#rx-spend .rx-pill{cursor:pointer;font-weight:700;padding:9px 16px;border-radius:99px;border:0;background:var(--rx-primary);color:var(--rx-on-primary);box-shadow:var(--rx-shadow-2)}
#rx-spend .rx-panel{box-sizing:border-box;width:min(760px,calc(100vw - 32px));max-height:86vh;overflow:auto;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:var(--rx-shadow-2);padding:12px;border:1px solid var(--rx-line);transform-origin:100% 100%;animation:rx-pop-in var(--rx-dur-2) var(--rx-ease) both}
#rx-spend h3{margin:0 0 8px;font-size:16px;display:flex;align-items:center;gap:8px;color:var(--rx-text-strong)}
#rx-spend h4{margin:12px 0 4px;font-size:13px;color:var(--rx-text-strong)}
#rx-spend .rx-x{margin-left:auto;cursor:pointer;border:0;background:none;color:inherit;font-size:18px}
#rx-spend .rx-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px}
#rx-spend input,#rx-spend select{font:inherit;padding:4px 6px;border-radius:var(--rx-r1);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:inherit;min-width:0}
#rx-spend .rx-search{flex:1 1 160px}
#rx-spend .rx-btn{cursor:pointer;font:inherit;font-weight:600;padding:5px 12px;border-radius:var(--rx-r1);border:0;background:var(--rx-primary);color:var(--rx-on-primary)}
#rx-spend .rx-btn:disabled{opacity:.45;cursor:default}
#rx-spend .rx-btn.rx-ghost{background:transparent;color:inherit;border:1px solid var(--rx-line)}
#rx-spend .rx-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin:6px 0}
#rx-spend .rx-tile{background:var(--rx-surface-2);border-radius:var(--rx-r2);padding:8px 10px}
#rx-spend .rx-tile b{display:block;font-size:16px;font-variant-numeric:tabular-nums}
#rx-spend .rx-tile span{color:var(--rx-text-muted);font-size:12px}
#rx-spend .rx-out{color:var(--rx-neg)}#rx-spend .rx-in{color:var(--rx-pos)}
#rx-spend svg{width:100%;height:auto;display:block}
#rx-spend .rx-axis{display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;color:var(--rx-text-muted);font-size:12px}
#rx-spend .rx-note,#rx-spend .rx-msg{color:var(--rx-text-muted);font-size:12px;padding:4px 0}
#rx-spend table{width:100%;border-collapse:collapse;font-size:12px}
#rx-spend td,#rx-spend th{padding:4px 6px;border-top:1px solid var(--rx-line);text-align:left;vertical-align:top}
#rx-spend td.rx-n,#rx-spend th.rx-n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
#rx-spend details{margin-top:10px;border-top:1px solid var(--rx-line);padding-top:6px}
#rx-spend summary{cursor:pointer;font-weight:700}
#rx-spend .rx-lg{display:inline-block;width:10px;height:10px;border-radius:2px;margin:0 4px 0 10px}
`;

const R = (n: number) => `R$ ${Math.round(n).toLocaleString()}`;
const sgn = (n: number) => `${n > 0 ? "+" : n < 0 ? "-" : ""}${R(Math.abs(n))}`;
const NS = "http://www.w3.org/2000/svg";
function svg(tag: string, attrs: Record<string, string | number>, ...kids: (Node | string)[]): SVGElement {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const k of kids) el.append(k);
  return el as SVGElement;
}
function select(label: string, opts: [string, string][], value: string, onchange: () => void): HTMLSelectElement {
  const s = h("select", { "aria-label": label, onchange }, ...opts.map(([v, l]) => h("option", { value: v }, l)));
  s.value = value;
  return s;
}
const errText = (e: unknown) =>
  e instanceof ApiError
    ? e.status === 401 || e.status === 403 ? "Log in to Roblox to see your transactions."
      : e.status === 429 ? `Roblox is rate limiting this. Try again in ${e.retryAfter || 30}s.` : `Roblox returned an error (${e.status}).`
    : "Could not load transactions.";

const TOTAL_LABELS: Record<string, string> = {
  purchasesTotal: "Purchases", salesTotal: "Sales of goods", affiliateSalesTotal: "Affiliate sales", affiliatePayoutTotal: "Audience expansion rewards",
  groupPayoutsTotal: "Community payouts", currencyPurchasesTotal: "Currency purchases", tradeSystemEarningsTotal: "Trade earnings", tradeSystemCostsTotal: "Trade costs",
  premiumStipendsTotal: "Robux stipends", premiumPayoutsTotal: "Daily engagement rewards", groupPremiumPayoutsTotal: "Community engagement rewards",
  adSpendTotal: "Sponsored ad spend", developerExchangeTotal: "Developer Exchange", individualToGroupTotal: "Individual to community",
  csAdjustmentTotal: "Roblox adjustments", adsRevsharePayoutsTotal: "Immersive ads payout", subscriptionsRevshareTotal: "Subscriptions revenue share",
  incomingRobuxTransferTotal: "Incoming transfers", outgoingRobuxTransferTotal: "Outgoing transfers", privateServerEngagementPayoutsTotal: "Private server engagement",
};
const humanise = (k: string) => (TOTAL_LABELS[k] ?? k.replace(/Total$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase()));

function chart(series: Bucket[], grain: "day" | "month"): HTMLElement {
  const data = series.slice(-CHART_MAX);
  if (!data.length) return h("div", { class: "rx-note" }, "Nothing to chart.");
  const W = 720, H = 120, padL = 4;
  const max = Math.max(1, ...data.map((d) => Math.max(d.spent, d.earned)));
  const slot = (W - padL) / data.length, bw = Math.max(2, Math.min(24, slot * 0.38));
  const y = (v: number) => H * (1 - v / max);
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Spending per ${grain}` });
  root.append(svg("line", { x1: padL, x2: W, y1: H, y2: H, stroke: "currentColor", "stroke-opacity": ".3" }));
  data.forEach((d, i) => {
    const cx = padL + slot * i + slot / 2;
    const tip = `${d.key}: spent ${R(d.spent)}, earned ${R(d.earned)} (${d.count})`;
    for (const [v, x, fill] of [[d.spent, cx - bw, "var(--rx-neg)"], [d.earned, cx, "var(--rx-pos)"]] as const) {
      if (v <= 0) continue;
      root.append(svg("rect", { x, y: y(v), width: bw, height: H - y(v), fill, rx: 1.5 }, svg("title", {}, tip)));
    }
  });
  const dates = data.length === 1 ? data[0].key : `${data[0].key} – ${data[data.length - 1].key}`;
  return h("div", null, root, h("div", { class: "rx-axis" }, h("span", null, dates), h("span", null, `Max ${R(max)}`)));
}

function download(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  const a = h("a", { href: url, download: name, style: { display: "none" } });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function renewal({ expirationDate, willRenew }: PrivateServerSub): string {
  const at = Date.parse(expirationDate ?? "");
  if (!expirationDate || !Number.isFinite(at)) return willRenew ? "Renews" : "-";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(expirationDate) ? expirationDate : dayKey(at);
  return `${willRenew ? "Renews" : "Expires"} ${date}`;
}

function open(root: HTMLElement, pill: HTMLElement) {
  let uid: number | null = null, raw: RawTx[] = [], rows: Tx[] = [], cursor: string | null = null, pages = 0;
  const cursors = new Set<string>();
  let type = "Purchase", grain: "day" | "month" = "day", gen = 0, loading = false, status = "", timer = 0;

  const search = h("input", { class: "rx-search", "aria-label": "Search transactions", type: "search", placeholder: "Search transactions", oninput: () => { clearTimeout(timer); timer = window.setTimeout(render, 120); } });
  const from = h("input", { type: "date", "aria-label": "From date", onchange: () => render() });
  const to = h("input", { type: "date", "aria-label": "To date", onchange: () => render() });
  const typeSel = select("Transaction type", TX_TYPES.map((t) => [t, t]), type, () => { type = typeSel.value; reset(); });
  const grainSel = select("Chart interval", [["day", "Per day"], ["month", "Per month"]], grain, () => { grain = grainSel.value as "day" | "month"; render(); });
  const more = h("button", { class: "rx-btn rx-ghost", onclick: () => fetchPage() }, "Load more");
  const csvBtn = h("button", { class: "rx-btn", onclick: () => { download(`roxtra-transactions-${type}-${dayKey(Date.now())}.csv`, toCsv(visible())); } }, "Download CSV");
  const tiles = h("div", { class: "rx-tiles" });
  const chartBox = h("div");
  const itemsBox = h("div");
  const listBox = h("div");
  const info = h("div", { class: "rx-note" });
  const totalsBody = h("div", { class: "rx-msg" }, "Open to load.");
  const psBody = h("div", { class: "rx-msg" }, "Open to load.");

  const visible = () => filterTx(rows, { from: from.value, to: to.value, text: search.value, type });

  function render() {
    const v = visible(), g = grandTotals(v);
    const tile = (label: string, val: string, cls = "") => h("div", { class: "rx-tile" }, h("b", { class: cls }, val), h("span", null, label));
    tiles.replaceChildren(tile("Spent", R(g.spent), "rx-out"), tile("Earned", R(g.earned), "rx-in"), tile("Net", sgn(g.net)), tile("Transactions", String(g.count)));
    const series = grain === "day" ? totalsByDay(v) : totalsByMonth(v);
    chartBox.replaceChildren(
      h("div", { class: "rx-note" }, h("span", { class: "rx-lg", style: { background: "var(--rx-neg)", marginLeft: "0" } }), "Spent", h("span", { class: "rx-lg", style: { background: "var(--rx-pos)" } }), "Earned",
        series.length > CHART_MAX ? `  (last ${CHART_MAX} of ${series.length})` : ""),
      chart(series, grain));
    const items = totalsByItem(v).slice(0, 8);
    itemsBox.replaceChildren(items.length ? h("table", null,
      h("tr", null, h("th", null, "Top items"), h("th", { class: "rx-n" }, "Count"), h("th", { class: "rx-n" }, "Spent"), h("th", { class: "rx-n" }, "Earned")),
      ...items.map((i) => h("tr", null, h("td", null, i.name), h("td", { class: "rx-n" }, i.count), h("td", { class: "rx-n" }, i.spent ? R(i.spent) : "-"), h("td", { class: "rx-n" }, i.earned ? R(i.earned) : "-")))) : "");
    listBox.replaceChildren(v.length ? h("table", null,
      h("tr", null, h("th", null, "Date"), h("th", null, "Item"), h("th", null, "By"), h("th", { class: "rx-n" }, "Robux")),
      ...v.slice(0, LIST_ROWS).map((t) => h("tr", null,
        h("td", null, dayKey(t.at)), h("td", null, t.name || t.type, t.pending ? " (pending)" : ""), h("td", null, t.counterparty),
        h("td", { class: `rx-n ${t.amount < 0 ? "rx-out" : "rx-in"}` }, sgn(t.amount))))) : h("div", { class: "rx-msg" }, loading ? "" : "No transactions match."));
    const oldest = rows.length ? dayKey(rows[rows.length - 1].at) : "";
    const capped = pages >= MAX_PAGES;
    info.textContent = status || `Showing ${v.length} of ${rows.length} loaded${v.length > LIST_ROWS ? ` (list shows the first ${LIST_ROWS}; CSV has all ${v.length})` : ""}` +
      `${oldest ? `, oldest ${oldest}` : ""}. Filters only apply to loaded transactions.` + (capped ? ` Limit of ${MAX_PAGES * 100} reached.` : cursor ? "" : " That is everything Roblox returned.");
    more.disabled = loading || !cursor || capped || uid == null;
    more.textContent = loading ? "Loading…" : "Load more";
    csvBtn.disabled = !v.length;
  }

  async function fetchPage() {
    if (loading) return;
    const my = gen; loading = true; status = ""; render();
    try {
      uid ??= await requireViewerId();
      const r = await getTransactions(uid, type, cursor ?? "");
      if (my !== gen) return;
      raw = raw.concat(r.data ?? []); rows = normaliseAll(raw); pages++;
      if (cursor) cursors.add(cursor);
      if (r.nextPageCursor && cursors.has(r.nextPageCursor)) { status = "Roblox repeated a page. Showing loaded transactions only."; cursor = null; }
      else cursor = r.nextPageCursor || null;
    } catch (e) { if (my === gen) status = errText(e); }
    finally { if (my === gen) { loading = false; render(); } }
  }
  function reset() { gen++; cursors.clear(); raw = []; rows = []; cursor = null; pages = 0; loading = false; status = ""; fetchPage(); }

  // ── lazy sections ──
  let tf: TxTimeFrame = "Month", totalsLoaded = false, psLoaded = false;
  const tfSel = select("Totals period", [["Day", "Last day"], ["Week", "Last week"], ["Month", "Last month"], ["Year", "Last year"]], tf, () => { tf = tfSel.value as TxTimeFrame; loadTotals(); });
  let totalsId = 0;
  async function loadTotals() {
    const id = ++totalsId;
    totalsBody.className = "rx-msg"; totalsBody.textContent = "Loading…";
    try {
      uid ??= await requireViewerId();
      if (id !== totalsId) return;
      const t = await getTransactionTotals(uid, tf);
      if (id !== totalsId) return;
      const ents = Object.entries(t).filter(([, v]) => typeof v === "number" && v !== 0) as [string, number][];
      totalsBody.className = "";
      totalsBody.replaceChildren(ents.length ? h("table", null, ...ents.map(([k, v]) => h("tr", null, h("td", null, humanise(k)), h("td", { class: "rx-n" }, v < 0 ? "-" + R(-v) : R(v))))) : h("div", { class: "rx-msg" }, "Nothing in this period."));
    } catch (e) { if (id !== totalsId) return; totalsLoaded = false; totalsBody.className = "rx-msg"; totalsBody.textContent = errText(e); }
  }
  const totalsDet = h("details", { ontoggle: () => { if (totalsDet.open && !totalsLoaded) { totalsLoaded = true; loadTotals(); } } },
    h("summary", null, "Roblox totals"), h("div", { class: "rx-bar", style: { marginTop: "6px" } }, tfSel), totalsBody);
  const psDet = h("details", { ontoggle: async () => {
    if (!psDet.open || psLoaded) return; psLoaded = true; psBody.textContent = "Loading…";
    try {
      uid ??= await requireViewerId();
      const byId = new Map<number, PrivateServerSub>();
      async function read(tab: 0 | 1) {
        const seen = new Set<string>();
        let cursor = "";
        for (let i = 0; i < MAX_PAGES; i++) {
          const page = await getMyPrivateServers(tab, cursor);
          for (const sub of page.data) if (sub.active !== false && (sub.ownerId == null || sub.ownerId === uid)) byId.set(sub.privateServerId, sub);
          if (!page.nextPageCursor) return;
          if (seen.has(page.nextPageCursor)) break;
          seen.add(page.nextPageCursor);
          cursor = page.nextPageCursor;
        }
        throw new Error("Incomplete server list");
      }
      const res = await Promise.allSettled([read(0), read(1)]);
      const partial = res.some(r => r.status === "rejected");
      if (!byId.size && res[0].status === "rejected" && res[1].status === "rejected") throw res[0].reason;
      const subs = [...byId.values()].filter((s) => s.expirationDate || s.willRenew != null || (s.priceInRobux ?? 0) > 0);
      psBody.className = "";
      psBody.replaceChildren(subs.length ? h("table", null,
        h("tr", null, h("th", null, "Private server"), h("th", { class: "rx-n" }, "Price"), h("th", null, "Renews / expires")),
        ...subs.map((s) => h("tr", null, h("td", null, `${s.universeName ? s.universeName + " - " : ""}${s.name}`),
          h("td", { class: "rx-n" }, s.priceInRobux ? `${R(s.priceInRobux)}/mo` : "-"),
          h("td", null, renewal(s))))) : h("div", { class: "rx-msg" }, "No active private-server subscriptions found."));
      if (partial) {
        psLoaded = false;
        if (!subs.length) psBody.replaceChildren();
        psBody.append(h("div", { class: "rx-msg" }, "Incomplete server list. Reopen to retry."));
      }
    } catch (e) { psLoaded = false; psBody.className = "rx-msg"; psBody.textContent = errText(e); }
  } }, h("summary", null, "Private-server subscriptions"), psBody);

  const panel = h("div", { class: "rx-panel" },
    h("h3", null, "Spending", h("button", { class: "rx-x", title: "Close", onclick: () => { gen++; closeAnimated(panel, { remove: true, done: () => root.append(pill) }); } }, icon("close", 18))),
    h("div", { class: "rx-bar" }, typeSel, from, to, search, grainSel),
    tiles, chartBox, itemsBox,
    h("div", { class: "rx-bar", style: { marginTop: "10px" } }, more, csvBtn, info),
    listBox, totalsDet, psDet, pendingSection(async () => (uid ??= await requireViewerId())));
  root.append(panel);
  fetchPage();
}

loadSettings().then(async (s) => {
  // Revenue analytics: a section under Roblox's Summary table (content/revenue-ui.js, imported once that table exists; it checks its own option and requests nothing until Show)
  void waitFor("table.summary").then((t) => t && (import(/* @vite-ignore */ chrome.runtime.getURL("content/revenue-ui.js")) as Promise<typeof import("./revenueUi")>).then((m) => m.mountTx()));
  if (!s["transactions.panel"]) return;
  injectStyle("roxtra-spend", CSS);
  const root = h("div", { id: "rx-spend" });
  const pill: HTMLButtonElement = h("button", { class: "rx-pill", onclick: () => { pill.remove(); open(root, pill); } }, "Spending");
  root.append(pill);
  void inPage(root, { at: "#content h1", side: "right" }); // under the page title; floats clear of the chat only without one (shared/dock.ts)
});
