// RoValra ports, trade lane (lazy module content/rvtrade-ui.js). Imported by pages/profile.ts and pages/game.ts while one of their
// switches is on, and by coreidle.ts on /trades, a trade window (/users/N/trade) and /plus. ROXTRA never accepts, declines or sends a
// trade: the trade tools only read, and add text or a card beside Roblox's own buttons.
//   trades.confirm  - Value/RAP of both sides + a loss warning inside Roblox's own confirm box (the user presses Roblox's button)
//   trades.preview  - hover card of a trade row (Trade insights rows and Roblox's rows carrying ROXTRA's W/L chip)
//   trades.quick    - partner profile / new trade / Rolimons / copy id in that card
//   trades.proof    - "Save proof picture" for a completed trade (drawn here, saved only on click)
// Adapted from RoValra (GPL-3.0) src/content/features/trading/{confirmtrade,tradeProof,tradePreview,tradeQuickActions}.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle } from "../shared/dom";
import { rbx, getTrades, thumb } from "../shared/api";
import { viewerId } from "../shared/session";
import { getRolimons } from "../shared/rolimonsClient";
import { rolimonsPlayerLink, parseBasis, itemWorth, type RolimonsItem } from "../shared/rolimons";
import { itemInfo, outcome, sideSum, signed, tabType, type ItemInfo } from "../shared/tradeNative";
import { sidesOf, type TradeAsset, type TradeDetail } from "../shared/trade";
import {
  R, windowSide, isTradeButton, tradeWindowPartner, instanceMap, sameItems, shortDate, proofFileName,
  type Proof, type ProofItem, type ProofSide,
} from "../shared/rvTrade";
import { startPlus } from "./rvPlus";

const CSS = `
.rx-rvt-box{margin-top:12px;padding:10px 12px;border:1px solid var(--rx-line);border-radius:var(--rx-r2);background:var(--rx-surface-2);color:var(--rx-text);font:13px/1.45 var(--rx-font);text-align:left}
.rx-rvt-box[data-verdict=loss]{border:2px solid var(--rx-neg)}
.rx-rvt-box b{color:var(--rx-text-strong)}
.rx-rvt-warn{font-weight:700;color:var(--rx-neg);margin-bottom:4px}
.rx-rvt-note{color:var(--rx-warn);font-weight:600}
.rx-rvt-card{position:fixed;z-index:100001;width:320px;max-width:calc(100vw - 16px);max-height:min(520px,calc(100vh - 16px));overflow:auto;padding:10px 12px;border-radius:var(--rx-r3);border:1px solid var(--rx-line);background:var(--rx-surface-1);color:var(--rx-text);box-shadow:var(--rx-shadow-2);font:13px/1.4 var(--rx-font);animation:rx-pop-in var(--rx-dur-2) var(--rx-ease) both}
.rx-rvt-card h4{margin:6px 0 4px;font-size:13px;color:var(--rx-text-strong)}
.rx-rvt-it{display:flex;align-items:center;gap:8px;margin:3px 0}
.rx-rvt-it img{width:36px;height:36px;border-radius:var(--rx-r1);background:var(--rx-surface-3);flex:none}
.rx-rvt-it span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-rvt-head{display:flex;justify-content:space-between;gap:8px;font-weight:700;color:var(--rx-text-strong)}
.rx-rvt-win{color:var(--rx-pos)}.rx-rvt-loss{color:var(--rx-neg)}
.rx-rvt-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.rx-rvt-acts a,.rx-rvt-acts button,.rx-rvt-proof{display:inline-flex;align-items:center;min-height:28px;padding:0 10px;border:1px solid var(--rx-line);border-radius:var(--rx-r2);background:var(--rx-surface-3);color:var(--rx-text-strong)!important;font:600 12px var(--rx-font);text-decoration:none!important;cursor:pointer}
.rx-rvt-proof{margin:8px 0}
.rx-rvt-msg{margin-left:8px;font-size:12px;color:var(--rx-text-muted)}
`;

let s: Settings;
const on = (k: string) => s[k] === true;
const rol = new Map<number, RolimonsItem>();
async function prices(ids: number[]) {
  const need = ids.filter((i) => i > 0 && !rol.has(i));
  if (!need.length) return;
  const r = await getRolimons(need);
  r?.items.forEach((v, k) => rol.set(k, v));
}
const basis = () => parseBasis(s["trades.valueBasis"]);
const band = () => Number(s["trades.fairBand"]) || 5;
const afterTax = () => s["trades.robuxAfterTax"] !== false;
const getDetail = (id: number) => rbx<TradeDetail>(`https://trades.roblox.com/v1/trades/${id}`, { private: true, ttl: 300_000, retry429: false });

