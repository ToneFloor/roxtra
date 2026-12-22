// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-87.js (fresh re-read of the offer before sending, one idempotency key per line, no resend on an unclear answer, ~600-700)
// Quick buy on Marketplace cards (lazy module content/quickbuy-ui.js, imported by quickBuyGate.ts on the first card hover).
// Roblox's card shows its own "Add" (add to cart) button over the picture while the pointer is on the card
// (`.item-card-thumb-container > .add-to-cart-btn-container > button.add-to-cart`, React, hover only). ROXTRA puts a Buy button
// next to it in the same box and relabels Roblox's button "Add to cart" (CSS only: Roblox's button, handler and cart are untouched).
// When Roblox shows no cart button, the Buy button gets a box of its own with the same geometry.
// Buying: click -> fresh details + owned + balance (3 GETs) -> ROXTRA confirm (name, picture, exact price, Plus estimate, balance
// after) -> only a real (isTrusted) click on Buy in that dialog -> the signed-in account is checked again -> ONE purchase request
// with one idempotency key. Limiteds and anything Roblox sells only in experiences open the item page instead. No retries of a
// purchase after an unclear answer. One flow at a time per tab (no double submits).
// Cost: nothing until a card is hovered; then one childList observer on that card's picture box (no subtree), removed on leave.
import { closeAnimated, h, injectStyle } from "../shared/dom";
import { ApiError, rbx } from "../shared/api";
import { confirmDialog } from "../shared/confirm";
import { dockLater } from "../shared/inpage";
import { freshViewerId, hasPlus, viewerId } from "../shared/session";
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { cardItem } from "../shared/itemextras";
import { needsPlusLookup, resolveTier, type ShowFor, type TierSetting } from "../shared/plus";
import { dialogPlusQuote, parseCurrency } from "../shared/buyhelpers";
import * as Q from "../shared/quickbuy";
import { lastPaid, OWNED_UNREAD, payOnce, settled, whyNot } from "../shared/payOnce";

const NATIVE = ".add-to-cart-btn-container";
const CSS = `
${NATIVE}[data-rx-qb]{display:flex!important;flex-wrap:wrap;gap:6px;box-sizing:border-box;z-index:3}
${NATIVE}[data-rx-qb]>button{flex:1 1 auto;min-width:0;width:auto!important;height:28px!important;min-height:28px!important;margin:0!important;padding:0 10px!important;font:700 12px/1 var(--rx-font)!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:inline-flex!important;align-items:center;justify-content:center;border-radius:var(--rx-r2)!important}
${NATIVE}[data-rx-qb]>button.add-to-cart{background:var(--rx-surface-0)!important;color:var(--rx-text-strong)!important;border:1px solid var(--rx-line-strong)!important;box-shadow:none!important}
${NATIVE}[data-rx-qb]>button.add-to-cart:hover{background:color-mix(in srgb,var(--rx-text-strong) 8%,var(--rx-surface-0))!important}
${NATIVE}[data-rx-qb-en]>button.add-to-cart{font-size:0!important}
${NATIVE}[data-rx-qb-en]>button.add-to-cart::after{content:"Add to cart";font:700 12px/1 var(--rx-font)}
.rx-qb-own{position:absolute;left:0;bottom:0;width:100%;padding:8px}
${NATIVE}>.rx-qb-buy{flex:1 1 52px!important;background:var(--rx-primary)!important;color:var(--rx-on-primary)!important;border:1px solid transparent!important;cursor:pointer}
${NATIVE}>.rx-qb-buy:hover{filter:brightness(1.12)}
${NATIVE}>.rx-qb-buy:disabled{opacity:.7;cursor:default;filter:none}
${NATIVE}>.rx-qb-buy[data-done]{background:var(--rx-surface-0)!important;color:var(--rx-pos)!important;border-color:var(--rx-line-strong)!important;opacity:1}
.rx-qb-sum{display:flex;gap:12px;align-items:center;margin:0 0 12px}
.rx-qb-img{flex:none;width:72px;height:72px;border-radius:var(--rx-r2);background:var(--rx-surface-3);object-fit:contain}
.rx-qb-name{font-weight:700;color:var(--rx-text-strong);overflow-wrap:anywhere}
.rx-qb-by{color:var(--rx-text-muted);font-size:13px}
.rx-qb-rows{display:grid;grid-template-columns:auto 1fr;gap:6px 16px;margin:0;padding:10px 12px;border-radius:var(--rx-r2);background:var(--rx-surface-2);box-shadow:inset 0 0 0 1px var(--rx-line)}
.rx-qb-rows dt{color:var(--rx-text-muted)}
.rx-qb-rows dd{margin:0;text-align:right;font-weight:600;color:var(--rx-text-strong);font-variant-numeric:tabular-nums}
.rx-qb-rows .rx-qb-short{color:var(--rx-neg)}
.rx-qb-note{margin:8px 0 0;font-size:12px;color:var(--rx-text-muted)}
.rx-qb-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:100003;max-width:min(520px,calc(100% - 32px));padding:10px 14px;border-radius:var(--rx-r2);background:var(--rx-surface-1);color:var(--rx-text-strong);box-shadow:var(--rx-shadow-2);border:1px solid var(--rx-line);font:600 13px/1.4 var(--rx-font);animation:rx-toast-in var(--rx-dur-2) var(--rx-ease) both}
.rx-qb-toast.rx-qb-bad{border-color:var(--rx-neg);color:var(--rx-neg)}
`;

