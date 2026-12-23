import { report } from "../core";
import type { Button, ButtonOptions, ButtonState, Handle, IconButton } from "./api";
import { attr, h } from "./dom";
import { later, real } from "./guard";
import { icon } from "./icon";
import { iDown } from "./icons";
import { EASE, run } from "./motion/engine";
import { bar } from "./bar";
import { use } from "./style";

const CSS = `
.k-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-width:0;height:40px;padding:0 16px;border:0;border-radius:var(--rx-r2);background:none;color:var(--rx-text-strong);font-weight:600;white-space:nowrap;text-decoration:none;cursor:pointer;user-select:none;transition:scale var(--rx-dur-1) var(--rx-ease)}
.k-btn:active{scale:.97}
.k-btn.k-s{height:32px;padding:0 12px;gap:6px;font-size:13px}
.k-btn.k-normal{background:var(--color-action-standard-background,var(--rx-press))}
.k-btn.k-primary{background:var(--rx-primary);color:var(--rx-on-primary);--tint:color-mix(in srgb,var(--rx-on-primary) 14%,transparent);--tint-press:color-mix(in srgb,var(--rx-on-primary) 24%,transparent)}
.k-btn.k-danger{color:var(--rx-neg);background:var(--rx-neg-soft);--tint:var(--rx-neg-soft);--tint-press:var(--rx-neg-soft)}
.k-btn.k-danger.k-fill{background:var(--rx-neg);color:var(--rx-on-neg);--tint:color-mix(in srgb,var(--rx-on-neg) 14%,transparent);--tint-press:color-mix(in srgb,var(--rx-on-neg) 24%,transparent)}
.k-btn.k-wide{display:flex;width:100%}
.k-btn.k-sq{width:40px;padding:0;border-radius:var(--rx-r2)}.k-btn.k-sq.k-s{width:32px}
.k-btn.k-sq.k-quiet{color:var(--rx-text-muted)}.k-btn.k-sq.k-quiet:is(:hover,[aria-pressed=true],[aria-expanded=true]){color:var(--rx-text-strong)}
.k-btn:is(:disabled,[aria-disabled=true]){cursor:default;scale:none}
/* fades out, but is there at once when it can be pressed again: a click on a faded button does not count (guard.ts) */
.k-btn:is(:disabled,[aria-disabled=true]):not([aria-busy]){opacity:.45;transition:opacity var(--rx-dur-1) var(--rx-ease)}
.k-btn>.k-tx{overflow:hidden;text-overflow:ellipsis}
.k-btn[aria-pressed=true]:not(.k-sq){background:var(--rx-surface-3);box-shadow:inset 0 0 0 1px var(--rx-line-strong)}
.k-btn>.k-bar{position:absolute;inset:auto 10px 5px;--bar:currentColor;height:2px}`;

/** Roblox pages feed links to us: only web pages, the Roblox app and our own pages may be opened. */
function safe(href: string): string | null {
  try { return /^(https?|roblox|roblox-player|chrome-extension|moz-extension):$/.test(new URL(href, location.href).protocol) ? href : null; } catch { return null; }
}


function make(o: ButtonOptions, square: boolean): Handle<ButtonState> {
  use(CSS);
  const s: ButtonState = { label: o.label, icon: o.icon ?? null, disabled: o.disabled ?? false, busy: o.busy ?? false, pressed: o.pressed ?? null };
  const el: HTMLElement = o.href === undefined ? h("button", { type: "button" }) : h("a", { rel: "noopener" });
  el.className = `k-btn tint k-${o.kind ?? (square ? "quiet" : "normal")} k-${o.size ?? "m"}${o.wide ? " k-wide" : ""}${square ? " k-sq" : ""}`;
  const text = h("span", { class: "k-tx" }), px = o.size === "s" ? 16 : 20;
  let line: HTMLElement | null = null;
  const draw = (was: ButtonState | null) => {
    const off = s.disabled || s.busy;
    if (!was || was.icon !== s.icon) {
      el.querySelector(".k-ic")?.remove();
      if (s.icon) el[s.icon === iDown ? "append" : "prepend"](icon(s.icon, px)); // the arrow of what opens stands after the word, as in `select`
    }
    if (!was || was.label !== s.label) {
      if (square) { attr(el, "aria-label", s.label); if (el.title) el.title = s.label; }
      else { text.textContent = s.label; if (was) void run([{ el: text, from: { y: 4, o: 0 }, ease: EASE.enter }]); }
    }
    attr(el, "aria-pressed", s.pressed === null ? null : String(s.pressed)); if (was && s.pressed && !was.pressed) turned = performance.now();
    // busy keeps the focus, so it is aria-disabled; disabled is the real thing
    if (el instanceof HTMLButtonElement) el.disabled = s.disabled && !s.busy;
    else attr(el, "href", off ? null : safe(o.href ?? ""));
    attr(el, "aria-disabled", off ? "true" : null);
    if (s.busy !== (was?.busy ?? false)) {
      el.style.minWidth = s.busy && el.offsetWidth ? `${el.offsetWidth}px` : "";
      attr(el, "aria-busy", s.busy ? "true" : null);
      if (s.busy) el.append((line = bar(null).el)); else { line?.remove(); line = null; }
    }
  };
  if (!square) el.append(text);
  draw(null);
  let turned = 0; // when it was switched on: the second half of a double click does not switch it off again
  let until = 0; // while a press waits for its file or answer, the next one does not count (for 4 s at most): two quick presses never open two windows
  el.addEventListener("click", (e) => {
    if (s.disabled || s.busy || e.timeStamp < until || (e.detail > 1 && s.pressed && e.timeStamp - turned < 300) || !real(e)) { e.preventDefault(); return; }
    const work: unknown = o.onPress?.(e);
    // a file or an answer that did not come: a press never does just nothing
    if (work instanceof Promise) { const mine = until = e.timeStamp + 4000; void work.catch(oops).finally(() => { if (until === mine) until = 0; }); }
  });
  return { el, set(p) { const was = { ...s }; Object.assign(s, p); draw(was); } };
}

/** For a press that waits for a file or an answer, on something that is no button of the kit (those do it themselves): `work.catch(oops)`. */
export const oops = (x: unknown): void => {
  if ((x as Error | undefined)?.name === "AbortError") return;
  report("press", x);
  void import("./toast.shared").then((m) => m.toast({ text: "That didn't work. Try again.", kind: "bad" }), () => {});
};

export const button: Button = (o) => make(o, false);
export const iconButton: IconButton = (o) => {
  const b = make(o, true);
  const name = () => b.el.getAttribute("aria-label") ?? "";
  // our own tip when the float part is on the page, the browser's plain one until then
  const tip = (e: Event) => { if (!later.tooltip) { b.el.title = name(); return; } b.el.removeAttribute("title"); for (const t of ["pointerenter", "focus"]) b.el.removeEventListener(t, tip); later.tooltip(b.el, name, e); };
  for (const t of ["pointerenter", "focus"]) b.el.addEventListener(t, tip);
  return b;
};
