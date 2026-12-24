import type { Child, Choice, Handle, Segments, Tabs, TabsOptions } from "./api";
import { attr, EASE, glide, h, icon, MS, real, run, uid, use } from "./index";
import { fill, swap } from "./motion/layout";

const CSS = `
.k-tb{display:flex;gap:4px;margin-bottom:16px;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;box-shadow:inset 0 -1px var(--rx-line)}
.k-tb>button{position:relative;display:flex;align-items:center;gap:8px;flex:none;height:44px;padding:0 12px;border:0;border-radius:var(--rx-r2) var(--rx-r2) 0 0;background:none;color:var(--rx-text-muted);font-weight:600;cursor:pointer;outline-offset:-3px}
.k-tb>button:hover,.k-tb>button[aria-selected=true]{color:var(--rx-text-strong)}
.k-tb>button:disabled{opacity:.45;cursor:default}
.k-tb>button>i{position:absolute;inset:auto 12px 0;height:3px;border-radius:3px 3px 0 0;background:var(--rx-emph);transform-origin:0 100%;visibility:hidden}
.k-tb>button[aria-selected=true]>i{visibility:visible}
.k-tp{position:relative}`;

export const tabs: Tabs = <V extends string>(o: TabsOptions<V>): Handle<{ value: V }> => {
  use(CSS);
  let value = o.value;
  const id = uid(), box = h("div", { class: "k-tp", role: "tabpanel", id: `${id}-p` });
  const all = o.tabs.map((t) => {
    const line = h("i"), el = h("button", { type: "button", role: "tab", id: `${id}-${t.value}`, "aria-controls": box.id, disabled: t.disabled }, t.icon ? icon(t.icon, 18) : null, t.label, line);
    el.addEventListener("click", (e) => { if (real(e)) go(t.value); });
    return { value: t.value, el, line };
  });
  const bar = h("div", { class: "k-tb", role: "tablist", "aria-label": o.label }, ...all.map((t) => t.el));
  const mark = () => { for (const t of all) { const on = t.value === value; attr(t.el, "aria-selected", String(on)); t.el.tabIndex = on ? 0 : -1; if (on) attr(box, "aria-labelledby", t.el.id); } };
  const go = (v: V) => {
    const a = all.findIndex((t) => t.value === value), b = all.findIndex((t) => t.value === v), from = all[a], to = all[b];
    if (!to || v === value) return;
    value = v;
    const was = from?.line.getBoundingClientRect(), now = to.line.getBoundingClientRect(); // read before any write
    mark();
    if (was?.width) void run([{ el: to.line, from: { x: was.left - now.left, sx: was.width / now.width, sy: 1 }, exact: true, ms: MS.slow, ease: EASE.enter }]);
    to.el.scrollIntoView({ block: "nearest", inline: "nearest" });
    void swap(box, o.panel(v), { from: b > a ? "right" : "left" });
  };
  bar.addEventListener("keydown", (e) => {
    const on = all.filter((t) => !t.el.disabled), i = on.findIndex((t) => t.value === value);
    const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? on.length - 1 : null;
    if (to === null || !e.isTrusted) return;
    e.preventDefault();
    const t = on[(to + on.length) % on.length];
    if (t) { go(t.value); t.el.focus(); }
  });
  mark();
  fill(box, o.panel(value));
  return { el: h("div", null, bar, box), set(p) { if (p.value !== undefined) go(p.value); } };
};

export const segments: Segments = <V extends string>(o: { label: string; value: V; choices: readonly Choice<V>[]; size?: "s"; onChange(v: V): void }): Handle<{ value: V }> => {
  use(`.k-sg{position:relative;display:inline-flex;gap:2px;padding:3px;border-radius:var(--rx-r2);background:var(--rx-hover);box-shadow:inset 0 0 0 1px var(--rx-line)}
.k-sg>i{position:absolute;border-radius:calc(var(--rx-r2) - 2px);background:var(--rx-knob);box-shadow:var(--rx-shadow-1),0 0 0 1px var(--rx-line)}
.k-sg>button{position:relative;display:flex;align-items:center;justify-content:center;gap:6px;flex:1;height:34px;padding:0 14px;border:0;border-radius:calc(var(--rx-r2) - 2px);background:none;color:var(--rx-text-muted);font-weight:600;white-space:nowrap;cursor:pointer}
.k-sg.s>button{height:26px;padding:0 10px}.k-sg>button:is(:hover,[aria-checked=true]){color:var(--rx-text-strong)}.k-sg>button:disabled{opacity:.45;cursor:default}`);
  let value = o.value;
  const mark = h("i"), all = o.choices.map((c) => {
    const el = h("button", { type: "button", role: "radio", disabled: c.disabled }, c.icon ? icon(c.icon, 18) : null, c.label as Child);
    el.addEventListener("click", (e) => { if (real(e)) pick(c.value, true); });
    return { value: c.value, el };
  });
  const bar = h("div", { class: o.size ? "k-sg s" : "k-sg", role: "radiogroup", "aria-label": o.label }, mark, ...all.map((c) => c.el));
  const draw = () => { const stop = all.find((c) => c.value === value) ?? all.find((c) => !c.el.disabled); for (const c of all) { const on = c.value === value; attr(c.el, "aria-checked", String(on)); c.el.tabIndex = c === stop ? 0 : -1; if (on && c.el.offsetWidth) glide(mark, c.el); } };
  const pick = (v: V, tell: boolean) => { if (v === value) return; value = v; draw(); if (tell) o.onChange(v); };
  bar.addEventListener("keydown", (e) => {
    const on = all.filter((c) => !c.el.disabled), i = on.findIndex((c) => c.value === value), d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d || !e.isTrusted) return;
    e.preventDefault();
    const c = on[(i + d + on.length) % on.length];
    if (c) { pick(c.value, true); c.el.focus(); }
  });
  draw();
  new ResizeObserver(() => { mark.style.width = ""; draw(); }).observe(bar); // first size, fonts, narrow windows: the marker jumps, it does not glide
  return { el: bar, set(p) { if (p.value !== undefined) pick(p.value, false); } };
};