type Cur = { card: HTMLElement; thumb: HTMLElement; ref: { type: Q.Kind; id: number }; mo: MutationObserver; ac: AbortController; own: HTMLElement | null; t: number };
let cur: Cur | null = null;
let busy = false; // one purchase flow per tab: a second click while a dialog or request is open does nothing
const done = new Map<string, string>(); // "Asset:1" -> label after a finished purchase in this tab ("Owned")

function toast(text: string, bad = false): void {
  const el = h("div", { class: `rx-qb-toast${bad ? " rx-qb-bad" : ""}`, role: bad ? "alert" : "status" }, text);
  dockLater(el, "center"); // clear of Roblox's chat and other ROXTRA floaters (dock.ts)
  setTimeout(() => closeAnimated(el, { remove: true }), bad ? 7000 : 4500);
}

const keyOf = (r: { type: Q.Kind; id: number }) => `${r.type}:${r.id}`;

function buyButton(c: Cur): HTMLButtonElement | null {
  const priceText = c.card.querySelector(".item-card-price .text-robux-tile, .item-card-price")?.textContent ?? "";
  const label = Q.cardLabel(priceText, !!c.thumb.querySelector(".restriction-icon"));
  if (!label) return null;
  const k = keyOf(c.ref);
  const b = h("button", { type: "button", class: "rx-qb-buy", "data-rx-key": k,
    title: label === "View" ? "Limited: open the item page to buy" : `${label} without opening the item page (asks first)` }, done.get(k) ?? label);
  if (done.has(k)) { b.disabled = true; b.dataset.done = "1"; }
  const ref = c.ref, card = c.card;
  b.addEventListener("click", (e) => {
    e.preventDefault(); e.stopPropagation(); // the button sits inside the card's link: never navigate, never reach Roblox's handlers
    if (!e.isTrusted || busy || b.disabled) return;
    if (label === "View") { location.assign(Q.itemPath(ref.type, ref.id)); return; }
    void flow(ref, card);
  });
  for (const t of ["pointerdown", "mousedown", "keydown"]) b.addEventListener(t, (e) => e.stopPropagation()); // no drag/press styling on the card link
  return b;
}

function place(): void {
  const c = cur;
  if (!c || !c.card.isConnected) return stop();
  const native = c.thumb.querySelector<HTMLElement>(`:scope > ${NATIVE}:not(.rx-qb-own)`);
  if (native && c.own) { c.own.remove(); c.own = null; }
  const host = native ?? c.own;
  if (!host || host.querySelector(":scope > .rx-qb-buy")) return;
  const b = buyButton(c);
  if (!b) return;
  host.setAttribute("data-rx-qb", "");
  const add = host.querySelector<HTMLElement>(":scope > button.add-to-cart");
  if (add && /^\s*add\s*$/i.test(add.textContent ?? "")) host.setAttribute("data-rx-qb-en", ""); // English "Add" -> "Add to cart"
  host.prepend(b); // Buy first, then Roblox's own button
}

export function stop(): void {
  const c = cur;
  if (!c) return;
  cur = null;
  c.mo.disconnect(); c.ac.abort(); clearTimeout(c.t);
  c.own?.remove();
  // Roblox removes its own box on leave; if it stays (keyboard), take our button out of it
  for (const b of c.thumb.querySelectorAll(`:scope > ${NATIVE} > .rx-qb-buy`)) b.remove();
}

let enabled = true; // the gate only listens when the setting was on at page load; turning it off later is handled here
const onSettings = (s: Settings) => { enabled = s["catalog.quickBuy"] !== false; if (!enabled) stop(); };
void loadSettings().then(onSettings);
watchSettings(onSettings);

