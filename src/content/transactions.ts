// Spending panel on /transactions. Read-only: only GETs, nothing is bought, sold or changed.
// Lazy: nothing is requested until the user opens the panel (100 rows). More rows only on "Load more"
// (hard cap MAX_PAGES), totals and private servers only when their section is opened.
// Self-contained floating panel: it does not depend on Roblox's own (unknown, changing) page DOM.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { groupFinanceView } from "../shared/creatorFinance";
import { myGroups } from "../shared/creatorApi";
import { currencyOk } from "../shared/robuxconv";
import { h, injectStyle, closeAnimated } from "../shared/dom";
import { icon } from "../shared/icons";
import { deferToRoGold } from "../shared/coexist";
import { pendingSection } from "./unpendingUi";
import {
  ApiError, getAuthedUserId, getMyPrivateServers, getTransactions, getTransactionTotals,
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
#rx-spend{position:fixed;right:16px;bottom:16px;z-index:9999;font:13px var(--rx-font);color:var(--rx-text)}
#rx-spend .rx-pill{cursor:pointer;font-weight:700;padding:9px 16px;border-radius:99px;border:0;background:var(--rx-primary);color:var(--rx-on-primary);box-shadow:var(--rx-shadow-2)}
#rx-spend .rx-panel{width:min(760px,calc(100vw - 32px));max-height:86vh;overflow:auto;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:var(--rx-shadow-2);padding:12px;border:1px solid var(--rx-line);transform-origin:100% 100%;animation:rx-pop-in var(--rx-dur-2) var(--rx-ease) both}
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
function select(opts: [string, string][], value: string, onchange: () => void): HTMLSelectElement {
  const s = h("select", { onchange }, ...opts.map(([v, l]) => h("option", { value: v }, l)));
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
  const W = 720, H = 150, padL = 4, padB = 18, padT = 14;
  const max = Math.max(1, ...data.map((d) => Math.max(d.spent, d.earned)));
  const slot = (W - padL) / data.length, bw = Math.max(2, Math.min(24, slot * 0.38));
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max);
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Spending per ${grain}` });
  root.append(svg("line", { x1: padL, x2: W, y1: H - padB, y2: H - padB, stroke: "currentColor", "stroke-opacity": ".3" }));
  data.forEach((d, i) => {
    const cx = padL + slot * i + slot / 2;
    const tip = `${d.key}: spent ${R(d.spent)}, earned ${R(d.earned)} (${d.count})`;
    for (const [v, x, fill] of [[d.spent, cx - bw, "var(--rx-neg)"], [d.earned, cx, "var(--rx-pos)"]] as const) {
      if (v <= 0) continue;
      root.append(svg("rect", { x, y: y(v), width: bw, height: H - padB - y(v), fill, rx: 1.5 }, svg("title", {}, tip)));
    }
  });
  const lab = (x: number, anchor: string, text: string) => svg("text", { x, y: H - 4, "font-size": 10, fill: "currentColor", "fill-opacity": ".7", "text-anchor": anchor }, text);
  root.append(lab(padL, "start", data[0].key), lab(W, "end", data[data.length - 1].key), svg("text", { x: W, y: 10, "font-size": 10, fill: "currentColor", "fill-opacity": ".7", "text-anchor": "end" }, `max ${R(max)}`));
  return h("div", null, root as unknown as Node);
}

function download(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  const a = h("a", { href: url, download: name, style: { display: "none" } });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function open(root: HTMLElement, pill: HTMLElement, s: Settings) {
  let uid: number | null = null, raw: RawTx[] = [], rows: Tx[] = [], cursor: string | null = null, pages = 0;
  let type = "Purchase", grain: "day" | "month" = "day", gen = 0, loading = false, status = "", timer = 0;

  const search = h("input", { class: "rx-search", type: "search", placeholder: "Search name, creator, place…", oninput: () => { clearTimeout(timer); timer = window.setTimeout(render, 120); } });
  const from = h("input", { type: "date", "aria-label": "From date", onchange: () => render() });
  const to = h("input", { type: "date", "aria-label": "To date", onchange: () => render() });
  const typeSel = select(TX_TYPES.map((t) => [t, t]), type, () => { type = typeSel.value; reset(); });
  const grainSel = select([["day", "Per day"], ["month", "Per month"]], grain, () => { grain = grainSel.value as "day" | "month"; render(); });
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
      uid ??= await getAuthedUserId();
      const r = await getTransactions(uid, type, cursor ?? "");
      if (my !== gen) return;
      raw = raw.concat(r.data ?? []); rows = normaliseAll(raw); cursor = r.nextPageCursor || null; pages++;
    } catch (e) { if (my === gen) status = errText(e); }
    finally { if (my === gen) { loading = false; render(); } }
  }
  function reset() { gen++; raw = []; rows = []; cursor = null; pages = 0; loading = false; status = ""; render(); fetchPage(); }

  // ── lazy sections ──
  let tf: TxTimeFrame = "Month", totalsLoaded = false, psLoaded = false;
  const tfSel = select([["Day", "Last day"], ["Week", "Last week"], ["Month", "Last month"], ["Year", "Last year"]], tf, () => { tf = tfSel.value as TxTimeFrame; loadTotals(); });
  async function loadTotals() {
    totalsBody.className = "rx-msg"; totalsBody.textContent = "Loading…";
    try {
      uid ??= await getAuthedUserId();
      const t = await getTransactionTotals(uid, tf);
      const ents = Object.entries(t).filter(([, v]) => typeof v === "number" && v !== 0) as [string, number][];
      totalsBody.className = "";
      totalsBody.replaceChildren(ents.length ? h("table", null, ...ents.map(([k, v]) => h("tr", null, h("td", null, humanise(k)), h("td", { class: "rx-n" }, v < 0 ? "-" + R(-v) : R(v))))) : h("div", { class: "rx-msg" }, "Nothing in this period."));
    } catch (e) { totalsBody.className = "rx-msg"; totalsBody.textContent = errText(e); }
  }
  const totalsDet = h("details", { ontoggle: () => { if (totalsDet.open && !totalsLoaded) { totalsLoaded = true; loadTotals(); } } },
    h("summary", null, "Roblox totals"), h("div", { class: "rx-bar", style: { marginTop: "6px" } }, tfSel), totalsBody);
  const psDet = h("details", { ontoggle: async () => {
    if (!psDet.open || psLoaded) return; psLoaded = true; psBody.textContent = "Loading…";
    try {
      uid ??= await getAuthedUserId();
      const res = await Promise.allSettled([getMyPrivateServers(0), getMyPrivateServers(1)]);
      if (res.every((r) => r.status === "rejected")) throw (res[0] as PromiseRejectedResult).reason;
      const byId = new Map<number, PrivateServerSub>();
      for (const r of res) if (r.status === "fulfilled") for (const s of r.value.data ?? []) byId.set(s.privateServerId, s);
      const subs = [...byId.values()].filter((s) => (s.ownerId == null || s.ownerId === uid) && (s.expirationDate || s.willRenew != null || (s.priceInRobux ?? 0) > 0));
      psBody.className = "";
      psBody.replaceChildren(subs.length ? h("table", null,
        h("tr", null, h("th", null, "Private server"), h("th", { class: "rx-n" }, "Price"), h("th", null, "Renews / expires")),
        ...subs.map((s) => h("tr", null, h("td", null, `${s.universeName ? s.universeName + " - " : ""}${s.name}`),
          h("td", { class: "rx-n" }, s.priceInRobux ? `${R(s.priceInRobux)}/mo` : "-"),
          h("td", null, s.expirationDate ? `${s.willRenew === false ? "Expires" : "Renews"} ${dayKey(Date.parse(s.expirationDate))}` : s.willRenew ? "Renews" : "-")))) : h("div", { class: "rx-msg" }, "No active private-server subscriptions found."));
    } catch (e) { psLoaded = false; psBody.className = "rx-msg"; psBody.textContent = errText(e); }
  } }, h("summary", null, "Private-server subscriptions"), psBody);

  const panel = h("div", { class: "rx-panel" },
    h("h3", null, "Spending", h("button", { class: "rx-x", title: "Close", onclick: () => { gen++; closeAnimated(panel, { remove: true, done: () => root.append(pill) }); } }, icon("close", 18))),
    h("div", { class: "rx-bar" }, typeSel, from, to, search, grainSel),
    tiles, chartBox, itemsBox,
    h("div", { class: "rx-bar", style: { marginTop: "10px" } }, more, csvBtn, info),
    listBox, totalsDet, psDet, s["transactions.groupTab"] ? groupSection(s, async () => (uid ??= await getAuthedUserId())) : null, pendingSection(async () => (uid ??= await getAuthedUserId())));
  root.append(panel);
  render();
  fetchPage();
}

// ── Community revenue (creator dashboard money view, transactions.groupTab): communities you own, loaded when opened ──
function groupSection(s: Settings, getUid: () => Promise<number>): HTMLElement {
  const money = { code: currencyOk(s["money.currency"]) ? (s["money.currency"] as string) : "USD" };
  const body = h("div", { class: "rx-msg" }, "Open to load.");
  let loaded = false;
  const det: HTMLDetailsElement = h("details", { class: "rx-grp", ontoggle: async () => {
    if (!det.open || loaded) return; loaded = true; body.className = "rx-msg"; body.textContent = "Loading…";
    try {
      const owned = (await myGroups(await getUid())).filter((g) => g.owned);
      if (!owned.length) { body.textContent = "You do not own a community."; return; }
      const view = h("div");
      const show = (gid: number) => view.replaceChildren(groupFinanceView(gid, money, () => view.replaceChildren(h("div", { class: "rx-msg" }, "Roblox does not show this community's money to your account."))));
      const pick = select(owned.map((g) => [String(g.id), g.name]), String(owned[0].id), () => show(Number(pick.value)));
      pick.setAttribute("aria-label", "Community");
      body.className = ""; body.replaceChildren(h("div", { class: "rx-bar", style: { marginTop: "6px" } }, pick), view);
      show(owned[0].id);
    } catch (e) { loaded = false; body.className = "rx-msg"; body.textContent = errText(e); }
  } }, h("summary", null, "Community revenue"), body);
  return det;
}

loadSettings().then(async (s) => {
  if (!s["transactions.panel"]) return;
  if (await deferToRoGold(s)) return;
  injectStyle("roxtra-spend", CSS);
  const root = h("div", { id: "rx-spend" });
  const pill: HTMLButtonElement = h("button", { class: "rx-pill", onclick: () => { pill.remove(); open(root, pill, s); } }, "Spending");
  root.append(pill);
  document.body.append(root);
});
