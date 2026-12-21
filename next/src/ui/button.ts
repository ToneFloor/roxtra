import type { Button, ButtonOptions, ButtonState, Chip, Handle, IconButton, TileButton } from "./api";
import { attr, h } from "./dom";
import { real } from "./guard";
import { icon, iClose } from "./icons";
import { EASE, run } from "./motion/engine";
import { bar } from "./progress";
import { rollingNumber } from "./motion/number";
import { pageCss, use } from "./style";
import { tooltip } from "./tooltip";

const CSS = `
.k-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-width:0;height:40px;padding:0 16px;border:0;border-radius:var(--rx-r2);background:none;color:var(--rx-text-strong);font-weight:600;white-space:nowrap;text-decoration:none;cursor:pointer;user-select:none;transition:scale var(--rx-dur-1) var(--rx-ease),opacity var(--rx-dur-1) var(--rx-ease)}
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
.k-btn:is(:disabled,[aria-disabled=true]):not([aria-busy]){opacity:.45}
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

export const chip: Chip = (o) => {
  use(`.k-ch{display:inline-flex;align-items:center;height:32px;border-radius:var(--rx-pill);background:var(--rx-hover);box-shadow:inset 0 0 0 1px var(--rx-line)}
.k-ch>.k-btn{height:32px;border-radius:inherit;font-size:13px;gap:6px}.k-ch>.k-btn[aria-pressed=true]{background:var(--rx-emph);color:var(--rx-surface-0);box-shadow:none}
.k-ch>.k-tx{padding-left:12px;font-size:13px;font-weight:600;color:var(--rx-text-strong)}.k-ch>.k-btn.k-sq{width:32px}`);
  const n = o.count === undefined ? null : rollingNumber(o.count);
  const b = o.onPress ? button({ label: o.label, kind: "quiet", size: "s", pressed: o.pressed ?? null, onPress: () => o.onPress?.() }) : null, text = h("span", { class: "k-tx" }, o.label);
  (b?.el ?? text).append(...(n ? [" ", n.el] : []));
  const gone = o.onRemove ? iconButton({ icon: iClose, label: `Remove ${o.label}`, size: "s", onPress: () => o.onRemove?.() }).el : null;
  return { el: h("span", { class: "k-ch" }, b?.el ?? text, gone), set(p) { if (p.label !== undefined && !b) text.firstChild!.textContent = p.label; b?.set({ ...(p.label === undefined ? {} : { label: p.label }), ...(p.pressed === undefined ? {} : { pressed: p.pressed }) }); if (p.count !== undefined) n?.set({ value: p.count }); } };
};

// In Roblox's own DOM, so its styles reach this one: every rule is under our class and marked important.
export const tileButton: TileButton = (o) => {
  pageCss(`.rx-tile{all:unset!important;box-sizing:border-box!important;display:inline-grid!important;place-items:center!important;width:32px!important;height:32px!important;border-radius:50%!important;background:var(--rx-surface-2)!important;color:var(--rx-text-strong)!important;box-shadow:var(--rx-shadow-1),0 0 0 1px var(--rx-line)!important;cursor:pointer!important;transition:scale var(--rx-dur-1) var(--rx-ease),opacity var(--rx-dur-1) var(--rx-ease)!important}
@media (hover:hover){.rx-tile:hover{scale:1.08!important}}.rx-tile:active{scale:.94!important}.rx-tile:focus-visible{outline:2px solid var(--rx-focus)!important;outline-offset:2px!important}.rx-tile:disabled{opacity:.45!important;cursor:default!important}
.rx-tile>.k-ic{display:block!important;fill:none;stroke:currentColor!important;stroke-width:2!important;stroke-linecap:round;stroke-linejoin:round}.rx-tile[aria-pressed=true]>.k-ic{fill:currentColor!important}`);
  const el = h("button", { type: "button", class: "rx-tile" });
  const set = (p: Partial<{ icon: string; label: string; pressed: boolean; disabled: boolean }>) => {
    if (p.icon !== undefined) el.replaceChildren(icon(p.icon, 18));
    if (p.label !== undefined) { attr(el, "aria-label", p.label); attr(el, "title", p.label); }
    if (p.pressed !== undefined) attr(el, "aria-pressed", String(p.pressed));
    if (p.disabled !== undefined) el.disabled = p.disabled;
  };
  set(o);
  // the tile around it is one of Roblox's links: a press on the button must not open it
  el.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); if (real(e)) o.onPress(e); });
  return { el, set };
};
