// Buy on a Marketplace card, next to Roblox's "Add to cart", while the pointer or the focus is on the card. The button sits in Roblox's
// page, so it can start nothing but the check and our confirm, and only for a real press on something visible.
import { h, type Feature, type Start } from "../../../core";
import { enter, icon, pageCss, real } from "../../../ui";
import { iCheck } from "../../../ui/icons";
import { toast } from "../../../ui/toast.shared";
import { bought, CARD, linkOf, PICTURE, signedIn } from "../catalog/cards.shared";
import { cardItem, itemKey } from "../catalog/facts";
import { payments } from "../public";
import { itemPath } from "./offer";
import { purchase, type Said, spent } from "./flow";
import type { Ref } from "./types";
import { cardLabel } from "./words";

export const feature: Feature = { on: "catalog.quickBuy", pages: ["catalog"], when: { hover: CARD } };

const CART = ".add-to-cart-btn-container";
const CSS = `${CART}[data-rx-qb]{display:flex!important;flex-wrap:wrap;gap:6px;box-sizing:border-box;z-index:3}
${PICTURE}:has(>${CART}[data-rx-qb]){isolation:isolate}
${CART}[data-rx-qb]>button{flex:1 1 auto;min-width:0;width:auto!important;height:28px!important;min-height:28px!important;margin:0!important;padding:0 10px!important;font:600 12px/1 var(--rx-font)!important;white-space:nowrap;border-radius:var(--rx-r2)!important}
${CART}[data-rx-qb]>button.add-to-cart{background:var(--rx-surface-0)!important;color:var(--rx-text-strong)!important;border:1px solid var(--rx-line-strong)!important;box-shadow:none!important}
${CART}[data-rx-qb-en]>button.add-to-cart{font-size:0!important}
${CART}[data-rx-qb-en]>button.add-to-cart::after{content:"Add to cart";font:600 12px/1 var(--rx-font)}
.rx-qb-own{position:absolute;left:0;bottom:0;width:100%;padding:8px}
${CART}>.rx-qb-buy.rx-qb-buy{flex:1 1 52px!important;display:inline-flex;align-items:center;justify-content:center;gap:4px;background:var(--rx-primary)!important;color:var(--rx-on-primary)!important;border:0!important;cursor:pointer;transition:opacity var(--rx-dur-1) var(--rx-ease),scale var(--rx-dur-1) var(--rx-ease)}
.rx-qb-buy:hover{opacity:.9}.rx-qb-buy:active{scale:.97}.rx-qb-buy:focus-visible{outline:2px solid var(--rx-focus)!important;outline-offset:2px}
.rx-qb-buy[aria-busy=true]{cursor:default}
${CART}>.rx-qb-buy.rx-qb-buy[data-said]{background:var(--rx-surface-0)!important;color:var(--rx-text-strong)!important;box-shadow:inset 0 0 0 1px var(--rx-line-strong)}
.rx-qb-buy .k-ic{fill:none;stroke:var(--rx-pos);stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
${CART}>.rx-qb-buy.rx-qb-buy[data-said="Not confirmed"]{color:var(--rx-warn)!important}`;

type Now = { ref: Ref; key: string; rest: string };
type Mine = Now & { el: HTMLButtonElement };
/** The item the card shows at this moment. */
function itemAt(inside: Element): Now | null {
  const card = inside.closest<HTMLElement>(CARD), at = cardItem(card && linkOf(card)?.getAttribute("href"));
  const rest = card && at && cardLabel((card.querySelector(".item-card-price .text-robux-tile") ?? card.querySelector(".item-card-price"))?.textContent, !!card.querySelector(`${PICTURE} .restriction-icon`));
  return at && rest ? { ref: { kind: at.type, id: at.id }, key: itemKey(at), rest } : null;
}

