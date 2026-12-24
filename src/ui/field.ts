import type { ColorField, SearchField, Slider, TextField } from "./api";
import { iClose, iSearch } from "./icons";
import { attr, enter, exit, h, icon, iconButton, seen, uid, use } from "./index";

const CSS = `
.k-fd{display:block}
.k-fd>.k-lb{display:flex;justify-content:space-between;gap:12px;margin-bottom:6px;color:var(--rx-text-strong);font-weight:600}
.k-fd>.k-lb>output{font-weight:400;color:var(--rx-text-muted);font-variant-numeric:tabular-nums}
.k-in{position:relative;display:flex;align-items:center;height:40px;border-radius:var(--rx-r2);background:var(--rx-hover);color:var(--rx-text-strong);cursor:text;box-shadow:inset 0 0 0 1px var(--rx-line)}
.k-in:where(.k-s){height:32px;font-size:13px}
.k-in:focus-within{outline:2px solid var(--rx-focus);outline-offset:-1px}
.k-in>input{flex:1;min-width:0;height:100%;padding:0 12px;border:0;outline:0!important;background:none;appearance:none}
.k-in:has(>textarea){height:auto}.k-in>textarea{flex:1;min-width:0;padding:10px 12px;border:0;outline:0!important;background:none;color:inherit;font:inherit;resize:vertical}
.k-in>:is(input,textarea)::placeholder{color:var(--rx-text-muted);opacity:1}
.k-in>input::-webkit-search-cancel-button,.k-in>input::-webkit-inner-spin-button{display:none}
.k-in>.k-ic{margin-left:12px;color:var(--rx-text-muted);pointer-events:none}.k-in>.k-ic+input{padding-left:8px}
.k-in>.k-btn{margin-right:4px}
.k-in>input[type=date]{color-scheme:inherit}
.k-in[aria-disabled=true]{opacity:.45;cursor:default}
.k-er{color:var(--rx-neg)}.k-er>span{display:block;padding-top:6px}
.k-sl{position:relative;display:flex;align-items:center;height:32px}
.k-sl>.k-tr{position:absolute;inset:14px 0;border-radius:var(--rx-pill);overflow:hidden;background:var(--rx-surface-3);box-shadow:inset 0 0 0 1px var(--rx-line)}
.k-sl>.k-tr>i{position:absolute;inset:0 9px;background:var(--rx-emph)}
.k-sl>.k-tr>i::before{content:"";position:absolute;inset:0 100% 0 -9px;width:9px;background:inherit}
.k-sl>input{position:relative;width:100%;height:32px;background:none;appearance:none;cursor:pointer;outline:0!important}
.k-sl>input::-webkit-slider-thumb{appearance:none;width:18px;height:18px;border-radius:50%;border:0;background:var(--rx-emph);box-shadow:0 0 0 3px var(--rx-surface-1);transition:scale var(--rx-dur-1) var(--rx-ease)}
.k-sl>input::-moz-range-thumb{width:18px;height:18px;border-radius:50%;border:0;background:var(--rx-emph);box-shadow:0 0 0 3px var(--rx-surface-1);transition:scale var(--rx-dur-1) var(--rx-ease)}
.k-sl>input:hover::-webkit-slider-thumb{scale:1.12}.k-sl>input:active::-webkit-slider-thumb{scale:1.25}
.k-sl>input:hover::-moz-range-thumb{scale:1.12}.k-sl>input:active::-moz-range-thumb{scale:1.25}
.k-sl:has(:focus-visible){outline:2px solid var(--rx-focus);outline-offset:2px;border-radius:var(--rx-r1)}
.k-sl>input:disabled{opacity:.45;cursor:default}`;

/** Typing counts only when it is the user's own, in a field they can see. */
const own = (e: Event, el: Element) => e.isTrusted && seen(el);
/** Typed while the field still fades in: heard in the very frame it can be seen, or it would show text nobody knows about. Not later: from that frame
 *  on a button beside it can be pressed too, and what the press put into the field would be wiped. */
const typed = (e: Event, el: Element, go: () => void) => {
  if (own(e, el)) return go();
  const until = performance.now() + 1000, look = () => { if (seen(el)) go(); else if (performance.now() < until) requestAnimationFrame(look); };
  if (e.isTrusted) requestAnimationFrame(look);
};

export const textField: TextField = (o) => {
  use(CSS);
  const id = uid(), msg = h("span"), err = h("div", { class: "k-er small", id: `${id}-e`, role: "alert", hidden: true }, msg);
  const same = { id, placeholder: o.placeholder, maxlength: o.maxLength, autocomplete: "off", spellcheck: "false", "aria-label": o.hideLabel ? o.label : null };
  const input = o.rows ? h("textarea", { ...same, rows: o.rows }) : h("input", { ...same, type: o.type === "number" ? "text" : o.type ?? "text", inputmode: o.type === "number" ? "decimal" : null });
  const box = h("label", { class: `k-in k-${o.size ?? "m"}` }, input);
  const el = h("div", { class: "k-fd" }, o.hideLabel ? null : h("label", { class: "k-lb", for: id }, o.label), box, err);
  if (o.onSave) input.dataset.was = ""; // what is saved. float.ts looks at it too: Escape brings that back before it closes anything
  input.addEventListener("input", (e) => typed(e, box, () => o.onInput?.(input.value)));
  (input as HTMLElement).addEventListener("keydown", (e) => { if (e.key === "Enter" && !o.rows && !e.isComposing && !e.repeat && own(e, box)) { e.preventDefault(); o.onSubmit?.(input.value); } });
  const set = (p: Partial<{ value: string; disabled: boolean; error: string | null }>) => {
    if (p.value !== undefined && p.value !== input.value) input.value = p.value;
    if (p.value !== undefined && o.onSave) input.dataset.was = p.value;
    if (p.disabled !== undefined) { input.disabled = p.disabled; attr(box, "aria-disabled", p.disabled ? "true" : null); }
    if (p.error !== undefined) {
      if (p.error) msg.textContent = p.error;
      attr(input, "aria-invalid", p.error ? "true" : null); attr(input, "aria-describedby", p.error ? err.id : null);
      if (p.error && err.hidden) void enter(err, { from: "up" });
      else if (!p.error) err.hidden = true;
    }
  };
  set(o);
  if (o.onSave) {
    const save = () => { const v = input.value.trim(), was = input.dataset.was; if (v === was) return; input.dataset.was = v; if (o.onSave!(v) === false) input.dataset.was = was; };
    input.addEventListener("blur", save);
    (input as HTMLElement).addEventListener("keydown", (e) => {
      if (!own(e, box) || e.isComposing) return;
      if (e.key === "Enter" && !o.rows) save();
      else if (e.key === "Escape" && input.value !== input.dataset.was) { e.preventDefault(); e.stopPropagation(); input.value = input.dataset.was!; }
    });
  }
  return { el, input, set };
};