// ── reading Roblox's trade window / trade detail ─────────────────────────────
type Card = { assetId: number | null; instance: string | null; rap: number | null };
type Offer = { cards: Card[]; robux: number };
const assetFromHref = (href: string | null | undefined) => Number(/\/(?:catalog|bundles)\/(\d+)/i.exec(href ?? "")?.[1] ?? 0) || null;
const ownText = (el: Element) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();

/** The two side containers: Roblox's offer boxes, else the biggest ancestor of each side heading that does not hold the other heading. */
function sideBoxes(root: ParentNode = document): { give: Element; get: Element } | null {
  for (const sel of [".trade-request-window-offer", ".trade-list-detail-offer"]) {
    const b = root.querySelectorAll(sel);
    if (b.length === 2) return { give: b[0], get: b[1] };
  }
  const heads: Partial<Record<"give" | "get", Element>> = {};
  for (const e of root.querySelectorAll("h1,h2,h3,h4,h5,span,div,p")) {
    if (e.closest(".rx-rvt-box,.rx-rvt-card,#rx-trades")) continue;
    const side = windowSide(ownText(e));
    if (side && !heads[side]) heads[side] = e;
  }
  if (!heads.give || !heads.get) return null;
  const grow = (from: Element, other: Element) => {
    let el = from;
    while (el.parentElement && el.parentElement !== document.body && !el.parentElement.contains(other)) el = el.parentElement;
    return el;
  };
  return { give: grow(heads.give, heads.get), get: grow(heads.get, heads.give) };
}

function readOffer(box: Element): Offer {
  const cards: Card[] = [], seen = new Set<Element>();
  for (const el of box.querySelectorAll('[data-collectibleiteminstanceid],a[href*="/catalog/"],a[href*="/bundles/"]')) {
    const card = el.closest("[data-collectibleiteminstanceid],li,.trade-request-item,[class*='item-card']") ?? el;
    if (seen.has(card) || card === box) continue;
    seen.add(card);
    const link = card.querySelector('a[href*="/catalog/"],a[href*="/bundles/"]') ?? (el.matches("a") ? el : null);
    cards.push({ assetId: assetFromHref(link?.getAttribute("href")), instance: card.getAttribute("data-collectibleiteminstanceid") ?? card.querySelector("[data-collectibleiteminstanceid]")?.getAttribute("data-collectibleiteminstanceid") ?? null, rap: null });
  }
  const inside = (e: Element) => [...seen].some((c) => c.contains(e));
  const input = box.querySelector<HTMLInputElement>('input[name="robux"],input[placeholder*="obux"],input[type="number"]');
  let robux = input ? Number(input.value.replace(/\D/g, "")) || 0 : 0;
  if (!input) {
    for (const icon of box.querySelectorAll('[class*="icon-robux"],[class*="icon-regular-robux"]')) {
      if (inside(icon)) continue;
      const line = icon.parentElement;
      if (!line || /total/i.test(line.parentElement?.textContent ?? "")) continue;
      robux = Number((line.textContent ?? "").replace(/\D/g, "")) || robux;
    }
  }
  return { cards, robux };
}

/** Fill in asset id + RAP of cards Roblox gives no item link (trade window), from that player's tradable items. */
async function resolve(offer: Offer, userId: number | null) {
  if (!userId || !offer.cards.some((c) => !c.assetId && c.instance)) return;
  const map = new Map<string, { assetId: number; rap: number | null }>();
  let cursor = "";
  for (let p = 0; p < 3; p++) {
    const r = await rbx<{ nextPageCursor?: string | null }>(`https://trades.roblox.com/v2/users/${userId}/tradableitems?sortBy=CreationTime&sortOrder=Desc&limit=100&cursor=${encodeURIComponent(cursor)}`, { private: true, ttl: 120_000, retry429: false }).catch(() => null);
    if (!r) break;
    instanceMap(r, map);
    cursor = r.nextPageCursor ?? "";
    if (!cursor || offer.cards.every((c) => c.assetId || (c.instance && map.has(c.instance)))) break;
  }
  for (const c of offer.cards) {
    const hit = c.instance ? map.get(c.instance) : undefined;
    if (hit) { c.assetId ??= hit.assetId; c.rap = hit.rap; }
  }
}