export const start: Start = async (ctx) => {
  const me = await signedIn();
  if (!me || ctx.signal.aborted) return;
  pageCss(CSS);
  const buttons = new Set<Mine>(), said = new Map<string, Exclude<Said, null>>(), looks = new Map<string, number>();
  let busy: string | null = null, word: string | null = null; // one purchase at a time in this tab

  const paint = (b: Mine, first = false) => {
    const s = said.get(b.key), text = (busy === b.key ? word : null) ?? s ?? b.rest;
    b.el.title = b.rest === "View" ? "Limited: open the item page to buy" : `${b.rest} without opening the item page (asks first)`;
    b.el.setAttribute("aria-busy", String(busy === b.key));
    b.el.disabled = s === "Owned" || s === "Off sale";
    if (s) b.el.dataset["said"] = s; else delete b.el.dataset["said"];
    if (b.el.textContent === text) return;
    const span = h("span", null, text);
    b.el.replaceChildren(...(s === "Owned" ? [icon(iCheck, 12)] : []), span);
    if (!first) void enter(span, { from: "fade" });
  };
  const all = (key: string) => { for (const b of buttons) if (b.key === key) paint(b); };

  /** Roblox puts another item into a card it already drew. False: this button was for the item before, and now names the new one. */
  const current = (b: Mine): boolean => {
    const now = itemAt(b.el), same = now?.key === b.key;
    b.el.style.display = now ? "" : "none";
    if (now) { Object.assign(b, now); paint(b); }
    return same;
  };

  /** After an unclear answer: only reads, three times at most. */
  const lookAgain = async (ref: Ref) => {
    const key = `${ref.kind}:${ref.id}`, n = looks.get(key) ?? 0;
    if (said.get(key) !== "Not confirmed" || busy === key || n >= 3) return;
    looks.set(key, n + 1);
    const gate = await payments(ctx), p = await gate.open(me, "buy", key);
    if (p && await gate.recheck(me, p) === "bought") { spent(); said.set(key, "Owned"); bought(key); all(key); }
  };
  ctx.on(document, "visibilitychange", () => {
    if (!document.hidden) for (const key of said.keys()) { const [kind, id] = key.split(":"); void lookAgain({ kind: kind as Ref["kind"], id: Number(id) }).catch(() => {}); }
  });

  const press = async (ref: Ref, key: string) => {
    if (busy) { if (busy !== key) toast({ text: "Finish the other purchase first. Nothing was bought here.", kind: "info" }); return; }
    busy = key;
    try {
      const s = await purchase(ctx, ref, (t) => { word = t; all(key); });
      if (s) said.set(key, s); else said.delete(key);
      if (s === "Owned") bought(key);
      if (s === "Not confirmed") { looks.delete(key); ctx.after(3000, () => void lookAgain(ref).catch(() => {})); }
    } finally { busy = word = null; all(key); }
  };

  /** Buy goes first in Roblox's cart box, or in a box of our own of the same size. */
  const fill = (box: HTMLElement): (() => void) | undefined => {
    const now = itemAt(box);
    if (!now) return;
    const el = h("button", { type: "button", class: "rx-qb-buy" }), b: Mine = { el, ...now };
    // the box is inside the card's link: a press must not open it, drag it or reach Roblox's handlers
    let held: string | null = null; // the item the card showed when the press began: another one at the click buys nothing
    for (const t of ["pointerdown", "mousedown", "keydown"]) el.addEventListener(t, (e) => { e.stopPropagation(); if (t !== "mousedown" && !(e as KeyboardEvent).repeat) held = itemAt(el)?.key ?? ""; });
    el.addEventListener("click", (e) => {
      e.preventDefault(); e.stopPropagation();
      const from = held;
      held = null;
      if (!real(e) || !current(b) || (from !== null && from !== b.key)) return; // null: a screen reader's click has no press before it
      if (b.rest === "View") location.assign(itemPath(b.ref.kind, b.ref.id)); else void press(b.ref, b.key);
    });
    paint(b, true);
    buttons.add(b);
    box.setAttribute("data-rx-qb", "");
    if (/^\s*add\s*$/i.test(box.querySelector(":scope > button.add-to-cart")?.textContent ?? "")) box.setAttribute("data-rx-qb-en", "");
    const out = ctx.place(el, { at: box, where: "first" });
    void enter(el);
    return () => { buttons.delete(b); box.removeAttribute("data-rx-qb"); box.removeAttribute("data-rx-qb-en"); void out(); };
  };

  let on: { card: HTMLElement; stop(): void } | null = null;
  const leave = () => { on?.stop(); on = null; };
  const over = (target: EventTarget | null) => {
    const card = target instanceof Element ? target.closest<HTMLElement>(CARD) : null, box = card?.querySelector<HTMLElement>(PICTURE);
    if (!card || !box || on?.card === card) return;
    leave();
    let own: HTMLElement | null = null, drop: (() => void) | undefined;
    const clear = () => { drop?.(); own?.remove(); own = null; };
    // no cart box from Roblox (off for this item, or keyboard focus)
    const wait = ctx.after(350, () => {
      if (box.querySelector(`:scope > ${CART}`)) return;
      own = h("div", { class: `${CART.slice(1)} rx-qb-own` });
      box.append(own);
      drop = fill(own);
      if (!drop) clear();
    });
    on = { card, stop() { wait(); clear(); } };
  };
  ctx.on(document, "pointerover", (e) => { if (e.pointerType !== "touch") { over(e.target); if (on && e.target instanceof Node && !on.card.contains(e.target)) leave(); } });
  ctx.on(document, "focusin", (e) => over(e.target));
  ctx.on(document, "focusout", (e) => { if (on && !(e.relatedTarget instanceof Node && on.card.contains(e.relatedTarget)) && !on.card.matches(":hover")) leave(); });
  ctx.undo(leave);
  const late = new Map<HTMLElement, () => void>(); // buttons that came with a later item: they too stay as long as their box, or two would show while one fades out
  ctx.each<HTMLElement>(`${CARD} ${PICTURE} > ${CART}:not(.rx-qb-own)`, (box) => { box.parentElement?.querySelector(".rx-qb-own")?.remove(); const drop = fill(box); return () => { drop?.(); late.get(box)?.(); late.delete(box); }; });
  ctx.each<HTMLElement>(CARD, (card) => {
    for (const b of buttons) if (card.contains(b.el)) current(b);
    const box = card.querySelector<HTMLElement>(`${PICTURE} ${CART}`); // off sale when it came, so without a button; now it can be bought
    const drop = box && box.getAttribute("data-rx-qb") === null ? fill(box) : undefined;
    if (drop) late.set(box!, drop);
  }, { attrs: ["href"] });
  over(ctx.hit);
};
