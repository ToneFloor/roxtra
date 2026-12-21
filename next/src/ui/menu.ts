import type { Choice, Handle, MenuItem, OpenMenu, Select, SelectOptions, SelectState } from "./api";
import { add, attr, focused, h, uid } from "./dom";
import { float } from "./float";
import { real } from "./guard";
import { icon, iCheck, iDown } from "./icons";
import { EASE, MS, run } from "./motion/engine";
import { use } from "./style";

const CSS = `
.mn{min-width:180px}
.mn>.hl{position:absolute;left:6px;right:6px;top:0;border-radius:var(--rx-r2);background:var(--rx-hover);pointer-events:none}
.mn>button{position:relative;display:flex;align-items:center;gap:10px;width:100%;min-height:36px;padding:6px 10px;border:0;border-radius:var(--rx-r2);background:none;color:var(--rx-text-strong);text-align:start;cursor:pointer;outline-offset:-2px}
.mn>button:active{background:var(--rx-press)}
.mn>button:disabled{opacity:.45;cursor:default}
.mn>button.danger{color:var(--rx-neg)}
.mn>button>.tx{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mn>button>.muted{font-size:12px}
.mn>hr{height:1px;margin:6px 10px;border:0;background:var(--rx-line)}
.se{display:inline-flex;align-items:center;gap:6px;height:40px;padding:0 10px 0 12px;border:0;border-radius:var(--rx-r2);background:var(--rx-hover);color:var(--rx-text-strong);cursor:pointer;box-shadow:inset 0 0 0 1px var(--rx-line);transition:opacity var(--rx-dur-1) var(--rx-ease)}
.se:disabled{opacity:.45;cursor:default}
.se>.muted{white-space:nowrap}.se>.tx{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;text-align:start}
.se>.ic{color:var(--rx-text-muted);transition:rotate var(--rx-dur-2) var(--rx-ease)}
.se[aria-expanded=true]>.ic{rotate:180deg}`;

interface Row { label: string; el: HTMLButtonElement }
/** The shared part of a menu and a select list: arrows, Home, End, typing a name, and one highlight that slides to the focused row. */
function rows(el: HTMLElement, list: readonly Row[], close: () => void): (i: number) => void {
  const hl = h("div", { class: "hl", hidden: true });
  el.prepend(hl);
  const on = list.filter((r) => !r.el.disabled);
  let typed = "", t = 0;
  const go = (i: number) => { const r = on[(i + on.length) % on.length]; r?.el.focus({ preventScroll: true }); r?.el.scrollIntoView({ block: "nearest" }); };
  el.addEventListener("focusin", (e) => {
    const b = e.target as HTMLElement, y = b.offsetTop, was = hl.hidden ? null : parseFloat(hl.style.translate.split(" ")[1] ?? "0");
    hl.hidden = false;
    Object.assign(hl.style, { height: `${b.offsetHeight}px`, translate: `0 ${y}px` });
    if (was !== null && was !== y) void run([{ el: hl, from: { y: was }, ms: MS.fast, ease: EASE.enter }]);
  });
  el.addEventListener("pointermove", (e) => { const b = e.target instanceof Element ? e.target.closest("button") : null; if (b && !b.disabled && b !== focused(el)) b.focus({ preventScroll: true }); });
  el.addEventListener("keydown", (e) => {
    const i = on.findIndex((r) => r.el === focused(el));
    const to = e.key === "ArrowDown" ? i + 1 : e.key === "ArrowUp" ? Math.max(i, 0) - 1 : e.key === "Home" ? 0 : e.key === "End" ? -1 : null;
    if (to !== null) { e.preventDefault(); go(to); return; }
    if (e.key === "Tab") { close(); return; }
    if ((e.key === "Enter" || e.key === " ") && e.repeat) { e.preventDefault(); return; } // the key that opened it is still down
    if (e.key.length !== 1 || e.key === " " || e.ctrlKey || e.metaKey || e.altKey) return;
    clearTimeout(t); t = window.setTimeout(() => { typed = ""; }, 600);
    typed += e.key.toLowerCase();
    const from = typed.length === 1 ? i + 1 : i, hit = on.findIndex((_, k) => on[(Math.max(from, 0) + k) % on.length]?.label.toLowerCase().startsWith(typed));
    if (hit >= 0) go(Math.max(from, 0) + hit);
  });
  return go;
}

