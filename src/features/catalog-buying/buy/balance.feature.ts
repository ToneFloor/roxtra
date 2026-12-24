// "Balance after" in Roblox's own purchase dialog. It only reads: it never touches the Confirm button. Loaded when the pointer first
// reaches a button.
import { h, type Ctx, type Feature, type Start } from "../../../core";
import { back } from "../../../core/again";
import { read, viewer } from "../../../core/net";
import { enter, mask, pageCss } from "../../../ui";
import { plusTier } from "../../trades-money/public";
import { describePurchase, dialogPlusQuote, looksLikeBuyButton, parseCurrency, parseRobuxText } from "./plus-line";
import { texts } from "./texts";

const BUTTON = "button,[role=button],input[type=button],a[class*=btn],a[class*=Button]";
export const feature: Feature = { on: "buy.balanceAfter", pages: ["item", "bundle", "game", "pass", "home", "charts"], when: { hover: BUTTON } };

const DIALOG = ".unified-purchase-dialog-content,.foundation-web-dialog-content,.modal-dialog .modal-content,#simplemodal-container .modal-content";
const BUY = '.PurchaseButton,.rbx-gear-passes-purchase,.btn-buy-md,[data-testid="buy-button"],[data-product-id]';
const PLUS = '.icon-regular-roblox-plus,[class*="roblox-plus"]';
const resold = (t: string) => /best\s+price|resellers?|resale/i.test(t);

const CSS = `.rx-after{margin-top:6px;width:100%;color:var(--rx-text);font:400 13px/18px var(--rx-font);font-variant-numeric:tabular-nums}
.rx-after-main{font-weight:600}.rx-after.rx-warn .rx-after-main{color:var(--rx-neg)}
.rx-after-plus{margin-top:2px;font-size:12px;color:var(--rx-text-muted)}`;

const HEADING = "#rbx-unified-purchase-heading", NEWER = ".unified-purchase-dialog-content,.foundation-web-dialog-content", PICTURE = ".unified-modal-thumbnail-container";
const AMOUNT = `.text-robux,.text-robux-lg,${PICTURE} + * .icon-regular-robux + span`; // the last one: the price beside the picture, before the saving and the sums
const CONFIRM = '[data-testid="purchase-confirm-button"],.modal-button.btn-primary-md,#confirm-btn,.modal-footer .btn-primary-md';
const NOT_THE_PRICE = 's,del,.line-through,[style*="line-through"],.rx-after';
const exact = (a: Element | null | undefined) => (a ? parseRobuxText(texts(a, (part) => part.matches(NOT_THE_PRICE))) : null); // a struck price can stand inside the amount
/** The price, the balance when the heading says it exactly, and where our line goes. null: not a purchase, or a price we can't be sure of. */
export function readDialog(dlg: HTMLElement): { price: number; balance: number | null; host: Element } | null {
  const heading = dlg.querySelector(HEADING);
  if (!heading && !dlg.matches(NEWER) && !dlg.querySelector(CONFIRM)) return null;
  const amount = [...dlg.querySelectorAll(AMOUNT)].find((a) => !heading?.contains(a) && !a.closest(NOT_THE_PRICE) && exact(a) !== null), price = exact(amount);
  if (!amount || price === null) return null;
  const balance = exact(heading?.querySelector(AMOUNT)); // the first amount or none: a second one may be something else
  const from = amount.closest(CONFIRM) ?? amount; // never inside Confirm
  const inside = (el: Element | null | undefined): Element | null => (el && el !== heading && dlg.contains(el) && !el.matches(CONFIRM) ? el : null);
  const host = inside(dlg.querySelector(PICTURE)?.nextElementSibling) ?? inside(from.closest(".min-w-0,.modal-body,.modal-message")) ?? inside(from.parentElement?.parentElement) ?? dlg;
  return { price, balance, host };
}
const balanceNow = async (ctx: Ctx, maxAge: number): Promise<number | null> => {
  const uid = await viewer();
  return uid ? read(ctx, `https://economy.roblox.com/v1/users/${uid}/currency`, { parse: parseCurrency, maxAge, private: true, retry: false }).catch(() => null) : null;
};

/** Keeps the line right for as long as the dialog is there. `asked`: when Buy was pressed. A balance from before that may be from before another purchase. */
function follow(ctx: Ctx, dlg: HTMLElement, resale: () => boolean, asked: () => number): () => void {
  let turn = 0, frame = 0, lost = 0, late = () => {};
  const line = () => dlg.querySelector<HTMLElement>(".rx-after");
  const draw = async () => {
    const now = ++turn, r = readDialog(dlg);
    late();
    if (!r || r.balance === null && line()?.dataset["price"] !== String(r.price)) line()?.remove(); // never an old number next to a new price
    if (!r) return;
    const text = (dlg.textContent ?? "").replace(line()?.textContent || "\0", ""), done = !!dlg.querySelector(PLUS) || /\bplus\b/i.test(text);
    const balance = r.balance ?? await balanceNow(ctx, Math.min(5000, Date.now() - asked())); // the heading is exact and free, unless it says "1.2K"
    const tier = balance !== null && ctx.get("buy.plusPrice") && !done ? await plusTier(ctx).catch(() => null) : null;
    if (now !== turn || ctx.signal.aborted || !dlg.isConnected) return;
    if (balance === null) {
      line()?.remove();
      if (!viewer()) return;
      if (++lost < 4) { late = ctx.after(5000, () => void draw()); return; }
      const off = new AbortController(); late = () => off.abort();
      return back(() => { lost = 0; void draw(); }, off.signal);
    }
    lost = 0;
    const d = describePurchase({ balance, price: r.price, plus: dialogPlusQuote({ price: r.price, tier, resale: resale() || resold(text), alreadyDiscounted: done }) });
    const key = `${d.text}|${d.plusText ?? ""}`, old = line();
    if (old?.dataset["key"] === key) return;
    const box = old ?? h("div", { class: "rx-after", role: "status" });
    Object.assign(box.dataset, { key, price: r.price });
    box.classList.toggle("rx-warn", d.warn);
    const main = mask(h("div", { class: "rx-after-main" }, d.text), "robux");
    box.replaceChildren(main, ...(d.plusText ? [mask(h("div", { class: "rx-after-plus" }, d.plusText), "robux")] : []));
    if (!old) r.host.append(box);
    void enter(old ? main : box, { from: "fade" });
  };
  const seen = new MutationObserver(() => { frame ||= requestAnimationFrame(() => { frame = 0; void draw(); }); });
  seen.observe(dlg, { childList: true, subtree: true, characterData: true });
  void draw();
  return () => { turn++; late(); seen.disconnect(); cancelAnimationFrame(frame); line()?.remove(); };
}

export const start: Start = (ctx) => {
  pageCss(CSS);
  const here = new Map<HTMLElement, (() => void) | null>(); // every dialog in the page, and the way to stop following it
  let asked = 0, resale = false;
  const open = (dlg: HTMLElement) => { if (!here.get(dlg)) here.set(dlg, follow(ctx, dlg, () => resale, () => asked)); };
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
    if (Date.now() - asked < 30_000) open(dlg); // on a slow line Roblox takes a while. A press on any other button has ended this
    return () => { here.get(dlg)?.(); here.delete(dlg); };
  });
  ctx.watch(["buy.plusPrice", "plus.tier", "plus.showFor"], () => { for (const [dlg, stop] of here) if (stop) { stop(); here.set(dlg, null); open(dlg); } });
};
