// ROXTRA's layer on Roblox's own /trades page (setting trades.native). NOT a content script: an ES module that content/trades.ts
// import()s when the setting is on. Roblox's page (2026 layout, from the owner's screenshots: a left list with the tabs
// Received / Sent / Completed / Closed, a right pane "Trade with <name>" with "Items you gave" / "Items you received", item cards and
// "Total Value") is a logged-in React app this agent could not open, so nothing here depends on its class names:
//  - sides: the element whose own text is "Items you gave/give/received/receive" (shared/tradeNative.ts sideOfHeading) and the
//    biggest ancestor that does not also hold the other side's heading;
//  - items: catalog links (`/catalog/<id>`) inside a side, one card per link (closest li / *card* element);
//  - Robux offered: a number next to a Robux icon inside the side, outside the item cards and outside the "Total Value" line;
//  - list rows: the tab buttons are found by their text; rows are clickable elements with a picture in that column, matched to the
//    trades API list of the selected tab by partner name (shared/tradeNative.ts matchRows).
// Per item: Value, RAP, demand, trend, Projected/Rare/Hyped and a Rolimons link. Per side: Value and RAP totals. The received side
// ends with the result in Robux and % (green gain, red loss). List rows get a compact W/L chip.
// Requests: the Rolimons table through the background worker (one download per 10 minutes at most, shared with Trade insights); for
// row chips the trades list of the selected tab (cached 60 s) and each matched trade ON SCREEN once: one request at a time, paced,
// waiting out a 429 (3 s doubling to 60 s), the answer kept for the tab's session (sessionStorage, per viewer).
// One MutationObserver on the trades app's own container (found from the tab bar), debounced; never on the whole page.
// Trade card (under both sides, Rolimons-style): Value and RAP per side, a give/get bar, the result in Robux and %, Projected
// warnings and, by detail level (trades.level), an item list or a full item table with Rolimons links (links only).
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. Roxtra-ref/rogold-deob/src/main-1.js:113694-113800 (Trading Interface: experience levels beginner/advanced/expert, value source, display options showSerials/showRobuxAfterTax)
import { readUsdMode, usdText, usdTitle, type UsdMode } from "../shared/limitedUsd";
import { h, injectStyle } from "../shared/dom";
import { checkTrade, type CheckItem } from "../shared/tradeCheck";
import { assessTrade, calculateItemRisk, type ItemRisk } from "../shared/tradeRisk";
import { ApiError, getCatalogDetails, getResaleHistory, getTrades, getUsersByIds, rbx, type TradeRow } from "../shared/api";
import { viewerId } from "../shared/session";
import { getRolimons } from "../shared/rolimonsClient";
import { creditParts, rolimonsItemLink, type Basis, type RolimonsItem } from "../shared/rolimons";
import { sidesOf, type TradeDetail } from "../shared/trade";
import { abbr, barSplit, exact } from "../shared/values";
import {
  history, sparkPath, type HistoryPoint,
  assetIdOf, chipLabel, itemInfo, itemTitle, matchRows, namelessUsers, normName, outcome, partnerNames, shortAmount, sideOfHeading, sideSum,
  signed, tabOfStatus, tabType, wholeNumber, type ItemInfo, type Outcome,
} from "../shared/tradeNative";

