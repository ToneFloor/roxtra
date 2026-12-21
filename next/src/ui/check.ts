import type { CheckOptions, CheckState, Handle, Checkbox, Toggle } from "./api";
import { attr, h } from "./dom";
import { real } from "./guard";
import { icon, iCheck } from "./icons";
import { use } from "./style";

const CSS = `
.ck{display:inline-flex;align-items:center;gap:10px;min-height:32px;padding:0;border:0;background:none;color:var(--rx-text-strong);text-align:start;cursor:pointer;user-select:none;transition:opacity var(--rx-dur-1) var(--rx-ease)}
.ck:is(:disabled,[aria-disabled=true]){cursor:default}.ck:disabled{opacity:.45}
.ck>.g{position:relative;flex:none;border-radius:var(--rx-r1);--tint:var(--rx-press)}
.ck>.g>*{position:absolute;inset:0;border-radius:inherit;opacity:0;transition:opacity var(--rx-dur-2) var(--rx-ease),scale var(--rx-dur-2) var(--rx-ease-in),translate var(--rx-dur-2) var(--rx-ease)}
.ck>.g>.on{background:var(--rx-primary)}
.ck[aria-checked=true]>.g>.on{opacity:1}
.ck.box>.g{width:20px;height:20px;box-shadow:inset 0 0 0 1.5px var(--rx-text-muted)}
.ck.box>.g>.ic{inset:2px;color:var(--rx-on-primary);stroke-width:3;scale:.5}
.ck.box[aria-checked=true]>.g>.ic{opacity:1;scale:1}
.ck.sw{justify-content:space-between}
.ck.sw>.g{width:40px;height:24px;border-radius:var(--rx-pill);background:color-mix(in srgb,var(--rx-text-muted) 80%,var(--rx-surface-1))}
.ck.sw>.g>.th{inset:3px auto auto 3px;width:18px;height:18px;background:var(--rx-surface-0);opacity:1}
.ck.sw>.g>.th::after{content:"";position:absolute;inset:0;border-radius:inherit;background:var(--rx-on-primary);opacity:0;transition:opacity var(--rx-dur-2) var(--rx-ease)}
.ck.sw[aria-checked=true]>.g>.th{translate:16px 0}.ck.sw[aria-checked=true]>.g>.th::after{opacity:1}
.ck:active:not(:disabled,[aria-disabled=true])>.g>:last-child{scale:.86}`;

function make(role: "switch" | "checkbox", o: CheckOptions): Handle<CheckState> {
  use(CSS);
  const s: CheckState = { checked: o.checked ?? false, disabled: o.disabled ?? false };
  const g = h("span", { class: "g" }, h("span", { class: "on" }), role === "switch" ? h("span", { class: "th" }) : icon(iCheck, 16));
  const text = o.hideLabel ? null : h("span", null, o.label);
  const el = h("button", { type: "button", role, class: `ck ${role === "switch" ? "sw" : "box"}`, "aria-label": o.hideLabel ? o.label : null }, role === "switch" ? [text, g] : [g, text]);
  let waiting = false;
  const draw = () => { attr(el, "aria-checked", String(s.checked)); el.disabled = s.disabled; attr(el, "aria-disabled", waiting ? "true" : null); attr(el, "aria-busy", waiting ? "true" : null); };
  el.addEventListener("click", (e) => {
    if (s.disabled || waiting || !real(e)) return;
    const was = s.checked;
    s.checked = !was;
    const r = o.onChange(s.checked);
    if (r) {
      waiting = true;
      r.then(() => { waiting = false; draw(); }, () => { waiting = false; s.checked = was; draw(); });
    }
    draw();
  });
  draw();
  return { el, set(p) { Object.assign(s, p); draw(); } };
}
export const toggle: Toggle = (o) => make("switch", o);
export const checkbox: Checkbox = (o) => make("checkbox", o);