// ── loss warning in Roblox's confirm box ─────────────────────────────────────
async function addWarning(dialog: Element, offers: { give: Offer; get: Offer }) {
  if (dialog.querySelector(".rx-rvt-box")) return;
  const box = h("div", { class: "rx-rvt-box", role: "status" }, "ROXTRA: checking both sides…");
  const footer = [...dialog.children].find((c) => c.querySelectorAll("button").length > 1);
  if (footer) footer.before(box); else dialog.append(box);
  const viewer = await viewerId(), partner = tradeWindowPartner(location.pathname);
  await Promise.all([resolve(offers.give, viewer), resolve(offers.get, partner)]);
  const all = [...offers.give.cards, ...offers.get.cards];
  if (!all.length && !offers.give.robux && !offers.get.robux) { box.replaceChildren(h("span", { class: "rx-rvt-note" }, "ROXTRA could not read the items in this trade. Check them yourself.")); return; }
  if (all.some((c) => !c.assetId)) { box.replaceChildren(h("span", { class: "rx-rvt-note" }, "ROXTRA could not read every item, so it gives no verdict. Check the trade yourself.")); return; }
  await prices(all.map((c) => c.assetId!));
  const infos = (o: Offer): ItemInfo[] => o.cards.map((c) => itemInfo(rol.get(c.assetId!), c.rap));
  const gave = sideSum(infos(offers.give), offers.give.robux, false), got = sideSum(infos(offers.get), offers.get.robux, afterTax());
  const o = outcome(gave, got, basis(), band()), rap = outcome(gave, got, "rap", band());
  box.dataset.verdict = o.verdict;
  box.replaceChildren(
    ...(o.verdict === "loss" ? [h("div", { class: "rx-rvt-warn", role: "alert" }, "ROXTRA: this trade looks like a loss for you.")] : []),
    ...(o.verdict === "unknown" ? [h("div", { class: "rx-rvt-note" }, "Some items have no price, so there is no verdict.")] : []),
    h("div", null, "You give ", h("b", null, R(o.gave)), ", you get ", h("b", null, R(o.got)), ` (${o.basis === "value" ? "Rolimons Value" : "RAP"}${afterTax() && offers.get.robux ? ", Robux after the 30% fee" : ""})`),
    h("div", null, "Difference ", h("b", { class: o.verdict === "loss" ? "rx-rvt-loss" : o.verdict === "win" ? "rx-rvt-win" : "" }, signed(o.diff, o.pct)),
      o.basis === "value" ? ` · on RAP ${signed(rap.diff, rap.pct)}` : ""),
    h("div", { class: "rx-rvt-msg", style: { marginLeft: "0" } }, "Roblox's own buttons decide. ROXTRA sends nothing."));
}
let watching: MutationObserver | null = null;
const DIALOG = ".modal-window .modal-body,[role=dialog]:not(#rx-confirm),.foundation-web-dialog-content";
function watchConfirm() {
  document.addEventListener("click", (e) => {
    const btn = (e.target as Element | null)?.closest?.("button,[role=button],a.btn-primary-md,a.btn-control-md");
    if (!btn || btn.closest(".rx-rvt-box,#rx-trades,#rx-confirm,[role=dialog],.modal-window") || !isTradeButton(btn.textContent ?? "")) return;
    const sides = sideBoxes();
    if (!sides) return;
    const offers = { give: readOffer(sides.give), get: readOffer(sides.get) };
    watching?.disconnect();
    const find = () => {
      const d = [...document.querySelectorAll(DIALOG)].find((x) => !x.closest("#rx-confirm-bg,.rx-rvt-card") && x.getClientRects().length);
      if (!d) return false;
      watching?.disconnect(); watching = null;
      void addWarning(d, offers).catch(() => d.querySelector(".rx-rvt-box")?.remove());
      return true;
    };
    watching = new MutationObserver(() => find());
    watching.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] });
    setTimeout(() => { watching?.disconnect(); watching = null; }, 5000);
    setTimeout(find, 0);
  }, true);
}