export const searchField: SearchField = (o) => {
  use(CSS);
  let t = 0, last = o.value ?? "";
  const input = h("input", { type: "search", "aria-label": o.label, placeholder: o.placeholder ?? o.label, autocomplete: "off", spellcheck: "false" });
  input.value = last;
  const say = () => { clearTimeout(t); if (input.value !== last) o.onSearch((last = input.value)); };
  const show = () => { const on = input.value !== "", is = !clear.el.hidden && !clear.el.inert; if (on !== is) void (on ? enter(clear.el, { from: "scale" }) : exit(clear.el, { to: "scale", remove: false })); };
  const wipe = () => { input.value = ""; show(); say(); input.focus(); };
  const clear = iconButton({ icon: iClose, label: "Clear", size: "s", onPress: wipe });
  clear.el.hidden = last === "";
  const el = h("label", { class: `k-in k-${o.size ?? "m"}` }, icon(iSearch, 18), input, clear.el);
  input.addEventListener("input", (e) => typed(e, el, () => { show(); clearTimeout(t); t = window.setTimeout(say, 120); }));
  input.addEventListener("keydown", (e) => {
    if (!own(e, el)) return;
    if (e.key === "Enter") say();
    else if (e.key === "Escape" && input.value) { e.preventDefault(); e.stopPropagation(); wipe(); } // first Escape clears, the next one closes the window around it
  });
  return { el, input, set({ value }) { if (value === undefined || value === input.value) return; clearTimeout(t); input.value = last = value; show(); } };
};

export const colorField: ColorField = (o) => {
  use(`.k-co{display:flex;gap:8px;align-items:center}.k-co>input{width:40px;height:40px;padding:0;border:0;border-radius:var(--rx-r2);background:none;cursor:pointer;appearance:none}.k-co>input::-webkit-color-swatch-wrapper{padding:0}.k-co>input::-webkit-color-swatch{border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2)}.k-co>input::-moz-color-swatch{border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2)}.k-co>.k-fd{width:110px}`);
  const pick = h("input", { type: "color", "aria-label": o.label });
  const good = (v: string) => { const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v.trim())?.[1]?.toLowerCase(); return m ? `#${m.length === 3 ? [...m].map((c) => c + c).join("") : m}` : null; };
  const text = textField({ label: `${o.label}, as a code`, hideLabel: true, maxLength: 7, onInput: (v) => { const c = good(v); if (c) { pick.value = c; o.onChange(c); } } });
  // the color it has already is never written back: #ff0 is a good code on the way to #ff0000
  const set = (p: Partial<{ value: string }>) => { const c = p.value === undefined ? null : good(p.value); if (c && c !== pick.value) { pick.value = c; text.set({ value: c }); } };
  pick.addEventListener("input", (e) => { if (!e.isTrusted) return; text.set({ value: pick.value }); o.onChange(pick.value); });
  text.input.addEventListener("blur", () => text.set({ value: pick.value })); // half a code goes back to the last good one
  text.set({ value: pick.value }); set(o);
  return { el: h("div", { class: "k-co" }, pick, text.el), set };
};

export const slider: Slider = (o) => {
  use(CSS);
  const id = uid(), show = o.format ?? String, fill = h("i"), out = h("output", { for: id });
  const input = h("input", { id, type: "range", min: o.min, max: o.max, step: o.step ?? 1, "aria-label": o.hideLabel ? o.label : null });
  const draw = () => {
    const v = Number(input.value), part = (v - o.min) / (o.max - o.min || 1);
    fill.style.translate = `${(part - 1) * 100}% 0`;
    out.textContent = show(v);
    attr(input, "aria-valuetext", show(v));
  };
  const el = h("div", { class: "k-fd" }, h("label", { class: "k-lb", for: id, hidden: o.hideLabel }, o.label, out), h("div", { class: "k-sl" }, h("div", { class: "k-tr" }, fill), input));
  input.addEventListener("input", (e) => { draw(); if (own(e, input)) o.onInput?.(Number(input.value)); });
  input.addEventListener("change", (e) => { if (own(e, input)) o.onChange?.(Number(input.value)); });
  const set = (p: Partial<{ value: number; disabled: boolean }>) => { if (p.value !== undefined) input.value = String(p.value); if (p.disabled !== undefined) input.disabled = p.disabled; draw(); };
  set({ value: o.value, disabled: o.disabled });
  return { el, set };
};
