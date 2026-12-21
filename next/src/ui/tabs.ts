import type { Handle, Tabs, TabsOptions } from "./api";
import { attr, h, uid } from "./dom";
import { real } from "./guard";
import { icon } from "./icons";
import { EASE, MS, run } from "./motion/engine";
import { fill, swap } from "./motion/layout";
import { use } from "./style";

const CSS = `
.tb{display:flex;gap:4px;margin-bottom:16px;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;box-shadow:inset 0 -1px var(--rx-line)}
.tb>button{position:relative;display:flex;align-items:center;gap:8px;flex:none;height:44px;padding:0 12px;border:0;border-radius:var(--rx-r2) var(--rx-r2) 0 0;background:none;color:var(--rx-text-muted);font-weight:600;cursor:pointer;outline-offset:-3px}
.tb>button:hover,.tb>button[aria-selected=true]{color:var(--rx-text-strong)}
.tb>button:disabled{opacity:.45;cursor:default}
.tb>button>i{position:absolute;inset:auto 12px 0;height:3px;border-radius:3px 3px 0 0;background:var(--rx-emph);transform-origin:0 100%;visibility:hidden}
.tb>button[aria-selected=true]>i{visibility:visible}
.tp{position:relative}`;

export const tabs: Tabs = <V extends string>(o: TabsOptions<V>): Handle<{ value: V }> => {
  use(CSS);
  let value = o.value;
  const id = uid(), box = h("div", { class: "tp", role: "tabpanel", id: `${id}-p` });
  const all = o.tabs.map((t) => {
    const line = h("i"), el = h("button", { type: "button", role: "tab", id: `${id}-${t.value}`, "aria-controls": box.id, disabled: t.disabled }, t.icon ? icon(t.icon, 18) : null, t.label, line);
    el.addEventListener("click", (e) => { if (real(e)) go(t.value); });
    return { value: t.value, el, line };
  });
  const bar = h("div", { class: "tb", role: "tablist", "aria-label": o.label }, ...all.map((t) => t.el));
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