// ── proof picture ────────────────────────────────────────────────────────────
async function proofData(d: TradeDetail, myId: number): Promise<Proof | null> {
  const sides = sidesOf(d, myId);
  if (!sides) return null;
  await prices([...sides.mine.userAssets, ...sides.theirs.userAssets].map((a) => a.assetId));
  const side = (assets: TradeAsset[], robux: number, receiving: boolean): ProofSide => {
    const items: ProofItem[] = assets.map((a) => ({ name: a.name || `Item ${a.assetId}`, value: itemWorth(rol.get(a.assetId), a.recentAveragePrice).amount, serial: a.serialNumber || null }));
    const sum = sideSum(assets.map((a) => itemInfo(rol.get(a.assetId), a.recentAveragePrice)), robux, receiving && afterTax());
    return { items, robux, total: sum.value + sum.robuxNet };
  };
  const me = document.querySelector<HTMLElement>('meta[name="user-data"]')?.dataset.name ?? sides.mine.user.name;
  return { me, partner: sides.theirs.user.name, date: shortDate(d.created ?? ""), tradeId: d.id, give: side(sides.mine.userAssets, sides.mine.robux ?? 0, false), get: side(sides.theirs.userAssets, sides.theirs.robux ?? 0, true) };
}
const loadImg = (src: string | null) => new Promise<HTMLImageElement | null>((done) => {
  if (!src) return done(null);
  const img = new Image();
  const t = setTimeout(() => done(null), 5000);
  img.crossOrigin = "anonymous";
  img.onload = () => { clearTimeout(t); done(img); };
  img.onerror = () => { clearTimeout(t); done(null); };
  img.src = src;
});
async function drawProof(p: Proof, assets: { give: TradeAsset[]; get: TradeAsset[] }): Promise<Blob | null> {
  const rows = Math.max(p.give.items.length, p.get.items.length, 1), W = 960, top = 110, step = 72, H = top + rows * step + 150;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#121215"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#e2231a"; g.fillRect(0, 0, W, 6);
  const text = (t: string, x: number, y: number, size = 18, color = "#f7f7f8", bold = false) => { g.fillStyle = color; g.font = `${bold ? "700 " : ""}${size}px "Builder Sans",Arial,sans-serif`; g.fillText(t, x, y, 370); };
  text("Completed trade", 30, 48, 28, "#f7f7f8", true);
  text(`Trade #${p.tradeId}${p.date ? ` · sent ${p.date}` : ""}`, 30, 76, 16, "#bcbec8");
  const images = await Promise.all((["give", "get"] as const).map((k) => Promise.all(assets[k].map((a) => thumb("assets", a.assetId).then(loadImg)))));
  (["give", "get"] as const).forEach((k, i) => {
    const x = 30 + i * 480, side = p[k];
    text(k === "give" ? `${p.me} gave` : `${p.partner} gave`, x, top, 18, "#bcbec8", true);
    side.items.forEach((it, n) => {
      const y = top + 16 + n * step, img = images[i][n];
      g.fillStyle = "#272930"; g.fillRect(x, y, 60, 60);
      if (img) g.drawImage(img, x, y, 60, 60);
      text(it.name + (it.serial ? ` #${it.serial}` : ""), x + 72, y + 26, 16);
      text(it.value ? R(it.value) : "no price", x + 72, y + 48, 15, "#bcbec8");
    });
    const y = top + 16 + rows * step + 24;
    if (side.robux) text(`+ ${R(side.robux)} Robux`, x, y, 17);
    text(`Total ${R(side.total)}`, x, y + 30, 22, "#f7f7f8", true);
  });
  text("Made on this device with ROXTRA from Roblox's trade record. Totals: Rolimons Value, else RAP.", 30, H - 20, 13, "#8a8d99");
  return new Promise((done) => c.toBlob(done, "image/png"));
}
async function saveProof(d: TradeDetail, say: (t: string) => void) {
  const myId = await viewerId();
  if (!myId) return say("Log in to Roblox first.");
  if (d.status && d.status !== "Completed") return say("Only completed trades can be made into a proof picture.");
  say("Drawing…");
  const p = await proofData(d, myId), sides = sidesOf(d, myId);
  if (!p || !sides) return say("Could not read this trade.");
  const blob = await drawProof(p, { give: sides.mine.userAssets, get: sides.theirs.userAssets });
  if (!blob) return say("Could not draw the picture.");
  const url = URL.createObjectURL(blob), a = h("a", { href: url, download: proofFileName(p) });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  say("Saved.");
}