const CSS = `
.rx-tn-item{display:flex;flex-wrap:nowrap;align-items:center;gap:4px;min-width:0;max-width:100%;overflow:hidden;margin-top:2px;font:12px/16px var(--rx-font);color:var(--rx-text);text-decoration:none;white-space:nowrap;box-sizing:border-box}
.rx-tn-item:hover .rx-tn-v{text-decoration:underline;text-underline-offset:2px}
.rx-tn-item .rx-tn-v{flex:none}
.rx-tn-item b{font-weight:700;color:var(--rx-text-strong);font-variant-numeric:tabular-nums}
.rx-tn-item .rx-tn-m{color:var(--rx-text-muted)}
.rx-tn-flag{flex:none;font-size:10px;font-weight:700;line-height:14px;padding:0 5px;border-radius:var(--rx-pill);border:1px solid var(--rx-line-strong);color:var(--rx-text)}
.rx-tn-flag[data-flag=Projected]{border-color:transparent;background:var(--rx-neg-soft);color:var(--rx-neg)}
.rx-tn-flag[data-flag=Rare]{border-color:transparent;background:var(--rx-warn-soft);color:var(--rx-warn)}
.rx-tn-tot{display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:8px;font:13px/1.4 var(--rx-font);color:var(--rx-text)}
.rx-tn-tot b{color:var(--rx-text-strong);font-variant-numeric:tabular-nums}
.rx-tn-res{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin-top:10px;padding:8px 12px;border-radius:var(--rx-r2);background:var(--rx-surface-2);border:1px solid var(--rx-line);font:13px/1.4 var(--rx-font)}
.rx-tn-res .rx-tn-big{font-size:16px;font-weight:700;font-variant-numeric:tabular-nums}
.rx-tn-res[data-verdict=win] .rx-tn-big,.rx-tn-chip[data-verdict=win]{color:var(--rx-pos)}
.rx-tn-res[data-verdict=loss] .rx-tn-big,.rx-tn-chip[data-verdict=loss]{color:var(--rx-neg)}
.rx-tn-res .rx-tn-m{color:var(--rx-text-muted);font-size:12px}
.rx-tn-chip{flex:none;align-self:center;margin-left:auto;display:inline-block;font:700 11px/18px var(--rx-font);padding:0 7px;border-radius:var(--rx-pill);background:var(--rx-surface-3);color:var(--rx-text);white-space:nowrap;font-variant-numeric:tabular-nums}
.rx-tn-chip[data-verdict=win]{background:var(--rx-pos-soft)}.rx-tn-chip[data-verdict=loss]{background:var(--rx-neg-soft)}
.rx-tn-chip.rx-tn-inl{margin-left:6px;vertical-align:middle}
.rx-tn-card{clear:both;width:auto;margin:12px 0;padding:12px 14px;border-radius:var(--rx-r3);background:var(--rx-surface-1);border:1px solid var(--rx-line);font:13px/1.4 var(--rx-font);color:var(--rx-text);box-sizing:border-box;max-width:100%}
.rx-tn-card *{box-sizing:border-box}
.rx-tn-hd{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;margin-bottom:10px}
.rx-tn-hd .rx-tn-ttl{font-weight:700;font-size:15px;color:var(--rx-text-strong)}
.rx-tn-hd .rx-tn-big{margin-left:auto;font-size:18px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.rx-tn-card[data-verdict=win] .rx-tn-big{color:var(--rx-pos)}.rx-tn-card[data-verdict=loss] .rx-tn-big{color:var(--rx-neg)}
.rx-tn-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px}
.rx-tn-col{padding:8px 10px;border-radius:var(--rx-r2);background:var(--rx-surface-3);min-width:0}
.rx-tn-card .rx-tn-usd{font-size:12px;font-weight:400;color:var(--rx-text-muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.rx-tn-col .rx-tn-k{font-size:12px;color:var(--rx-text-muted)}
.rx-tn-nums{display:flex;flex-wrap:wrap;gap:2px 14px}
.rx-tn-nums b{font-size:16px;color:var(--rx-text-strong);font-variant-numeric:tabular-nums;white-space:nowrap}
.rx-tn-bar{display:flex;height:10px;margin:10px 0 4px;border-radius:var(--rx-pill);overflow:hidden;background:var(--rx-surface-3)}
.rx-tn-bar>span{display:block;height:100%;min-width:2px}
.rx-tn-bar .rx-tn-give{background:color-mix(in srgb,var(--rx-text-muted) 45%,transparent)}
.rx-tn-bar .rx-tn-get{background:color-mix(in srgb,var(--rx-text-muted) 70%,transparent)}
.rx-tn-card[data-verdict=win] .rx-tn-bar .rx-tn-get{background:var(--rx-pos)}.rx-tn-card[data-verdict=loss] .rx-tn-bar .rx-tn-get{background:var(--rx-neg)}
.rx-tn-barl{display:flex;justify-content:space-between;gap:8px;font-size:12px;color:var(--rx-text-muted);font-variant-numeric:tabular-nums}
.rx-tn-warn{margin-top:8px;padding:6px 10px;border-radius:var(--rx-r2);background:var(--rx-warn-soft);color:var(--rx-warn);font-weight:600;font-size:12px}
.rx-tn-flag[data-trend=Raising]{border-color:transparent;background:var(--rx-pos-soft);color:var(--rx-pos)}
.rx-tn-flag[data-trend=Lowering]{border-color:transparent;background:var(--rx-neg-soft);color:var(--rx-neg)}
.rx-tn-flag[data-trend=Unstable],.rx-tn-flag[data-trend=Fluctuating]{border-color:transparent;background:var(--rx-warn-soft);color:var(--rx-warn)}
.rx-tn-ck{margin-top:8px;padding:8px 10px;border-radius:var(--rx-r2);background:var(--rx-surface-3);font-size:13px}
.rx-tn-ck b{color:var(--rx-text-strong)}
.rx-tn-ck b[data-tone=good],.rx-tn-ck li[data-tone=good]::marker{color:var(--rx-pos)}
.rx-tn-ck b[data-tone=bad],.rx-tn-ck li[data-tone=bad]::marker{color:var(--rx-neg)}
.rx-tn-ck ul{margin:4px 0 0;padding-left:18px;list-style:disc}
.rx-tn-ck li{display:list-item;margin:0;padding:0;font-size:12px;line-height:1.5}
.rx-tn-list{margin-top:10px;display:grid;gap:4px}
.rx-tn-li{display:flex;align-items:center;gap:6px;min-width:0;font-size:12px}
.rx-tn-li .rx-tn-side{flex:none;width:34px;color:var(--rx-text-muted)}
.rx-tn-li .rx-tn-nm{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rx-text-strong)}
.rx-tn-li b{font-variant-numeric:tabular-nums;color:var(--rx-text-strong)}
.rx-tn-card a{color:inherit;text-decoration:underline;text-underline-offset:2px}
.rx-tn-tbl{width:100%;margin-top:10px;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums}
.rx-tn-tbl th{text-align:left;font-weight:600;color:var(--rx-text-muted);padding:4px 6px;border-bottom:1px solid var(--rx-line);white-space:nowrap}
.rx-tn-tbl td{padding:4px 6px;border-bottom:1px solid var(--rx-line);white-space:nowrap}
.rx-tn-tbl td.rx-tn-nm{max-width:220px;overflow:hidden;text-overflow:ellipsis;color:var(--rx-text-strong)}
.rx-tn-tblw{overflow-x:auto;max-width:100%}
.rx-tn-foot{margin-top:8px;font-size:12px;color:var(--rx-text-muted)}
`;
const R = (n: number) => `R$ ${Math.round(n).toLocaleString()}`;
const MARK = "data-rx-tn";

type Level = "beginner" | "advanced" | "expert";
let basis: Basis = "value", band = 5, myId: number | null = null, level: Level = "advanced", serials = true, afterTax = true, rolAt = 0, rolStale = false;
const rol = new Map<number, RolimonsItem>();
let rolOk = false;

/** Ask the worker for any asset ids not looked up yet (one message; the worker decides whether a download is due). */
const asked = new Set<number>();
async function ensureRol(ids: number[]): Promise<boolean> {
  const need = ids.filter((id) => !asked.has(id));
  if (!need.length) return false;
  need.forEach((id) => asked.add(id));
  const r = await getRolimons(need);
  if (!r) return false;
  r.items.forEach((v, k) => rol.set(k, v));
  rolAt = r.fetchedAt; rolStale = r.stale;
  rolOk = true;
  return true;
}

// ── the detail pane ──────────────────────────────────────────────────────────
const ownText = (el: Element) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
/** Headings: leaf-ish elements whose own text names a side. Scans text elements only (no `*` walk). */
function sideHeadings(root: Element): { el: Element; side: "give" | "get" }[] {
  const out: { el: Element; side: "give" | "get" }[] = [];
  for (const el of root.querySelectorAll("h1,h2,h3,h4,h5,h6,span,div,p,strong")) {
    if (el.closest(`[${MARK}]`) || el.children.length > 2) continue;
    const t = ownText(el) || (el.children.length ? "" : el.textContent ?? "");
    const side = t && t.length < 41 ? sideOfHeading(t) : null;
    if (side) out.push({ el, side });
  }
  return out;
}
/** The biggest ancestor of `head` that does not contain `other`. */
function sideBox(head: Element, other: Element | null): HTMLElement | null {
  let el: Element | null = head;
  while (el?.parentElement && !(other && el.parentElement.contains(other)) && el.parentElement !== document.body) el = el.parentElement;
  return el as HTMLElement | null;
}
function cardsOf(box: Element): { card: HTMLElement; id: number }[] {
  const seen = new Set<HTMLElement>(), out: { card: HTMLElement; id: number }[] = [];
  for (const a of box.querySelectorAll<HTMLAnchorElement>('a[href*="/catalog/"]')) {
    const id = assetIdOf(a.getAttribute("href"));
    if (!id || a.closest(`[${MARK}]`)) continue;
    const card = a.closest<HTMLElement>('li,[class*="card" i]') ?? a;
    if (!box.contains(card) || card === box || seen.has(card)) continue;
    seen.add(card); out.push({ card, id });
  }
  return out;
}
const totalLine = (box: Element) => [...box.querySelectorAll("span,div,p")].find((e) => !e.closest(`[${MARK}]`) && /^total value\b/i.test(ownText(e) || ""));
/** Robux offered on this side: a number beside a Robux icon that is not inside an item card or the Total Value line. */
function robuxOf(box: Element, cards: HTMLElement[], total: Element | undefined): number {
  const totalRow = total?.parentElement ?? null;
  for (const ic of box.querySelectorAll('[class*="icon-robux"]')) {
    if (cards.some((c) => c.contains(ic)) || ic.closest(`[${MARK}]`) || (totalRow && totalRow.contains(ic))) continue;
    const n = wholeNumber(ic.parentElement?.textContent ?? "");
    if (n !== null) return n;
  }
  return 0;
}

