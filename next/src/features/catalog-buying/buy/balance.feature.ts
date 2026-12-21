// "Balance after" in Roblox's own purchase dialog. It only reads: it never touches the Confirm button. Loaded when the pointer first
// reaches a button.
import { h, type Ctx, type Feature, type Start } from "../../../core";
import { read, viewer } from "../../../core/net";
import { enter, mask, pageCss } from "../../../ui";
import { plusTier } from "../../trades-money/public";
import { describePurchase, dialogPlusQuote, looksLikeBuyButton, parseCurrency, parseRobuxText } from "./plus-line";

const BUTTON = "button,[role=button],input[type=button],a[class*=btn],a[class*=Button]";
export const feature: Feature = { on: "buy.balanceAfter", pages: ["item", "bundle", "game", "pass", "home", "charts"], when: { hover: BUTTON } };

// Selectors from RoValra. Not checked signed in: a logged-out browser can't open this dialog.
const DIALOG = ".unified-purchase-dialog-content,.foundation-web-dialog-content,.modal-dialog .modal-content,#simplemodal-container .modal-content";
const HEADING = "#rbx-unified-purchase-heading", PRICE = ".text-robux,.text-robux-lg", STRUCK = '[style*="line-through"],s,del,.line-through';
const CONFIRM = '[data-testid="purchase-confirm-button"],.modal-button.btn-primary-md,#confirm-btn,.modal-footer .btn-primary-md';
const BUY = '.PurchaseButton,.rbx-gear-passes-purchase,.btn-buy-md,[data-testid="buy-button"],[data-product-id]';
const PLUS = '.icon-regular-roblox-plus,[class*="roblox-plus"]';
const resold = (t: string) => /best\s+price|resellers?|resale/i.test(t);

const CSS = `.rx-after{margin-top:6px;width:100%;color:var(--rx-text);font:400 13px/18px var(--rx-font);font-variant-numeric:tabular-nums}
.rx-after-main{font-weight:600}.rx-after.rx-warn .rx-after-main{color:var(--rx-neg)}
.rx-after-plus{margin-top:2px;font-size:12px;color:var(--rx-text-muted)}`;

/** The price Roblox shows, not the balance in the heading and not a struck-through one, and where our line goes. */
function readDialog(dlg: HTMLElement): { price: number; balance: number | null; host: Element } | null {
  const heading = dlg.querySelector(HEADING);
  if (!heading && !dlg.matches(".unified-purchase-dialog-content,.foundation-web-dialog-content") && !dlg.querySelector(CONFIRM)) return null; // another window
  for (const el of dlg.querySelectorAll(PRICE)) {
    if (heading?.contains(el) || el.closest(".rx-after") || el.closest(STRUCK)) continue;
    const price = parseRobuxText(el.textContent);
    if (price === null) continue;
    const host = dlg.querySelector(".unified-modal-thumbnail-container")?.nextElementSibling ?? el.closest(".min-w-0,.modal-body,.modal-message") ?? el.parentElement?.parentElement;
    return host ? { price, balance: parseRobuxText(heading?.querySelector(PRICE)?.textContent), host } : null;
  }
  return null;
}
const balanceNow = async (ctx: Ctx): Promise<number | null> => {
  const uid = await viewer();
  return uid ? read(ctx, `https://economy.roblox.com/v1/users/${uid}/currency`, { parse: parseCurrency, maxAge: 5000, private: true, retry: false }).catch(() => null) : null;
};

/** Keeps the line right for as long as the dialog is there. */
function follow(ctx: Ctx, dlg: HTMLElement, resale: () => boolean): () => void {
  let turn = 0, frame = 0;
  const line = () => dlg.querySelector<HTMLElement>(".rx-after");
  const draw = async () => {
    const now = ++turn, r = readDialog(dlg);
    if (!r) { line()?.remove(); return; }
    const text = (dlg.textContent ?? "").replace(line()?.textContent || "\0", ""), done = !!dlg.querySelector(PLUS) || /\bplus\b/i.test(text);
    const balance = r.balance ?? await balanceNow(ctx); // the heading is exact and free, unless it says "1.2K"
    const tier = balance !== null && ctx.get("buy.plusPrice") && !done ? await plusTier(ctx).catch(() => null) : null;
    if (now !== turn || ctx.signal.aborted || !dlg.isConnected) return;
    if (balance === null) { line()?.remove(); return; } // never an old number next to a new price
    const d = describePurchase({ balance, price: r.price, plus: dialogPlusQuote({ price: r.price, tier, resale: resale() || resold(text), alreadyDiscounted: done }) });
    const key = `${d.text}|${d.plusText ?? ""}`, old = line();
    if (old?.dataset["key"] === key) return;
    const box = old ?? h("div", { class: "rx-after", role: "status" });
    box.dataset["key"] = key;
    box.classList.toggle("rx-warn", d.warn);
    const main = mask(h("div", { class: "rx-after-main" }, d.text), "robux");
    box.replaceChildren(main, ...(d.plusText ? [mask(h("div", { class: "rx-after-plus" }, d.plusText), "robux")] : []));
    if (!old) r.host.append(box);
    void enter(old ? main : box, { from: "fade" });
  };
  const seen = new MutationObserver(() => { frame ||= requestAnimationFrame(() => { frame = 0; void draw(); }); });
  seen.observe(dlg, { childList: true, subtree: true, characterData: true });
  void draw();
  return () => { turn++; seen.disconnect(); cancelAnimationFrame(frame); line()?.remove(); };
}

export const start: Start = (ctx) => {
  pageCss(CSS);
  const here = new Map<HTMLElement, (() => void) | null>(); // every dialog in the page, and the way to stop following it
  let asked = 0, resale = false;
  const open = (dlg: HTMLElement) => { if (!here.get(dlg)) here.set(dlg, follow(ctx, dlg, () => resale)); };
  /** Only after a press on a buy button: other windows show prices too. */
  const press = (el: Element | null) => {
    const btn = el?.closest<HTMLElement>(BUTTON) ?? el?.closest<HTMLElement>(BUY);
    if (!btn || btn.closest(DIALOG)) return;
    if (!btn.matches(BUY) && !looksLikeBuyButton(btn.textContent ?? "")) { asked = 0; return; }
    asked = Date.now();
    resale = resold(btn.closest(".price-row-container,.item-price-container,.store-card,.game-passes-list")?.textContent ?? "");
    for (const dlg of here.keys()) open(dlg); // Roblox may use the same window again
  };
  ctx.on(document, "click", (e) => press(e.target instanceof Element ? e.target : null), { capture: true, passive: true });
  press(ctx.hit); // the click can come before this file does
  ctx.each<HTMLElement>(DIALOG, (dlg) => {
    if (dlg.parentElement?.closest(DIALOG)) return;
    here.set(dlg, null);
    if (Date.now() - asked < 5000) open(dlg);
    return () => { here.get(dlg)?.(); here.delete(dlg); };
  });
  ctx.watch(["buy.plusPrice", "plus.tier", "plus.showFor"], () => { for (const [dlg, stop] of here) if (stop) { stop(); here.set(dlg, null); open(dlg); } });
};
