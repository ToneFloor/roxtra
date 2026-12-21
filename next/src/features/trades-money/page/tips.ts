// The tip on a Robux amount. On the balance: the exact number, and what it is worth when that is on. On a price: what it is worth. Worked
// out at each hover, and shown only if the pointer is still there. Nothing on the page is changed. What streamer mode masks can't be
// pointed at; the balance is checked here too.
import { hides, type Ctx } from "../../../core";
import { tooltip } from "../../../ui/float.shared";
import { convert, currencyOk, describe, isMode, parseRobuxAmount } from "../money/fiat";
import { devexRate } from "../money/devex";
import { robux } from "../money/format";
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

/** What the user's chosen way says an amount is worth; "" when that is off. */
async function worth(ctx: Ctx, amount: { value: number; approx: boolean } | null): Promise<string> {
  const set = ctx.get("money.mode"), mode = isMode(set) ? set : "off", cur = ctx.get("money.currency");
  if (mode === "off" || !amount || amount.value <= 0) return "";
  const c = convert(amount.value, mode, currencyOk(cur) ? cur : "USD", mode === "devex" ? await devexRate(ctx) : null), t = c && describe(c, amount.approx, navigator.language || "en-US");
  return t ? `${t.main}. ${[t.sub, t.note].filter(Boolean).join(". ")}.` : "";
}
export async function words(ctx: Ctx, { el, mine }: Omit<Found, "at">): Promise<string> {
  if (!mine) return hides("robux") && el.id === "nav-funds-balance" ? "" : worth(ctx, parseRobuxAmount(el.textContent));
  if (hides("robux")) return "";
  const uid = ctx.get("ui.robuxExact") ? viewer() ?? await whoIs(ctx) : null, n = uid ? await balance(ctx, uid).catch(() => null) : null;
  const text = await worth(ctx, n !== null ? { value: n, approx: false } : parseRobuxAmount((el.querySelector("#nav-robux-amount,#nav-robux-balance") ?? el).textContent));
  if (hides("robux") || (uid && (viewer() ?? uid) !== uid)) return ""; // switched on, or another account, while we asked
  return n === null ? text : `${robux(n)}${text && `. Worth ${text}`}`;
}

/** `first`: what the pointer is on already. */
export function amountTips(ctx: Ctx, first: Element): void {
  const says = new WeakMap<HTMLElement, string>();
  let on: HTMLElement | null = null, turn = 0;
  const over = async (t: EventTarget | null, focus: boolean): Promise<void> => {
    const f = amountAt(t), el = f?.at ?? null;
    if (el === on) return;
    on = el;
    const mine = ++turn;
    if (!f || !el) return;
    if (!says.has(el)) tooltip(el, () => (ctx.signal.aborted ? "" : says.get(el) ?? "")); // one per element, whatever it says later
    says.set(el, "");
    const text = await words(ctx, f).catch(() => "");
    if (mine !== turn || ctx.signal.aborted || !text) return;
    says.set(el, text);
    if (el.matches(focus ? ":focus" : ":hover")) el.dispatchEvent(focus ? new FocusEvent("focus") : new PointerEvent("pointerenter", { pointerType: "mouse" }));
  };
  ctx.on(document, "pointerover", (e) => { if (e.pointerType !== "touch") void over(e.target, false); }, { passive: true });
  ctx.on(document, "focusin", (e) => void over(e.target, true));
  void over(first, first.matches(":focus") && !first.matches(":hover"));
}