/** The completed trade that is open on Roblox's page: matched by partner and items against the Completed list (only on click). */
async function openTrade(sides: { give: Element; get: Element }): Promise<TradeDetail | null> {
  const myId = await viewerId();
  if (!myId) return null;
  const give = readOffer(sides.give), get = readOffer(sides.get);
  const ids = (o: Offer) => o.cards.map((c) => c.assetId ?? 0);
  const partner = /trade with\s+@?([^\n]{1,40})/i.exec(document.querySelector("#content")?.textContent ?? "")?.[1]?.trim().toLowerCase() ?? "";
  const page = await getTrades("Completed");
  const near = page.data.filter((t) => !partner || [t.user.name, t.user.displayName].some((n) => n && partner.startsWith(n.toLowerCase())));
  for (const t of (near.length ? near : page.data).slice(0, 5)) {
    const d = await getDetail(t.id).catch(() => null), sd = d && sidesOf(d, myId);
    if (sd && sameItems(ids(give), ids(get), sd.mine.userAssets.map((a) => a.assetId), sd.theirs.userAssets.map((a) => a.assetId))) return d!;
  }
  return null;
}
function proofButton(fetchDetail: () => Promise<TradeDetail | null>) {
  const msg = h("span", { class: "rx-rvt-msg", role: "status" });
  const say = (t: string) => { msg.textContent = t; };
  const btn = h("button", { type: "button", class: "rx-rvt-proof", onclick: async (e: Event) => {
    if (!e.isTrusted) return;
    btn.disabled = true; say("Reading the trade…");
    try {
      const d = await fetchDetail();
      if (d) await saveProof(d, say); else say("Only completed trades can be made into a proof picture.");
    } catch { say("Roblox did not answer. Try again."); }
    finally { btn.disabled = false; }
  } }, "Save proof picture");
  return h("div", { class: "rx-rvt-proofrow" }, btn, msg);
}
function watchDetail() {
  const root = document.querySelector("#content") ?? document.body;
  let t = 0;
  const run = () => {
    const sides = sideBoxes(root);
    const tab = [...root.querySelectorAll('[role="tab"][aria-selected="true"],li.active>a,.rbx-tab.active')].map((e) => tabType(e.textContent ?? "")).find(Boolean);
    const have = root.querySelector(".rx-rvt-proofrow");
    if (!sides || !sides.give.querySelector("a[href*='/catalog/'],a[href*='/bundles/'],[class*='icon-robux']") || (tab && tab !== "Completed")) { have?.remove(); return; }
    if (have) return;
    let pair: Element | null = sides.give;
    while (pair && !pair.contains(sides.get)) pair = pair.parentElement;
    if (pair && pair !== root && pair !== document.body) pair.append(proofButton(() => openTrade(sideBoxes(root)!)));
  };
  new MutationObserver(() => { clearTimeout(t); t = window.setTimeout(run, 400); }).observe(root, { childList: true, subtree: true });
  run();
}

