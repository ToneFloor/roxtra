// The tip on a Robux amount: what it says is worked out at each hover, and it opens only if the pointer is still there. Nothing on the page
// is changed. One tip per element, from the kit.
import type { Ctx } from "../../../core";
import { tooltip } from "../../../ui/float.shared";

/** `at`: the amount under this element, or null. `say`: its words, "" for no tip. */
export function amountTips(ctx: Ctx, at: (el: Element) => HTMLElement | null, say: (el: HTMLElement) => string | Promise<string>): void {
  const words = new WeakMap<HTMLElement, string>();
  let on: HTMLElement | null = null, turn = 0;
  const over = async (target: EventTarget | null, focus: boolean): Promise<void> => {
    const el = target instanceof Element ? at(target) : null;
    if (el === on) return;
    on = el;
    const mine = ++turn;
    if (!el) return;
    if (!words.has(el)) tooltip(el, () => (ctx.signal.aborted ? "" : words.get(el) ?? ""));
    words.set(el, "");
    const text = await Promise.resolve(say(el)).catch(() => "");
    if (mine !== turn || ctx.signal.aborted || !text) return;
    words.set(el, text);
    if (focus ? el.matches(":focus") : el.matches(":hover")) el.dispatchEvent(focus ? new FocusEvent("focus") : new PointerEvent("pointerenter", { pointerType: "mouse" }));
  };
  ctx.on(document, "pointerover", (e) => { if (e.pointerType !== "touch") void over(e.target, false); }, { passive: true });
  ctx.on(document, "focusin", (e) => void over(e.target, true));
  if (ctx.hit) void over(ctx.hit, ctx.hit.matches(":focus-within") && !ctx.hit.matches(":hover")); // the hover that loaded this
}