/** Called by the gate for every hover/focus inside a Marketplace card (repeat calls for the same card are free). */
export function show(card: HTMLElement): void {
  if (!enabled || cur?.card === card) return;
  stop();
  const thumb = card.querySelector<HTMLElement>(".item-card-thumb-container");
  const ref = cardItem(card.querySelector('a[href*="/catalog/"], a[href*="/bundles/"]')?.getAttribute("href"));
  if (!thumb || !ref) return;
  injectStyle("rx-qb-style", CSS);
  const ac = new AbortController();
  const c: Cur = { card, thumb, ref, ac, own: null, t: 0, mo: new MutationObserver(place) };
  cur = c;
  c.mo.observe(thumb, { childList: true }); // Roblox (re)mounts its cart box as a direct child of the picture box
  const leave = (e: Event) => {
    const to = (e as PointerEvent | FocusEvent).relatedTarget as Node | null;
    if (to && card.contains(to)) return;
    // focus is lost when Roblox swaps its Add box for the Remove box (or ours goes): the pointer is still on the card
    if (e.type === "focusout" && card.matches(":hover")) return;
    if (cur === c) stop();
  };
  card.addEventListener("pointerleave", leave, { signal: ac.signal });
  card.addEventListener("focusout", leave, { signal: ac.signal });
  place();
  // no cart box from Roblox (cart off for this item or account, or keyboard focus): our own box, same place and size
  c.t = window.setTimeout(() => {
    if (cur !== c || c.thumb.querySelector(`:scope > ${NATIVE}`)) return;
    c.own = h("div", { class: "add-to-cart-btn-container rx-qb-own" });
    c.thumb.append(c.own);
    place();
    if (!c.own.firstChild) { c.own.remove(); c.own = null; }
  }, 350);
}

function setButtons(k: string, text: string | null, disabled: boolean, finished = false): void {
  for (const b of document.querySelectorAll<HTMLButtonElement>(`.rx-qb-buy[data-rx-key="${k}"]`)) {
    if (text) b.textContent = text;
    b.disabled = disabled;
    if (finished) b.dataset.done = "1";
    b.setAttribute("aria-busy", String(disabled && !finished));
  }
}

async function plusQuote(price: number) {
  const s = await loadSettings();
  if (s["buy.plusPrice"] === false) return null;
  const setting = (["auto", "off", "10", "20"].includes(String(s["plus.tier"])) ? String(s["plus.tier"]) : "auto") as TierSetting;
  if (setting === "off") return null;
  const showFor: ShowFor = s["plus.showFor"] === "always" ? "always" : "member";
  const member = needsPlusLookup(setting, showFor) ? await hasPlus().catch(() => null) : null;
  return dialogPlusQuote({ price, tier: resolveTier({ setting, hasPlus: member, showFor, detected: null }), resale: false, alreadyDiscounted: false });
}

const cardImage = (card: HTMLElement): string | null => {
  const src = card.querySelector<HTMLImageElement>(".item-card-thumb-container img")?.src ?? "";
  return /^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//i.test(src) ? src : null;
};

function body(o: Q.Offer, img: string | null, sm: Q.Summary): Node[] {
  const rows: Node[] = [h("dt", null, "Price"), h("dd", null, sm.price)];
  if (sm.plus) rows.push(h("dt", null, "With Plus"), h("dd", null, sm.plus.replace(/ with Plus.*/, "")));
  rows.push(h("dt", null, "Your balance"), h("dd", null, sm.balance));
  rows.push(sm.after !== null ? h("dt", null, "Balance after") : h("dt", null, "You need"),
    sm.after !== null ? h("dd", null, sm.after) : h("dd", { class: "rx-qb-short" }, `R$ ${sm.short.toLocaleString("en-US")} more`));
  return ([
    h("div", { class: "rx-qb-sum" },
      img ? h("img", { class: "rx-qb-img", src: img, alt: "" }) : h("div", { class: "rx-qb-img" }),
      h("div", null, h("div", { class: "rx-qb-name" }, o.name), o.sellerName ? h("div", { class: "rx-qb-by" }, `By ${o.sellerName}`) : null)),
    h("dl", { class: "rx-qb-rows" }, rows),
    sm.plus ? h("p", { class: "rx-qb-note" }, `Plus: ${sm.plus}. The purchase is sent at the full price above; Roblox refuses it if the price it charges differs.`) : null,
  ] as (HTMLElement | null)[]).filter((n): n is HTMLElement => !!n);
}

