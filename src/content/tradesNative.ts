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
// row chips the trades list of the selected tab (cached 60 s) and each matched trade once (cached 5 min), 25 rows at most.
// One MutationObserver on the trades app's own container (found from the tab bar), debounced; never on the whole page.
import { h, injectStyle } from "../shared/dom";
import { getTrade, getTrades, getUsersByIds, type TradeRow } from "../shared/api";
import { viewerId } from "../shared/session";
import { getRolimons } from "../shared/rolimonsClient";
import { rolimonsItemLink, type Basis, type RolimonsItem } from "../shared/rolimons";
import { sidesOf } from "../shared/trade";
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
`;
const R = (n: number) => `R$ ${Math.round(n).toLocaleString()}`;
const MARK = "data-rx-tn";

let basis: Basis = "value", band = 5, myId: number | null = null;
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
  const chips = [flag ? h("span", { class: "rx-tn-flag", "data-flag": flag }, flag) : null, info.demand ? h("span", { class: "rx-tn-flag", "data-demand": info.demand }, info.demand) : null];
  const url = rolimonsItemLink(id), title = itemTitle(info);
  // inside Roblox's own catalog link (a card that is one <a>) a nested link is invalid: a span that opens Rolimons instead
  const open = (e: Event) => { e.stopPropagation(); if (inLink) { e.preventDefault(); window.open(url, "_blank", "noopener,noreferrer"); } };
  return inLink
    ? h("span", { class: "rx-tn-item", [MARK]: "item", role: "link", tabindex: "0", title, "aria-label": title.replace(/\n/g, ". "), onclick: open,
      onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter") open(e); } }, v, ...chips)
    : h("a", { class: "rx-tn-item", [MARK]: "item", href: url, target: "_blank", rel: "noopener noreferrer", title, "aria-label": title.replace(/\n/g, ". "), onclick: open }, v, ...chips);
}
/** The line never wraps: drop chips that do not fit the card's width; if the card still clips its content, let it grow (never overlap). */
function fitCard(card: HTMLElement, line: HTMLElement) {
  for (const c of [...line.querySelectorAll<HTMLElement>("[data-demand],[data-flag]")].reverse()) if (line.scrollWidth > line.clientWidth + 1) c.remove();
  for (const el of [card, card.parentElement]) {
    if (!el || el === document.body || !el.contains(line)) continue;
    if (el.scrollHeight > el.clientHeight + 1 && el.clientHeight > 0) el.style.minHeight = `${el.scrollHeight}px`;
  }
}

function paintDetail(root: Element): number[] {
  const heads = sideHeadings(root);
  const give = heads.find((x) => x.side === "give"), get = heads.find((x) => x.side === "get");
  if (!give || !get) return [];
  const boxes = { give: sideBox(give.el, get.el), get: sideBox(get.el, give.el) };
  if (!boxes.give || !boxes.get) return [];
  const ids: number[] = [];
  const sums = {} as Record<"give" | "get", ReturnType<typeof sideSum>>;
  for (const side of ["give", "get"] as const) {
    const box = boxes[side]!;
    const cards = cardsOf(box);
    const infos = cards.map(({ card, id }) => {
      ids.push(id);
      const info = itemInfo(rol.get(id));
      const key = `${id}:${info.value}:${info.rap}`;
      const old = card.querySelector<HTMLElement>(`:scope > [${MARK}=item]`);
      if (rolOk && old?.dataset.k !== key) { const n = itemLine(info, id, !!card.closest("a")); n.dataset.k = key; old ? old.replaceWith(n) : card.append(n); fitCard(card, n); }
      return info;
    });
    const total = totalLine(box);
    sums[side] = sideSum(infos, robuxOf(box, cards.map((c) => c.card), total), side === "get");
    if (!rolOk) continue;
    const s = sums[side];
    const tot = h("div", { class: "rx-tn-tot", [MARK]: "tot" },
      h("span", null, "Value ", h("b", null, R(s.value + s.robuxNet))), h("span", null, "RAP ", h("b", null, R(s.rap + s.robuxNet))),
      s.robux ? h("span", { class: "rx-tn-m" }, side === "get" ? `incl. ${R(s.robuxNet)} after Roblox's 30% fee` : `incl. ${R(s.robux)} Robux`) : null);
    swap(box, "tot", tot, () => {
      const row = total && total !== box ? (total.parentElement && total.parentElement !== box ? total.parentElement : total) : null;
      if (row) row.after(tot); else box.append(tot);
    });
  }
  if (rolOk) {
    const o = outcome(sums.give, sums.get, basis, band);
    const res = result(o);
    swap(boxes.get, "res", res, () => boxes.get!.append(res));
  }
  return ids;
}