export const openMenu: OpenMenu = (anchor, o) => {
  use(CSS);
  const el = h("div", { role: "menu", class: "mn", "aria-label": o.label }), list: Row[] = [];
  for (const it of o.items) {
    if (it === "line") { el.append(h("hr", { role: "separator" })); continue; }
    const check = it.checked !== undefined;
    const b = h("button", { type: "button", role: check ? "menuitemcheckbox" : "menuitem", tabindex: -1, class: it.danger ? "danger" : null, disabled: it.disabled, "aria-checked": check ? String(it.checked) : null }, it.icon ? icon(it.icon, 18) : null, h("span", { class: "tx" }, it.label), it.hint ? h("span", { class: "muted" }, it.hint) : null, it.checked ? icon(iCheck, 16) : null);
    b.addEventListener("click", (e) => { if (!real(e)) return; f.close(); it.onPress(e); });
    el.append(b); list.push({ label: it.label, el: b });
  }
  const go = rows(el, list, () => f.close());
  const f = float(anchor, el, { popup: "menu", focus: () => go(0) });
  return f;
};

export const select: Select = <V extends string>(o: SelectOptions<V>): Handle<SelectState<V>> => {
  use(CSS);
  const s: SelectState<V> = { value: o.value, choices: o.choices, disabled: o.disabled ?? false }, id = uid();
  const text = h("span", { class: "tx" }), el = h("button", { type: "button", class: "se tint", "aria-haspopup": "listbox", "aria-expanded": "false" }, o.hideLabel ? null : h("span", { class: "muted" }, o.label), text, icon(iDown, 18));
  const name = (): Choice<V> | undefined => s.choices.find((c) => c.value === s.value);
  const draw = (moved: boolean) => {
    const label = name()?.label ?? "";
    if (text.textContent !== label) { text.textContent = label; if (moved) void run([{ el: text, from: { y: 4, o: 0 }, ease: EASE.enter }]); }
    attr(el, "aria-label", `${o.label}: ${label}`);
    el.disabled = s.disabled;
  };
  const open = () => {
    const list = h("div", { role: "listbox", class: "mn", id, "aria-label": o.label });
    const all = s.choices.map((c): Row => {
      const now = c.value === s.value;
      const b = h("button", { type: "button", role: "option", tabindex: -1, disabled: c.disabled, "aria-selected": String(now) }, c.icon ? icon(c.icon, 18) : null, h("span", { class: "tx" }, c.label), c.hint ? h("span", { class: "muted" }, c.hint) : null, now ? icon(iCheck, 16) : null);
      b.addEventListener("click", (e) => { if (!real(e)) return; f.close(); if (c.value === s.value) return; s.value = c.value; draw(true); o.onChange(c.value); });
      add(list, b);
      return { label: c.label, el: b };
    });
    const go = rows(list, all, () => f.close());
    const f = float(el, list, { popup: "listbox", wide: true, focus: () => go(Math.max(0, s.choices.filter((c) => !c.disabled).findIndex((c) => c.value === s.value))) });
  };
  el.addEventListener("click", (e) => { if (real(e)) open(); });
  el.addEventListener("keydown", (e) => { if ((e.key === "ArrowDown" || e.key === "ArrowUp") && e.isTrusted && el.getAttribute("aria-expanded") !== "true") { e.preventDefault(); open(); } });
  draw(false);
  return { el, set(p) { Object.assign(s, p); draw(true); } };
};
