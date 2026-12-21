import type { Button, ButtonOptions, ButtonState, Handle, IconButton } from "./api";
import { attr, h } from "./dom";
import { real } from "./guard";
import { icon } from "./icons";
import { EASE, run } from "./motion/engine";
import { bar } from "./progress";
import { use } from "./style";
import { tooltip } from "./tooltip";

const CSS = `
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-width:0;height:40px;padding:0 16px;border:0;border-radius:var(--rx-r2);background:none;color:var(--rx-text-strong);font-weight:600;white-space:nowrap;text-decoration:none;cursor:pointer;user-select:none;transition:scale var(--rx-dur-1) var(--rx-ease),opacity var(--rx-dur-1) var(--rx-ease)}
.btn:active{scale:.97}
.btn.s{height:32px;padding:0 12px;gap:6px;font-size:13px}
.btn.normal{background:var(--color-action-standard-background,var(--rx-press))}
.btn.primary{background:var(--rx-primary);color:var(--rx-on-primary);--tint:color-mix(in srgb,var(--rx-on-primary) 14%,transparent);--tint-press:color-mix(in srgb,var(--rx-on-primary) 24%,transparent)}
.btn.danger{color:var(--rx-neg);background:var(--rx-neg-soft);--tint:var(--rx-neg-soft);--tint-press:var(--rx-neg-soft)}
.btn.danger.fill{background:var(--rx-neg);color:var(--rx-on-neg);--tint:color-mix(in srgb,var(--rx-on-neg) 14%,transparent);--tint-press:color-mix(in srgb,var(--rx-on-neg) 24%,transparent)}
.btn.wide{display:flex;width:100%}
.btn.sq{width:40px;padding:0;border-radius:var(--rx-r2)}.btn.sq.s{width:32px}
.btn.sq.quiet{color:var(--rx-text-muted)}.btn.sq.quiet:is(:hover,[aria-pressed=true],[aria-expanded=true]){color:var(--rx-text-strong)}
.btn:is(:disabled,[aria-disabled=true]){cursor:default;scale:none}
.btn:is(:disabled,[aria-disabled=true]):not([aria-busy]){opacity:.45}
.btn>.tx{overflow:hidden;text-overflow:ellipsis}
.btn[aria-pressed=true]:not(.sq){background:var(--rx-surface-3);box-shadow:inset 0 0 0 1px var(--rx-line-strong)}
.btn>.bar{position:absolute;inset:auto 10px 5px;--bar:currentColor;height:2px}`;

/** Roblox pages feed links to us: only web pages, the Roblox app and our own pages may be opened. */
function safe(href: string): string | null {
  try { return /^(https?|roblox|roblox-player|chrome-extension|moz-extension):$/.test(new URL(href, location.href).protocol) ? href : null; } catch { return null; }
}

function make(o: ButtonOptions, square: boolean): Handle<ButtonState> {
  use(CSS);
  const s: ButtonState = { label: o.label, icon: o.icon ?? null, disabled: o.disabled ?? false, busy: o.busy ?? false, pressed: o.pressed ?? null };
  const el: HTMLElement = o.href === undefined ? h("button", { type: "button" }) : h("a", { rel: "noopener" });
  el.className = `btn tint ${o.kind ?? (square ? "quiet" : "normal")} ${o.size ?? "m"}${o.wide ? " wide" : ""}${square ? " sq" : ""}`;
  const text = h("span", { class: "tx" }), px = o.size === "s" ? 16 : 20;
  let line: HTMLElement | null = null;
  const draw = (was: ButtonState | null) => {
    const off = s.disabled || s.busy;
    if (!was || was.icon !== s.icon) {
      el.querySelector(".ic")?.remove();
      if (s.icon) el.prepend(icon(s.icon, px));
    }
    if (!was || was.label !== s.label) {
      if (square) attr(el, "aria-label", s.label);
      else { text.textContent = s.label; if (was) void run([{ el: text, from: { y: 4, o: 0 }, ease: EASE.enter }]); }
    }
    attr(el, "aria-pressed", s.pressed === null ? null : String(s.pressed));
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
  el.addEventListener("click", (e) => {
    if (s.disabled || s.busy || !real(e)) { e.preventDefault(); return; }
    o.onPress?.(e);
  });
  return { el, set(p) { const was = { ...s }; Object.assign(s, p); draw(was); } };
}

export const button: Button = (o) => make(o, false);
export const iconButton: IconButton = (o) => {
  const b = make(o, true);
  tooltip(b.el, () => b.el.getAttribute("aria-label") ?? "");
  return b;
};
