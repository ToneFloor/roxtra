// The tip on a Robux amount. On the balance: the exact number, and what it is worth when that is on. On a price: what it is worth. Worked
// out at each hover, and shown only if the pointer is still there. Nothing on the page is changed. What streamer mode masks can't be
// pointed at; the balance is checked here too.
import { h, hides, type Ctx } from "../../../core";
import { robux } from "../../../core/format";
import { tooltip } from "../../../ui/float.shared";
import { convert, currencyOk, describe, isMode, parseRobuxAmount } from "../money/fiat";
import { devexRate } from "../money/devex";
import { viewer, whoIs } from "../net";
import { balance } from "../transactions/api";

const BALANCE = "#navbar-robux,#nav-robux-amount,#rx-navbal,#nav-robux-balance", PRICE = ".text-robux-lg,.text-robux-tile,.text-robux,#nav-funds-balance", ICON = ".icon-robux-16x16,.icon-robux-gray-16x16";
/** `at`: what is pointed at, the number or the Robux icon beside it. `el`: the number. */
type Found = { at: HTMLElement; el: HTMLElement; mine: boolean };
function amountAt(t: EventTarget | null): Found | null {
  if (!(t instanceof Element)) return null;
  const b = t.closest<HTMLElement>(BALANCE);
  if (b) { const el = b.closest<HTMLElement>("button,a") ?? b; return { at: el, el, mine: true }; }
  const at = t.closest<HTMLElement>(PRICE) ?? t.closest<HTMLElement>(ICON), el = at?.matches(PRICE) ? at : at?.nextElementSibling;
  return at && el instanceof HTMLElement && el.matches(PRICE) ? { at, el, mine: false } : null;
}

/** The whole tip, and the money in it, which gets the user's text style. */
type Said = { text: string; money: string };
/** What the user's chosen way says an amount is worth; "" when that is off. */
async function worth(ctx: Ctx, amount: { value: number; approx: boolean } | null): Promise<Said> {
  const set = ctx.get("money.mode"), mode = isMode(set) ? set : "off", cur = ctx.get("money.currency");
  if (mode === "off" || !amount || amount.value <= 0) return { text: "", money: "" };
  const c = convert(amount.value, mode, currencyOk(cur) ? cur : "USD", mode === "devex" ? await devexRate(ctx) : null), t = c && describe(c, amount.approx, navigator.language || "en-US");
  return t ? { text: `${t.main}. ${[t.sub, t.note].filter(Boolean).join(". ")}.`, money: t.main } : { text: "", money: "" };
}
export async function words(ctx: Ctx, { el, mine }: Omit<Found, "at">): Promise<Said> {
  const none = { text: "", money: "" };
  if (!mine) return hides("robux") && el.id === "nav-funds-balance" ? none : worth(ctx, parseRobuxAmount(el.textContent));
  if (hides("robux")) return none;
  const uid = ctx.get("ui.robuxExact") ? viewer() ?? await whoIs(ctx).catch(() => null) : null, n = uid ? await balance(ctx, uid).catch(() => null) : null;
  const said = await worth(ctx, n !== null ? { value: n, approx: false } : parseRobuxAmount((el.querySelector("#nav-robux-amount,#nav-robux-balance") ?? el).textContent));
  if (hides("robux") || (uid && (viewer() ?? uid) !== uid)) return none; // switched on, or another account, while we asked
  return n === null ? said : { text: `${robux(n)}${said.text && `. Worth ${said.text}`}`, money: said.money };
}
const STYLE = { default: "b", italic: "i", plain: "span" } as const;
function drawn(ctx: Ctx, { text, money }: Said): string | HTMLElement {
  const at = money ? text.indexOf(money) : -1;
  return at < 0 ? text : h("div", null, text.slice(0, at), h(STYLE[ctx.get("money.style") as keyof typeof STYLE] ?? "b", null, money), text.slice(at + money.length));
}

/** `first`: what the pointer is on already. */
export function amountTips(ctx: Ctx, first: Element): void {
  const says = new WeakMap<HTMLElement, Said>(), tipped = new WeakSet<HTMLElement>();
  let on: HTMLElement | null = null, turn = 0;
  const over = async (t: EventTarget | null, focus: boolean): Promise<void> => {
    const f = amountAt(t), el = f?.at ?? null;
    if (el === on) return;
    on = el;
    const mine = ++turn;
    if (!f || !el) return;
    if (!tipped.has(el)) { tipped.add(el); tooltip(el, () => { const s = says.get(el); return ctx.signal.aborted || !s ? "" : drawn(ctx, s); }); } // one per element, whatever it says later
    says.delete(el);
    const said = await words(ctx, f).catch(() => null);
    if (mine !== turn || ctx.signal.aborted || !said?.text) return;
    says.set(el, said);
    if (el.matches(focus ? ":focus" : ":hover")) el.dispatchEvent(focus ? new FocusEvent("focus") : new PointerEvent("pointerenter", { pointerType: "mouse" }));
  };
  ctx.on(document, "pointerover", (e) => { if (e.pointerType !== "touch") void over(e.target, false); }, { passive: true });
  ctx.on(document, "focusin", (e) => void over(e.target, true));
  void over(first, first.matches(":focus") && !first.matches(":hover"));
}