/** ONE line under Roblox's fixed-height item card (live 2026-12-18: a second line was clipped): Value, then the first flag or the demand
 *  as a small chip. Everything else (RAP, demand, trend, all flags) is in the tooltip; the whole line opens the item on Rolimons. */
function itemLine(info: ItemInfo, id: number, inLink: boolean): HTMLElement {
  const v = info.value ? h("span", { class: "rx-tn-v" }, h("span", { class: "rx-tn-m" }, "Val "), h("b", null, shortAmount(info.value)))
    : h("span", { class: "rx-tn-v rx-tn-m" }, info.rap ? "No value" : "No price");
  const flag = info.flags[0];
  const chips = [flag ? h("span", { class: "rx-tn-flag", "data-flag": flag }, flag) : null, info.demand ? h("span", { class: "rx-tn-flag", "data-demand": info.demand }, info.demand) : null,
    info.trend ? h("span", { class: "rx-tn-flag", "data-trend": info.trend, "aria-label": `Trend: ${info.trend}` }, TREND_ARROW[info.trend]) : null];
  const url = rolimonsItemLink(id), short = rol.get(id)?.acronym, title = (short ? `Short name: ${short}\n` : "") + itemTitle(info);
  // inside Roblox's own catalog link (a card that is one <a>) a nested link is invalid: a span that opens Rolimons instead
  const open = (e: Event) => { e.stopPropagation(); if (inLink) { e.preventDefault(); window.open(url, "_blank", "noopener,noreferrer"); } };
  return inLink
    ? h("span", { class: "rx-tn-item", [MARK]: "item", role: "link", tabindex: "0", title, "aria-label": title.replace(/\n/g, ". "), onclick: open,
      onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter") open(e); } }, v, ...chips)
    : h("a", { class: "rx-tn-item", [MARK]: "item", href: url, target: "_blank", rel: "noopener noreferrer", title, "aria-label": title.replace(/\n/g, ". "), onclick: open }, v, ...chips);
}
/** The line never wraps: drop chips that do not fit the card's width; if the card still clips its content, let it grow (never overlap). */
function fitCard(card: HTMLElement, line: HTMLElement) {
  for (const c of [...line.querySelectorAll<HTMLElement>("[data-demand],[data-flag],[data-trend]")].reverse()) if (line.scrollWidth > line.clientWidth + 1) c.remove();
  for (const el of [card, card.parentElement]) {
    if (!el || el === document.body || !el.contains(line)) continue;
    if (el.scrollHeight > el.clientHeight + 1 && el.clientHeight > 0) el.style.minHeight = `${el.scrollHeight}px`;
  }
}

let openGet: number[] = []; // items an open trade on screen would give you
function paintDetail(root: Element, open = false): number[] {
  openGet = [];
  const heads = sideHeadings(root);
  const give = heads.find((x) => x.side === "give"), get = heads.find((x) => x.side === "get");
  if (!give || !get) return [];
  const boxes = { give: sideBox(give.el, get.el), get: sideBox(get.el, give.el) };
  if (!boxes.give || !boxes.get) return [];
  const ids: number[] = [];
  const sums = {} as Record<"give" | "get", ReturnType<typeof sideSum>>;
  const sideIds = { give: [] as number[], get: [] as number[] };
  for (const side of ["give", "get"] as const) {
    const box = boxes[side]!;
    const cards = cardsOf(box);
    const infos = cards.map(({ card, id }) => {
      ids.push(id);
      const info = itemInfo(rol.get(id));
      const key = `${id}:${info.value}:${info.rap}`;
      const old = card.querySelector<HTMLElement>(`:scope > [${MARK}=item]`);
      if (level === "beginner") old?.remove();
      else if (rolOk && old?.dataset.k !== key) { const n = itemLine(info, id, !!card.closest("a")); n.dataset.k = key; old ? old.replaceWith(n) : card.append(n); fitCard(card, n); }
      return info;
    });
    const total = totalLine(box);
    sums[side] = sideSum(infos, robuxOf(box, cards.map((c) => c.card), total), side === "get" && afterTax);
    sideIds[side] = cards.map((c) => c.id);
    if (!rolOk) continue;
    const s = sums[side];
    const tot = h("div", { class: "rx-tn-tot", [MARK]: "tot" },
      h("span", null, "Value ", h("b", null, R(s.value + s.robuxNet))), h("span", null, "RAP ", h("b", null, R(s.rap + s.robuxNet))),
      s.robux ? h("span", { class: "rx-tn-m" }, side === "get" && afterTax ? `incl. ${R(s.robuxNet)} after Roblox's 30% fee` : `incl. ${R(s.robux)} Robux`) : null);
    swap(box, "tot", tot, () => {
      const row = total && total !== box ? (total.parentElement && total.parentElement !== box ? total.parentElement : total) : null;
      if (row) row.after(tot); else box.append(tot);
    });
  }
  if (rolOk) {
    const o = outcome(sums.give, sums.get, basis, band);
    const res = tradeCard(o, sums, sideIds, open);
    openGet = open ? sideIds.get : [];
    // the card goes under BOTH sides, full width: at the end of their common container when that stacks its children (live
    // 2026-12-19: the Completed tab's floated .col-xs-12 detail panel; a sibling after it sat beside the float at width 0), after
    // it when it lays the sides out in a row; inside the received side if there is neither
    const pair = lca([boxes.give, boxes.get]);
    const ok = (el: Element | null | undefined): el is Element => !!el && el !== document.body && el !== document.documentElement;
    const inPair = ok(pair) && !rowLayout(pair);
    const host = !inPair && ok(pair) && ok(pair.parentElement) && !rowLayout(pair.parentElement) ? pair.parentElement : null;
    swap(inPair ? pair! : host ?? boxes.get, "res", res, () => (inPair ? pair!.append(res) : host ? pair!.after(res) : boxes.get!.append(res)));
  }
  return ids;
}

/** Put our node in, replacing the previous one only when its text changed (no needless DOM churn on every Roblox update). */
function swap(box: Element, kind: string, node: HTMLElement, insert: () => void) {
  const old = box.querySelector<HTMLElement>(`[${MARK}=${kind}]`);
  if (old && old.textContent === node.textContent && old.dataset.verdict === node.dataset.verdict) return;
  old?.remove(); insert();
}

let usd: UsdMode = "off"; // limiteds.usd, read in start()
const TREND_ARROW: Record<string, string> = { Lowering: "↘", Unstable: "↕", Stable: "→", Raising: "↗", Fluctuating: "∿" };
let check = true, riskOn = true;

// Sales-history risk of the items an OPEN trade would give you (trades.risk), the same score as the Trade insights panel.
const itemRisk = new Map<number, ItemRisk | null>();
const riskAsked = new Set<number>();
/** Reads the sales history of items not read yet. true = something new to draw. */
async function ensureRisk(ids: number[]): Promise<boolean> {
  const need = [...new Set(ids)].filter((id) => !riskAsked.has(id));
  if (!need.length) return false;
  need.forEach((id) => riskAsked.add(id));
  const cat = await getCatalogDetails(need).catch(() => null);
  await Promise.all(need.map(async (id) => {
    try {
      const rd = await getResaleHistory(id);
      itemRisk.set(id, calculateItemRisk(rd.priceDataPoints, { rap: rd.recentAveragePrice, bestPrice: cat?.get(id)?.lowestResalePrice ?? null }, rd.volumeDataPoints));
    } catch { itemRisk.set(id, null); }
  }));
  return true;
}
/** The demand + trend result and the risk line, or null when neither has anything to say. */
function checkBox(o: Outcome, ids: { give: number[]; get: number[] }, open: boolean): HTMLElement | null {
  const kids: Node[] = [];
  const list = (notes: { text: string; tone: string }[]) => h("ul", null, ...notes.map((n) => h("li", { "data-tone": n.tone }, n.text)));
  if (check) {
    const items = (side: "give" | "get"): CheckItem[] => ids[side].map((id) => {
      const it = rol.get(id);
      return { name: it?.name ?? `Item ${id}`, worth: itemInfo(it).worth, demand: it?.demand ?? null, trend: it?.trend ?? null, projected: !!it?.projected };
    });
    const c = checkTrade(o, items("give"), items("get"));
    if (c) kids.push(h("div", { "data-check": c.label }, "With demand and trend: ", h("b", { "data-tone": c.tone }, c.label), c.notes.length ? list(c.notes) : null));
  }
  if (riskOn && open && ids.get.length && ids.get.every((id) => itemRisk.has(id))) {
    const asset = (id: number) => ({ id: 0, assetId: id, name: rol.get(id)?.name ?? `Item ${id}`, recentAveragePrice: rol.get(id)?.rap ?? 0, serialNumber: null });
    const d = detailFor(ids), serial = (id: number) => d?.g.find((x) => x[0] === id)?.[2] ?? null;
    const fake = { id: 0, offers: [{ user: { id: 1 }, userAssets: ids.give.map((id) => ({ ...asset(id), serialNumber: serial(id) })) }, { user: { id: 2 }, userAssets: ids.get.map(asset) }] } as unknown as Parameters<typeof assessTrade>[0];
    const r = assessTrade(fake, 1, itemRisk, { projected: (id) => rol.get(id)?.projected === true });
    // nothing could be scored = we do not know, which is not the same as "No Risk"
    if (r) kids.push(h("div", { "data-risk": r.scored ? r.level : "Unknown", style: { marginTop: kids.length ? "8px" : "0" } }, "Price risk of the items you get: ",
      h("b", { "data-tone": !r.scored ? "even" : r.rank >= 3 ? "bad" : r.rank <= 1 && o.verdict !== "loss" ? "good" : "even" }, r.scored ? r.level : "Unknown"), list([...(o.verdict === "loss" && r.rank <= 1 ? ["This is only about their prices. The trade itself is still a loss."] : []), ...r.reasons].map((text) => ({ text, tone: "info" })))));
  }
  return kids.length ? h("div", { class: "rx-tn-ck" }, ...kids) : null;
}
/** R$ amount: exact below 100K, else K/M with the exact amount in the tooltip. */
const money = (n: number) => (Math.abs(n) < 100_000 ? h("b", null, R(n)) : h("b", { title: R(n) }, `R$ ${abbr(n)}`));
const isLevel = (v: unknown): v is Level => v === "beginner" || v === "advanced" || v === "expert";

/** The detail fetched for the list chips that has exactly these items on each side (serials, names), if any. */
function detailFor(ids: { give: number[]; get: number[] }): Slim | null {
  const key = (a: number[]) => a.slice().sort((x, y) => x - y).join(",");
  const g = key(ids.give), r = key(ids.get);
  if (!g && !r) return null;
  for (const d of details.values()) if (key(d.g.map((x) => x[0])) === g && key(d.t.map((x) => x[0])) === r) return d;
  return null;
}

/** Rolimons-style summary of the selected trade: both sides' Value and RAP, the bar, the result, warnings, items by level. */
function tradeCard(o: Outcome, sums: Record<"give" | "get", ReturnType<typeof sideSum>>, ids: { give: number[]; get: number[] }, open: boolean): HTMLElement {
  const usdSpan = (n: number) => { const t = usdText(n, usd); return t ? h("span", { class: "rx-tn-usd", title: usdTitle(usd) }, t) : null; };
  const word = o.verdict === "win" ? "Win" : o.verdict === "loss" ? "Loss" : o.verdict === "fair" ? "Fair" : "Incomplete prices";
  const col = (side: "give" | "get") => {
    const s = sums[side];
    return h("div", { class: "rx-tn-col" }, h("div", { class: "rx-tn-k" }, side === "give" ? "You give" : "You get"),
      h("div", { class: "rx-tn-nums" }, h("span", null, "Value ", money(s.value + s.robuxNet)), h("span", null, "RAP ", money(s.rap + s.robuxNet)), usdSpan(s.value + s.robuxNet)),
      s.robux ? h("div", { class: "rx-tn-k" }, side === "get" && afterTax ? `incl. ${R(s.robuxNet)} Robux after the 30% fee` : `incl. ${R(s.robux)} Robux`) : null);
  };
  const kids: (HTMLElement | null)[] = [
    h("div", { class: "rx-tn-hd" }, h("span", { class: "rx-tn-ttl" }, "Trade value"), h("span", null, `${word}:`),
      h("span", { class: "rx-tn-big", title: `You give ${R(o.gave)}, you get ${R(o.got)}` }, signed(o.diff, o.pct))),
    h("div", { class: "rx-tn-cols" }, col("give"), col("get")),
  ];
  const all = [...ids.give.map((id) => ["give", id] as const), ...ids.get.map((id) => ["get", id] as const)];
  if (level !== "beginner") {
    const b = barSplit(o.gave, o.got);
    kids.push(h("div", { class: "rx-tn-bar", role: "img", "aria-label": `You give ${b.give}%, you get ${b.get}%` },
      h("span", { class: "rx-tn-give", style: { width: `${b.give}%` } }), h("span", { class: "rx-tn-get", style: { width: `${b.get}%` } })),
      h("div", { class: "rx-tn-barl" }, h("span", null, `You give ${b.give}%`), h("span", null, `You get ${b.get}%`)));
    const proj = all.filter(([, id]) => rol.get(id)?.projected);
    if (proj.length) kids.push(h("div", { class: "rx-tn-warn", "data-rx-warn": "projected" },
      `Projected: ${[...new Set(proj.map(([, id]) => rol.get(id)!.name))].join(", ")}. Its RAP is being pushed up, so RAP totals overstate it.`));
  }
  if (level !== "beginner") kids.push(checkBox(o, ids, open));
  const d = detailFor(ids);
  const name = (side: "give" | "get", id: number) => rol.get(id)?.name ?? (side === "give" ? d?.g : d?.t)?.find((x) => x[0] === id)?.[3] ?? `Item ${id}`;
  const serialOf = (side: "give" | "get", id: number, nth: number) => (serials && d ? (side === "give" ? d.g : d.t).filter((x) => x[0] === id)[nth]?.[2] ?? null : null);
  const seen = new Map<string, number>();
  const nth = (side: string, id: number) => { const k = `${side}:${id}`, n = seen.get(k) ?? 0; seen.set(k, n + 1); return n; };
  if (level === "advanced" && all.length) {
    kids.push(h("div", { class: "rx-tn-list" }, ...all.map(([side, id]) => {
      const info = itemInfo(rol.get(id)), sn = serialOf(side, id, nth(side, id));
      return h("div", { class: "rx-tn-li", "data-asset": String(id) }, h("span", { class: "rx-tn-side" }, side === "give" ? "Give" : "Get"),
        h("span", { class: "rx-tn-nm", title: itemTitle(info) + (sn ? `\nSerial #${sn.toLocaleString("en-US")}` : "") }, name(side, id)),
        rol.get(id)?.acronym ? h("span", { class: "rx-tn-m rx-tn-ac", title: "Short name" }, rol.get(id)!.acronym) : null,
        info.value ? h("b", { title: R(info.value) }, abbr(info.value)) : h("span", { class: "rx-tn-m" }, info.rap ? `RAP ${abbr(info.rap)}` : "No price"),
        usdSpan(info.value || info.rap || 0),
        ...[...info.flags.slice(0, 1), ...(info.demand ? [info.demand] : [])].map((t) => h("span", { class: "rx-tn-flag", ...(info.flags.includes(t) ? { "data-flag": t } : { "data-demand": t }) }, t)),
        info.trend ? h("span", { class: "rx-tn-flag", "data-trend": info.trend, title: `Trend: ${info.trend}` }, `${TREND_ARROW[info.trend]} ${info.trend}`) : null,
        h("a", { href: rolimonsItemLink(id), target: "_blank", rel: "noopener noreferrer", title: "Open on Rolimons" }, "Rolimons"));
    })));
  }
  if (level === "expert" && all.length) {
    const head = ["Side", "Item", "Value", "RAP", "Demand", "Trend", "Flags", ...(serials ? ["Serial"] : []), ""];
    kids.push(h("div", { class: "rx-tn-tblw" }, h("table", { class: "rx-tn-tbl" }, h("thead", null, h("tr", null, ...head.map((x) => h("th", null, x)))),
      h("tbody", null, ...all.map(([side, id]) => {
        const info = itemInfo(rol.get(id)), sn = serialOf(side, id, nth(side, id));
        return h("tr", { "data-asset": String(id) }, h("td", null, side === "give" ? "Give" : "Get"), h("td", { class: "rx-tn-nm", title: name(side, id) }, name(side, id)),
          h("td", { title: info.value ? R(info.value) : "" }, info.value ? abbr(info.value) : "-"), h("td", { title: info.rap ? R(info.rap) : "" }, info.rap ? abbr(info.rap) : "-"),
          h("td", null, info.demand ?? "-"), h("td", null, info.trend ?? "-"), h("td", null, info.flags.join(", ") || "-"),
          ...(serials ? [h("td", null, sn ? `#${sn.toLocaleString("en-US")}` : "-")] : []),
          h("td", null, h("a", { href: rolimonsItemLink(id), target: "_blank", rel: "noopener noreferrer" }, "Rolimons")));
      })))));
  }
  const [lead, link, tail] = creditParts(Date.now(), rolAt, rolStale);
  kids.push(h("div", { class: "rx-tn-foot" }, `Judged on ${o.basis === "value" ? "Rolimons Value (RAP where there is no Value)" : "RAP"}. `, lead,
    h("a", { href: "https://www.rolimons.com/", target: "_blank", rel: "noopener noreferrer" }, link), tail.replace(/,\s*updated just now/, "")));
  return h("div", { class: "rx-tn-card", [MARK]: "res", "data-verdict": o.verdict, "data-level": level }, ...kids);
}

// ── the list ─────────────────────────────────────────────────────────────────
// Live 2026-12-18 the chips never showed. Possible causes, all handled here: rows are plain clickable divs (no li/role/button), the
// avatar is wrapped in its own profile link (so "outermost link with a picture" was the avatar, with no text), the tab bar and the
// list are not in one small column, no tab says aria-selected, and the trades list API may now return users without a name or
// display name (friends.roblox.com already does). So rows are found from the partner NAMES the API gives (resolved with
// users.roblox.com/v1/users when blank), and only rows on screen (IntersectionObserver) ask for their trade's details.
const TAB_SEL = '[role="tab"],button,a';
function tabBar(root: ParentNode): { tabs: Element[]; active: ReturnType<typeof tabType> } | null {
  const tabs = [...root.querySelectorAll(TAB_SEL)].filter((e) => !e.closest("#rx-trades") && tabType(e.textContent ?? "") && (e.textContent ?? "").trim().length < 12);
  if (tabs.length < 3) return null;
  return { tabs, active: activeTab(tabs) };
}
/** The selected tab: ARIA first, then a class name, then the one tab whose look differs from all the others, then the URL. */
function activeTab(tabs: Element[]): ReturnType<typeof tabType> {
  const of = (t: Element | undefined) => (t ? tabType(t.textContent ?? "") : null);
  const aria = tabs.find((t) => ["aria-selected", "aria-pressed", "aria-current"].some((a) => { const v = t.getAttribute(a); return v !== null && v !== "false"; }) || t.hasAttribute("data-selected") || t.getAttribute("data-state") === "active");
  if (aria) return of(aria);
  const cls = tabs.filter((t) => /active|selected|current/i.test(typeof t.className === "string" ? t.className : ""));
  if (cls.length === 1) return of(cls[0]);
  const sig = (t: Element) => {
    const c = getComputedStyle(t), a = getComputedStyle(t, "::after");
    return [c.color, c.fontWeight, c.backgroundColor, c.borderBottomColor, c.borderBottomWidth, c.boxShadow, c.textDecorationLine, c.opacity, a.content, a.backgroundColor, t.children.length].join("|");
  };
  const sigs = tabs.map(sig), uniq = tabs.filter((_, i) => sigs.filter((x) => x === sigs[i]).length === 1);
  if (uniq.length === 1 && tabs.length >= 3) return of(uniq[0]);
  const m = /(received|inbound|sent|outbound|completed|closed|inactive)/i.exec(location.hash + " " + location.search);
  return m ? tabType(m[1]) : null;
}

/** Areas of the selected trade (both sides, the "Trade with <name> @<user>" line): names inside them are not list rows. */
function detailAreas(app: Element): Element[] {
  const heads = sideHeadings(app), give = heads.find((x) => x.side === "give"), get = heads.find((x) => x.side === "get");
  const out: Element[] = [];
  if (give && get) out.push(...[sideBox(give.el, get.el), sideBox(get.el, give.el)].filter((x): x is HTMLElement => !!x));
  for (const el of app.querySelectorAll("h1,h2,h3,h4,h5,h6,span,div,p")) {
    if (el.children.length > 4 || el.closest(`[${MARK}]`)) continue;
    if (/^trade with\b/i.test(ownText(el) || (el.children.length ? "" : el.textContent ?? ""))) out.push(el.parentElement && el.parentElement !== app ? el.parentElement : el);
  }
  return out;
}
/** Does `el` put its children side by side (a row flex box or a grid)? */
function rowLayout(el: Element): boolean {
  const cs = getComputedStyle(el);
  return cs.display.includes("grid") || (cs.display.includes("flex") && !cs.flexDirection.startsWith("column"));
}
const lca = (els: Element[]): Element | null => {
  let a: Element | null = els[0] ?? null;
  while (a && !els.every((e) => a!.contains(e))) a = a.parentElement;
  return a;
};
/** Text leaves in the app whose text is one of the partner names, outside the tabs, the selected trade and ROXTRA's own nodes. */
function nameHits(app: Element, names: Set<string>, tabs: Element[], areas: Element[]): HTMLElement[] {
  const out: HTMLElement[] = [];
  if (!names.size) return out;
  for (const el of app.querySelectorAll<HTMLElement>("span,div,p,a,strong,b,h3,h4,h5,h6")) {
    if (el.children.length > 2) continue;
    const t = normName(ownText(el) || (el.children.length ? "" : el.textContent ?? ""));
    if (!t || !names.has(t) || el.closest(`[${MARK}],#rx-trades`) || tabs.some((x) => x.contains(el)) || areas.some((m) => m.contains(el))) continue;
    out.push(el);
  }
  return out;
}
const leafTexts = (el: Element) => [...el.querySelectorAll("*")].filter((e) => !e.children.length && (e.textContent ?? "").trim()).length;
/**
 * List rows. Every ancestor of the name hits is scored by how many of its children hold a name AND look like a whole row
 * (a picture or 2+ texts) AND hold no tab and nothing of the selected trade; the best (most rows, then the shallowest) wins.
 * Stray hits elsewhere (the partner's name in the opened trade's header, a tooltip) no longer pull the common ancestor up to the
 * whole app, which used to leave ONE row (the selected one) with a chip (live 2026-12-18).
 */
export function listRows(app: Element, hits: HTMLElement[], tabs: Element[], areas: Element[]): HTMLElement[] {
  if (!hits.length) return [];
  const bad = (el: Element) => tabs.some((t) => el.contains(t)) || areas.some((m) => el.contains(m) || m.contains(el));
  const rowish = (c: Element) => !!c.querySelector("img") || leafTexts(c) >= 2;
  const down = (el: HTMLElement) => { while (el.children.length === 1 && !el.querySelector(":scope > img")) el = el.firstElementChild as HTMLElement; return el; };
  const depth = (el: Element) => { let n = 0; for (let e: Element | null = el; e; e = e.parentElement) n++; return n; };
  let best: { kids: HTMLElement[]; d: number } | null = null;
  const seen = new Set<Element>();
  for (const hit of hits) {
    for (let L = hit.parentElement; L && L !== document.body && !seen.has(L); L = L.parentElement) {
      seen.add(L);
      const kids = ([...L.children] as HTMLElement[]).filter((c) => hits.some((x) => c.contains(x)) && rowish(c) && !bad(c));
      if (kids.length >= 2) {
        const d = depth(L);
        if (!best || kids.length > best.kids.length || (kids.length === best.kids.length && d < best.d)) best = { kids, d };
      }
      if (L === app) break;
    }
  }
  if (best) return best.kids.map(down);
  // one row on screen: climb from the name while the parent holds no tab and nothing of the selected trade
  const first = hits.find((x) => !bad(x));
  if (!first) return [];
  let r: HTMLElement = first;
  while (r.parentElement && r.parentElement !== app && !tabs.some((t) => r.parentElement!.contains(t)) && !areas.some((m) => r.parentElement!.contains(m))) r = r.parentElement;
  return r === first ? [] : [r];
}
/** Where the chip goes: the highest row-direction flex box between the name and the row (so it sits on the name's line, right-aligned). */
function chipSlot(row: HTMLElement, hit: HTMLElement | undefined): { el: HTMLElement; inline: boolean } {
  let best: HTMLElement | null = null;
  for (let el: HTMLElement | null = hit ?? null; el && row.contains(el); el = el.parentElement) {
    const c = getComputedStyle(el);
    if (/flex/.test(c.display) && !/column/.test(c.flexDirection)) best = el;
    if (el === row) break;
  }
  return best ? { el: best, inline: false } : { el: hit?.parentElement && row.contains(hit.parentElement) ? hit.parentElement : row, inline: true };
}

// Trades by id: the API row (names resolved), its outcome once its details are read.
const listCache = new Map<string, { at: number; rows: TradeRow[]; more: boolean }>();
const userNames = new Map<number, { name: string; displayName: string }>();
async function resolveNames(rows: TradeRow[]): Promise<void> {
  const need = namelessUsers(rows).filter((id) => !userNames.has(id));
  for (let i = 0; i < need.length; i += 100) {
    const res = await getUsersByIds(need.slice(i, i + 100)).catch(() => null);
    for (const u of res?.data ?? []) if (u?.id > 0 && typeof u.name === "string") userNames.set(u.id, { name: u.name, displayName: u.displayName || u.name });
  }
  for (const t of rows) {
    const k = t.user && userNames.get(t.user.id);
    if (k) t.user = { ...t.user, name: t.user.name || k.name, displayName: t.user.displayName || k.displayName };
  }
}
/** One trades list (up to `pages` pages of 25, each cached 60 s by rbx), names resolved. */
async function tradeList(type: NonNullable<ReturnType<typeof tabType>>, pages: number): Promise<{ rows: TradeRow[]; more: boolean }> {
  const c = listCache.get(type);
  if (c && Date.now() - c.at < 60_000 && (c.rows.length >= pages * 25 || !c.more)) return c;
  const rows: TradeRow[] = [];
  let cursor = "", more = false;
  for (let p = 0; p < pages; p++) {
    const page = await getTrades(type, cursor).catch(() => null);
    if (!page?.data) break;
    rows.push(...page.data.filter((t) => t && t.id > 0 && t.user));
    cursor = page.nextPageCursor ?? ""; more = !!cursor;
    if (!cursor) break;
  }
  await resolveNames(rows);
  const out = { at: Date.now(), rows, more };
  listCache.set(type, out);
  return out;
}

// Rows on screen ask for their trade's details: one request per trade, one at a time, paced; a 429 waits (3 s doubling up to
// 60 s) and keeps the trade at the head of the queue. Answers are kept slim for the tab's session (per viewer), so a
// reload or a tab switch reads nothing again. A row that left the screen before its turn is skipped (asked again when it shows).
/** [assetId, rap, serial, name] per item; mine = g, theirs = t. */
type SlimItem = [number, number | null, number | null, string];
export type Slim = { g: SlimItem[]; gr: number; t: SlimItem[]; tr: number };
const details = new Map<number, Slim>();
const SS = () => `rx.tn.d.${myId ?? 0}`;
function loadDetails() {
  try { for (const [k, v] of Object.entries(JSON.parse(sessionStorage.getItem(SS()) ?? "{}") as Record<string, Slim>)) if (v && Array.isArray(v.g) && Array.isArray(v.t)) details.set(Number(k), v); } catch { /* none */ }
}
let saveT = 0;
function saveDetails() {
  clearTimeout(saveT);
  saveT = window.setTimeout(() => {
    try { sessionStorage.setItem(SS(), JSON.stringify(Object.fromEntries([...details].slice(-300)))); } catch { /* full: memory still serves */ }
  }, 500);
}
const slimOf = (d: TradeDetail): Slim | null => {
  const sides = sidesOf(d, myId);
  if (!sides) return null;
  const items = (o: typeof sides.mine): SlimItem[] => (o.userAssets ?? []).filter((a) => a && a.assetId > 0)
    .map((a) => [a.assetId, a.recentAveragePrice && a.recentAveragePrice > 0 ? a.recentAveragePrice : null, a.serialNumber && a.serialNumber > 0 ? a.serialNumber : null, String(a.name ?? "").slice(0, 60)]);
  return { g: items(sides.mine), gr: Math.max(0, sides.mine.robux || 0), t: items(sides.theirs), tr: Math.max(0, sides.theirs.robux || 0) };
};
/** Outcome of a fetched trade on the current basis (null until the Rolimons table is in). */
export function slimOutcome(d: Slim): Outcome | null {
  if (!rolOk) return null;
  return outcome(sideSum(d.g.map((a) => itemInfo(rol.get(a[0]), a[1])), d.gr, false), sideSum(d.t.map((a) => itemInfo(rol.get(a[0]), a[1])), d.tr, afterTax), basis, band);
}

const rowTrade = new WeakMap<HTMLElement, number>();
const rowHit = new WeakMap<HTMLElement, HTMLElement>();
const queue: number[] = [];
const fails = new Map<number, number>();
let draining = false, io: IntersectionObserver | null = null;
const shown = new Set<HTMLElement>();
let currentRows: HTMLElement[] = [];
const PACE_MS = 350;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const onScreen = (id: number) => [...shown].some((r) => r.isConnected && rowTrade.get(r) === id);
function observe(row: HTMLElement) {
  io ??= new IntersectionObserver((ents) => {
    for (const e of ents) {
      const r = e.target as HTMLElement;
      if (e.isIntersecting) { shown.add(r); const id = rowTrade.get(r); if (id) want(id); } else shown.delete(r);
    }
  });
  io.observe(row);
}
function want(id: number) {
  if (details.has(id)) { void ensureRol(details.get(id)!.g.concat(details.get(id)!.t).map((a) => a[0])).then(paintChips); paintChips(); return; }
  if ((fails.get(id) ?? 0) >= 3) return;
  if (!queue.includes(id)) queue.push(id);
  void drain();
}
async function drain() {
  if (draining) return;
  draining = true;
  let wait = 0;
  try {
    while (queue.length) {
      const id = queue[0];
      if (details.has(id) || !onScreen(id)) { queue.shift(); continue; }
      let d: TradeDetail | null = null;
      try {
        d = await rbx<TradeDetail>(`https://trades.roblox.com/v1/trades/${id}`, { private: true, ttl: 300_000, retry429: false });
        wait = 0;
      } catch (e) {
        if (e instanceof ApiError && e.status === 429) {           // Roblox is throttling: wait, then the same trade again
          // 3 s, doubling to 60 s. Roblox's Retry-After is not readable cross-origin (api.ts then reports a made-up 30), so it is not used.
          wait = wait ? Math.min(60, wait * 2) : 3;
          await sleep(wait * 1000);
          continue;
        }
        queue.shift();
        fails.set(id, (fails.get(id) ?? 0) + 1);                   // other errors: asked again when the row shows again (3 tries)
        await sleep(PACE_MS);
        continue;
      }
      queue.shift();
      const sl = d ? slimOf(d) : null;
      if (sl) { details.set(id, sl); saveDetails(); await ensureRol([...sl.g, ...sl.t].map((a) => a[0])); }
      else fails.set(id, 3);                                      // not a two-sided trade with the viewer: no chip
      paintChips();
      await sleep(PACE_MS);
    }
  } finally { draining = false; }
}
function paintChips() {
  for (const row of currentRows) {
    const id = rowTrade.get(row), sl = id ? details.get(id) : undefined, o = sl ? slimOutcome(sl) : null;
    const old = row.querySelector<HTMLElement>(`[${MARK}=chip]`);
    if (old && old.dataset.trade !== String(id ?? "")) old.remove(); // a recycled row now shows another trade
    if (!id || !o || !row.isConnected) continue;
    const label = chipLabel(o);
    if (old?.textContent === label && old.dataset.trade === String(id)) continue;
    const slot = chipSlot(row, rowHit.get(row));
    const chip = h("span", { class: "rx-tn-chip" + (slot.inline ? " rx-tn-inl" : ""), [MARK]: "chip", "data-verdict": o.verdict, "data-trade": String(id),
      title: `${o.verdict === "unknown" ? "Some items have no price" : signed(o.diff, o.pct)} on ${o.basis === "value" ? "Rolimons Value" : "RAP"}` }, label);
    row.querySelector(`[${MARK}=chip]`)?.remove();
    slot.el.append(chip);
  }
}

async function paintList(app: Element, tabs: Element[], active: ReturnType<typeof tabType>) {
  const marks = detailAreas(app);
  // which list: the selected tab; unknown -> the rows' status text ("Completed"), else every list until one matches the rows
  const order: NonNullable<ReturnType<typeof tabType>>[] = active ? [active] : ["Completed", "Inbound", "Outbound", "Inactive"];
  for (const type of order) {
    let pages = 1, list = await tradeList(type, pages);
    let hits = nameHits(app, partnerNames(list.rows), tabs, marks), rows = listRows(app, hits, tabs, marks);
    let map = matchRows(rows.map((r) => r.textContent ?? ""), list.rows);
    // Roblox's list shows more rows than one API page: read more pages (at most 4) while every trade read so far found its row
    while (list.more && pages < 4 && rows.length && map.size === list.rows.length) {
      list = await tradeList(type, ++pages);
      hits = nameHits(app, partnerNames(list.rows), tabs, marks); rows = listRows(app, hits, tabs, marks);
      map = matchRows(rows.map((r) => r.textContent ?? ""), list.rows);
    }
    if (!map.size) continue;
    if (!active) {
      // guessing the list: accept it only when the rows say so (status text) or most rows matched
      const st = rows.map((r) => [...r.querySelectorAll("span,div,p")].map((e) => tabOfStatus(ownText(e))).find(Boolean) ?? null).filter(Boolean);
      if (st.length ? !st.every((x) => x === type) : map.size < Math.ceil(rows.length / 2)) continue;
    }
    currentRows = rows;
    for (const [i, id] of map) {
      const row = rows[i];
      rowTrade.set(row, id);
      const hit = hits.find((x) => row.contains(x));
      if (hit) rowHit.set(row, hit);
      observe(row);
      if (shown.has(row)) want(id);
    }
    for (const r of rows) if (!map.has(rows.indexOf(r))) rowTrade.delete(r);
    paintChips();
    return;
  }
}

// ── wiring ───────────────────────────────────────────────────────────────────
export async function start(opts: { basis: Basis; band: number; level?: unknown; serials?: boolean; afterTax?: boolean; check?: boolean; risk?: boolean }): Promise<void> {
  basis = opts.basis; band = opts.band;
  level = isLevel(opts.level) ? opts.level : "advanced"; serials = opts.serials !== false; afterTax = opts.afterTax !== false;
  check = opts.check !== false; riskOn = opts.risk !== false;
  usd = await readUsdMode();
  myId = await viewerId();
  loadDetails();
  injectStyle("rx-tn-style", CSS);
  // Roblox renders the app after load: look for the tab bar for up to 20 s (twice a second, text checks only), then watch its container.
  let bar: ReturnType<typeof tabBar> = null;
  for (let i = 0; i < 40 && !bar; i++) { bar = tabBar(document.querySelector("#content") ?? document); if (!bar) await new Promise((r) => setTimeout(r, 500)); }
  if (!bar) return;
  let app: Element = bar.tabs[0];
  while (app.parentElement && app.parentElement.id !== "content" && app.parentElement !== document.body) app = app.parentElement;
  let timer = 0, busy = false, again = false;
  const run = async () => {
    if (busy) { again = true; return; }
    busy = true;
    try {
      do {
        again = false;
        const b = tabBar(app);
        const open = b?.active === "Inbound" || b?.active === "Outbound";
        const ids = paintDetail(app, open);
        if (await ensureRol(ids)) paintDetail(app, open);
        // not awaited: the list keeps painting while the sales history loads
        if (riskOn && level !== "beginner" && openGet.length) void ensureRisk(openGet).then((fresh) => { if (fresh) void run(); });
        if (b) await paintList(app, b.tabs, b.active);
      } while (again);
    } finally { busy = false; }
  };
  new MutationObserver((recs) => {
    const ours = (n: Node) => n instanceof Element && n.hasAttribute(MARK);
    if (recs.every((r) => r.type === "childList" && [...r.addedNodes, ...r.removedNodes].every(ours))) return; // only our own nodes changed
    clearTimeout(timer); timer = window.setTimeout(() => void run(), 250);
  }).observe(app, { childList: true, subtree: true, characterData: true });
  void run();
}

// ── Trade insights, Completed tab: best and worst trade, net over time (called by content/trades.ts) ──
const sgn = (n: number) => `${n > 0 ? "+" : n < 0 ? "-" : ""}${R(Math.abs(n))}`;
export function historyParts(points: HistoryPoint[]): Node[] {
  const hs = history(points);
  if (!hs.best || !hs.worst) return [];
  injectStyle("rx-tn-hist", "#rx-trades .rx-spark{display:block;width:100%;height:36px;margin-top:6px;fill:none;stroke-width:2}");
  const { d, zero } = sparkPath(hs.series, 240, 36);
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 240 36"); svg.setAttribute("class", "rx-spark"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", `Net over time: ${sgn(hs.net)}`);
  const up = hs.net >= 0;
  for (const [k, cls, css] of [[`M0 ${zero}H240`, "rx-zero", "var(--rx-line-strong);stroke-width:1;stroke-dasharray:3"], [d, up ? "rx-up" : "rx-dn", up ? "var(--rx-pos)" : "var(--rx-neg)"]]) {
    const p = document.createElementNS(NS, "path"); p.setAttribute("d", k); p.setAttribute("class", cls); p.setAttribute("style", `stroke:${css}`); svg.append(p);
  }
  const who = (p: HistoryPoint) => `${sgn(p.diff!)} with ${p.partner}`;
  return [h("div", null, "Best ", h("b", { class: "rx-chip rx-win" }, who(hs.best)), " · Worst ", h("b", { class: `rx-chip ${hs.worst.diff! < 0 ? "rx-loss" : "rx-fair"}` }, who(hs.worst))), ...(d ? [svg] : [])];
}