// ── hover card of a trade row ────────────────────────────────────────────────
/** A trade row under the pointer: a Trade insights row, or the row of Roblox's list that holds ROXTRA's W/L chip. */
function rowUnder(target: Element): { row: Element; id: number } | null {
  if (target.closest(".rx-rvt-card")) return null;
  const own = target.closest("#rx-trades .rx-t[data-trade]");
  if (own) return { row: own, id: Number(own.getAttribute("data-trade")) };
  let el: Element | null = target;
  for (let i = 0; el && i < 6 && el !== document.body; i++, el = el.parentElement) {
    const chips = el.querySelectorAll('[data-rx-tn="chip"][data-trade]');
    if (chips.length > 1) return null;
    if (chips.length === 1) return el.getBoundingClientRect().height < 200 ? { row: el, id: Number(chips[0].getAttribute("data-trade")) } : null;
  }
  return null;
}
function cardBody(d: TradeDetail, myId: number): HTMLElement[] {
  const sides = sidesOf(d, myId);
  if (!sides) return [h("div", null, "Could not read this trade.")];
  const sum = (assets: TradeAsset[], robux: number, receiving: boolean) => sideSum(assets.map((a) => itemInfo(rol.get(a.assetId), a.recentAveragePrice)), robux, receiving && afterTax());
  const gave = sum(sides.mine.userAssets, sides.mine.robux ?? 0, false), got = sum(sides.theirs.userAssets, sides.theirs.robux ?? 0, true);
  const o = outcome(gave, got, basis(), band()), u = sides.theirs.user;
  const out: HTMLElement[] = [];
  if (on("trades.preview")) {
    out.push(h("div", { class: "rx-rvt-head" }, h("span", null, u.displayName || u.name),
      h("span", { class: o.verdict === "win" ? "rx-rvt-win" : o.verdict === "loss" ? "rx-rvt-loss" : "" }, o.verdict === "unknown" ? "Incomplete prices" : signed(o.diff, o.pct))));
    for (const [title, assets, robux, total] of [["You give", sides.mine.userAssets, sides.mine.robux, o.gave], ["You get", sides.theirs.userAssets, sides.theirs.robux, o.got]] as const) {
      out.push(h("h4", null, `${title} · ${R(total)}${robux ? ` (includes ${R(robux)} Robux)` : ""}`));
      for (const a of assets) {
        const img = h("img", { alt: "", width: "36", height: "36" });
        void thumb("assets", a.assetId).then((src) => { if (src) img.src = src; });
        const v = itemWorth(rol.get(a.assetId), a.recentAveragePrice).amount;
        out.push(h("div", { class: "rx-rvt-it" }, img, h("span", { title: a.name }, a.name || `Item ${a.assetId}`), h("b", null, v ? R(v) : "?")));
      }
    }
  }
  if (on("trades.quick")) {
    const copy = h("button", { type: "button", onclick: () => { void navigator.clipboard.writeText(String(d.id)).then(() => { copy.textContent = "Copied"; }, () => { copy.textContent = "Could not copy"; }); } }, "Copy trade ID");
    const link = (href: string, label: string) => h("a", { href, target: "_blank", rel: "noopener noreferrer" }, label);
    out.push(h("div", { class: "rx-rvt-acts" }, link(`/users/${u.id}/profile`, "Profile"), link(`/users/${u.id}/trade`, "New trade"), link(rolimonsPlayerLink(u.id), "Rolimons"), copy));
  }
  if (on("trades.proof") && d.status === "Completed") out.push(proofButton(async () => d));
  return out;
}
function hoverCards() {
  let card: HTMLElement | null = null, current: Element | null = null, open = 0, close = 0, seq = 0;
  const hide = () => { seq++; clearTimeout(open); card?.remove(); card = null; current = null; };
  const later = () => { clearTimeout(close); close = window.setTimeout(hide, 250); };
  document.addEventListener("mouseover", (e) => {
    const t = e.target as Element;
    if (card?.contains(t)) { clearTimeout(close); return; }
    const hit = rowUnder(t);
    if (!hit || !hit.id) { if (card || current) later(); current = null; clearTimeout(open); return; }
    clearTimeout(close);
    if (hit.row === current) return;
    hide(); current = hit.row;
    const mine = seq;
    open = window.setTimeout(async () => {
      const [d, myId] = await Promise.all([getDetail(hit.id).catch(() => null), viewerId()]);
      if (mine !== seq || !d || !myId) return;
      await prices((d.offers ?? []).flatMap((o) => (o.userAssets ?? []).map((a) => a.assetId)));
      if (mine !== seq || !hit.row.isConnected) return;
      const kids = cardBody(d, myId);
      if (!kids.length) return;
      card = h("div", { class: "rx-rvt-card", role: "tooltip" }, ...kids);
      card.addEventListener("mouseleave", later);
      document.body.append(card);
      const r = hit.row.getBoundingClientRect(), w = card.offsetWidth, hgt = card.offsetHeight;
      card.style.left = `${r.right + 8 + w <= innerWidth ? r.right + 8 : Math.max(8, r.left - w - 8)}px`;
      card.style.top = `${Math.max(8, Math.min(r.top, innerHeight - hgt - 8))}px`;
    }, 350);
  });
  addEventListener("scroll", (e) => { if (card && !card.contains(e.target as Node)) hide(); }, { capture: true, passive: true });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
}

const PATH = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(trades|plus|users\/\d+\/trade|users\/\d+\/profile|games\/\d+)(?:\/|$)/i;
async function main() {
  const where = PATH.exec(location.pathname)?.[1]?.toLowerCase();
  if (!where) return;
  s = await loadSettings();
  if (where === "trades" || where.endsWith("/trade")) {
    injectStyle("rx-rvt", CSS);
    if (on("trades.confirm")) watchConfirm();
  }
  if (where === "trades") {
    const preview = on("trades.insights") && (on("trades.preview") || on("trades.quick"));
    if (preview) hoverCards();
    if (on("trades.proof")) watchDetail();
  }
  void startPlus(where, s);
}
void main();