async function flow(ref: { type: Q.Kind; id: number }, card: HTMLElement): Promise<void> {
  if (busy) return;
  busy = true;
  const k = keyOf(ref);
  const label = card.querySelector(".rx-qb-buy")?.textContent ?? "Buy";
  setButtons(k, "…", true);
  let finishedLabel: string | null = null;
  try {
    const uid = await viewerId();
    if (!uid) { toast("Log in to Roblox to buy.", true); return; }
    // fresh look-ups (ttl 0): never a cached price or owner state
    const readAt = Date.now();
    const [det, owned, cash, last] = await Promise.all([
      rbx<unknown>(Q.detailsUrl(ref.type, ref.id), { ttl: 0, fresh: true, retry429: false }).catch(() => null),
      rbx<unknown>(Q.ownedUrl(uid, ref.type, ref.id), { ttl: 0, fresh: true, retry429: false }).catch(() => null),
      rbx<unknown>(`https://economy.roblox.com/v1/users/${uid}/currency`, { ttl: 0, fresh: true, retry429: false, private: true }).catch(() => null),
      lastPaid(uid, k),
    ]);
    const res = ref.type === "Bundle" ? Q.offerFromBundle(det) : Q.offerFromAsset(det);
    if (!res.ok) {
      if (res.reason === "limited") { toast(`${res.name ?? "This item"} is a Limited: opening its item page to buy from there.`); location.assign(Q.itemPath(ref.type, ref.id)); return; }
      if (res.reason === "offsale") { toast(`${res.name ?? "This item"} is off sale.`, true); finishedLabel = "Off sale"; return; }
      if (res.reason === "experiences") { toast(`${res.name ?? "This item"} is only sold inside experiences. Open its item page to see where.`, true); return; }
      toast("Roblox did not return this item's price. Nothing was bought; try its item page.", true);
      return;
    }
    const o = res.offer;
    if (owned === true) { toast(`You already own ${o.name}.`); finishedLabel = "Owned"; return; }
    if (owned !== false) { toast(OWNED_UNREAD, true); return; }
    if (last && !settled(last, readAt)) { toast(whyNot(last), true); return; }
    const balance = parseCurrency(cash);
    if (balance === null) { toast("Could not read your Robux balance. Nothing was bought.", true); return; }
    const sm = Q.summary({ price: o.price, balance, plus: o.price > 0 ? await plusQuote(o.price) : null });
    const img = cardImage(card);
    if (sm.after === null) {
      const go = await confirmDialog({ title: "Not enough Robux", body: body(o, img, sm), confirm: "Get Robux", cancel: "Close" });
      if (go) location.assign("/upgrades/robux");
      return;
    }
    const yes = await confirmDialog({
      title: o.price === 0 ? `Get ${o.kind === "Bundle" ? "bundle" : "item"}?` : `Buy ${o.kind === "Bundle" ? "bundle" : "item"}?`,
      body: body(o, img, sm), confirm: o.price === 0 ? "Get for free" : `Buy for ${sm.price}`, cancel: "Cancel",
    });
    if (!yes) return;
    // the account may have been switched in another tab while the dialog was open
    if (await freshViewerId() !== uid) { toast("Your Roblox account changed. Nothing was bought.", true); return; }
    const req = Q.purchaseRequest(o, uid, crypto.randomUUID());
    let switched = false;
    const out = await payOnce(uid, k, readAt, async () => {
      try { return { status: 200, body: await rbx<unknown>(req.url, { method: "POST", body: req.body, ttl: 0, fresh: true, retry429: false, expectedViewer: uid }) }; }
      catch (e) { switched = e instanceof ApiError && e.message === "Account changed"; return e instanceof ApiError ? { status: switched ? 401 : e.status, body: e.body } : { status: 0, body: null }; }
    });
    if (switched) { toast("Your Roblox account changed. Nothing was bought.", true); return; }
    if (out.kind === "bought") {
      finishedLabel = "Owned";
      toast(o.price === 0 ? `Got ${o.name}.${out.pending ? " Roblox is still finishing it." : ""}` : `Bought ${o.name} for ${sm.price}.${out.pending ? " Roblox is still finishing it." : ""}`);
      window.dispatchEvent(new CustomEvent("navigation-update-user-currency")); // Roblox's own top bar re-reads the balance
    } else {
      if (out.kind === "refused" && out.owned) finishedLabel = "Owned";
      toast(out.message, true);
      if (out.kind === "refused" && out.openPage) setTimeout(() => location.assign(Q.itemPath(ref.type, ref.id)), 1500);
    }
  } catch {
    toast("Something went wrong before anything was sent. Nothing was bought.", true);
  } finally {
    busy = false;
    if (finishedLabel) { done.set(k, finishedLabel); setButtons(k, finishedLabel, true, true); }
    else setButtons(k, label === "…" ? "Buy" : label, false);
  }
}