/** Put our node in, replacing the previous one only when its text changed (no needless DOM churn on every Roblox update). */
function swap(box: Element, kind: string, node: HTMLElement, insert: () => void) {
  const old = box.querySelector<HTMLElement>(`[${MARK}=${kind}]`);
  if (old && old.textContent === node.textContent && old.dataset.verdict === node.dataset.verdict) return;
  old?.remove(); insert();
}

function result(o: Outcome): HTMLElement {
  const word = o.verdict === "win" ? "Win" : o.verdict === "loss" ? "Loss" : o.verdict === "fair" ? "Fair" : "Incomplete prices";
  return h("div", { class: "rx-tn-res", [MARK]: "res", "data-verdict": o.verdict },
    h("span", null, `${word}:`), h("span", { class: "rx-tn-big" }, signed(o.diff, o.pct)),
    h("span", { class: "rx-tn-m" }, `You give ${R(o.gave)} · you get ${R(o.got)} on ${o.basis === "value" ? "Rolimons Value (RAP where there is no Value)" : "RAP"}`));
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
/** List rows: the children of the names' common ancestor that hold a name (each a whole row: a picture or 2+ texts), else one row. */
function listRows(app: Element, hits: HTMLElement[], tabs: Element[], areas: Element[]): HTMLElement[] {
  if (!hits.length) return [];
  const L = lca(hits);
  if (!L) return [];
  const kids = [...L.children].filter((c) => hits.some((x) => c.contains(x))) as HTMLElement[];
  const rowish = (c: Element) => !!c.querySelector("img") || leafTexts(c) >= 2;
  const down = (el: HTMLElement) => { while (el.children.length === 1 && !el.querySelector(":scope > img")) el = el.firstElementChild as HTMLElement; return el; };
  if (kids.length >= 2 && kids.every(rowish) && !kids.some((k) => tabs.some((t) => k.contains(t)))) return kids.map(down);
  // one row on screen: climb from the name while the parent holds no tab and nothing of the selected trade
  let r: HTMLElement = hits[0];
  while (r.parentElement && r.parentElement !== app && !tabs.some((t) => r.parentElement!.contains(t)) && !areas.some((m) => r.parentElement!.contains(m))) r = r.parentElement;
  return r === hits[0] ? [] : [r];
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
const tradeOutcome = new Map<number, Outcome | null>();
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

// Rows on screen ask for their trade's details: one request per trade (cached), one at a time.
const rowTrade = new WeakMap<HTMLElement, number>();
const rowHit = new WeakMap<HTMLElement, HTMLElement>();
const queue: number[] = [];
let draining = false, io: IntersectionObserver | null = null;
const shown = new Set<HTMLElement>();
let currentRows: HTMLElement[] = [];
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
  if (tradeOutcome.has(id)) { paintChips(); return; }
  if (!queue.includes(id)) queue.push(id);
  void drain();
}
async function drain() {
  if (draining) return;
  draining = true;
  try {
    while (queue.length) {
      const id = queue.shift()!;
      if (tradeOutcome.has(id)) continue;
      const d = await getTrade(id).catch(() => null);
      const sides = d ? sidesOf(d, myId) : null;
      if (sides) await ensureRol([...sides.mine.userAssets, ...sides.theirs.userAssets].map((a) => a.assetId));
      if (!d) continue;                                   // a failed request is asked again when the row shows again
      if (!sides) { tradeOutcome.set(id, null); continue; }
      if (!rolOk) continue;                               // no price table yet: nothing cached, asked again on the next paint
      tradeOutcome.set(id, outcome(
        sideSum(sides.mine.userAssets.map((a) => itemInfo(rol.get(a.assetId), a.recentAveragePrice ?? null)), sides.mine.robux, false),
        sideSum(sides.theirs.userAssets.map((a) => itemInfo(rol.get(a.assetId), a.recentAveragePrice ?? null)), sides.theirs.robux, true), basis, band));
      paintChips();
    }
  } finally { draining = false; }
}
function paintChips() {
  for (const row of currentRows) {
    const id = rowTrade.get(row), o = id ? tradeOutcome.get(id) : null;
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
export async function start(opts: { basis: Basis; band: number }): Promise<void> {
  basis = opts.basis; band = opts.band;
  myId = await viewerId();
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
        const ids = paintDetail(app);
        if (await ensureRol(ids)) paintDetail(app);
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
