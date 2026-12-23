// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:186123-186240
// (visual editor: point at a part to see its name, click to edit it, "Properties" beside it, a classic list, unsaved-changes guard), 186090-186110.
// The theme creator. Visual: click a part of the preview, change its colours. Classic: every colour in one list. Roblox changes only on Apply.
import { h } from "../../../core";
import { button, enter, exit, glide, use } from "../../../ui";
import { segments, swap } from "../../../ui/flow.shared";
import { select } from "../../../ui/float.shared";
import { colorField, slider, textField } from "../../../ui/forms.shared";
import { alphaOf, blankPack, changes, clonePack, colorOf, isSet, newHistory, PARTS, partOf, previewModeFor, record, setColor, setMode, setSize, stepLabel, TEXT_ON, toHex, undo, withAlpha, withAlphaOf, words, type Shade } from "./model";
import { COLOR_TOKENS, contrast, isLow, packFile, SIZE_TOKENS, validatePack, wornPalette, type ThemePack } from "./pack.shared";
import { partName, picture } from "./picture";

export interface CreatorOptions {
  start: ThemePack | null; mode: "visual" | "classic";
  /** false: not saved, and the user was told why. */
  apply(pack: ThemePack): Promise<boolean>;
  save(file: Record<string, unknown>): void;
  close(): void;
}

const CSS = `
.pc{display:grid;gap:16px;container-type:inline-size}
.pc-bar{display:flex;flex-wrap:wrap;gap:12px;align-items:end}.pc-bar>:first-child{flex:1 1 200px;max-width:320px}
.pc-work{display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,320px);gap:24px;align-items:start}
@container (max-width:740px){.pc-work{grid-template-columns:minmax(0,1fr)}}
.pc-view{position:relative;container-type:inline-size}
.pc-view[data-visual] [data-part]{cursor:pointer}
.pc-mark{position:absolute;pointer-events:none;border-radius:6px;box-shadow:0 0 0 2px var(--rx-surface-0),0 0 0 4px var(--rx-text-strong)}
.pc-hot{position:absolute;pointer-events:none;border-radius:6px;outline:2px dashed var(--rx-text-strong);outline-offset:1px}
.pc-tag{position:absolute;top:-22px;left:0;padding:0 8px;border-radius:var(--rx-r1);background:var(--rx-text-strong);color:var(--rx-surface-0);font-size:12px;font-weight:600;line-height:20px;white-space:nowrap}
.pc-side{display:grid;gap:20px;align-content:start}.pc-side.pc-long{max-height:560px;overflow:auto;padding:4px;margin:-4px;scrollbar-width:thin}
.pc-side .k-pane{display:grid;gap:20px}
.pc-f{display:grid;gap:6px}.pc-f>header{display:flex;align-items:center;gap:8px;min-height:32px}.pc-f>header>b{flex:1}
.pc-end{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.pc-end>p{flex:1;min-width:120px}
.pc-warn{color:var(--rx-warn)}.pc ul{display:grid;gap:4px}`;

interface Field { readonly el: HTMLElement; show(): void }
const START_SIZE: Readonly<Record<string, number>> = { radius: 8, radiusSmall: 4, pageWidth: 1040 };

export function openCreator(o: CreatorOptions): HTMLElement {
  use(CSS);
  const visual = o.mode === "visual";
  let first = o.start ? clonePack(o.start) : blankPack(), pack = clonePack(first), shade: Shade = first.mode === "dark" ? "dark" : "light", part: string | null = "page", steps = newHistory(), sure = false;
  const now = () => previewModeFor(pack, shade), pic = picture(pack, now());

  // ── one colour or size ──
  const head = (key: string, back: () => void) => {
    const reset = button({ label: "Reset", kind: "quiet", size: "s", onPress: back }), from = h("span", { class: "small muted" }, "Roblox's own");
    return { el: h("header", null, h("b", null, words(key)), from, reset.el), show: (set: boolean) => { reset.el.hidden = !set; from.hidden = set; } };
  };
  function colourField(key: string, owner: string | null): Field {
    const tok = COLOR_TOKENS[key]!, cur = () => colorOf(pack, now(), key), top = head(key, () => edit((p) => setColor(p, now(), key, null), key, owner));
    let using: unknown = null; // the control in use keeps what the user does in it
    const put = (from: string, v: string) => { using = from; edit((p) => setColor(p, now(), key, v), key, owner); using = null; };
    const pick = colorField({ label: words(key), value: toHex(cur()) || "#808080", onChange: (hex) => put("pick", withAlphaOf(hex, cur())) });
    const see = slider({ label: "Opacity", min: 0, max: 100, step: 1, value: 100, format: (v) => `${v}%`, onInput: (v) => put("see", withAlpha(cur(), v / 100)) });
    const note = h("p", { class: "small" });
    const show = () => {
      const v = cur(), on = TEXT_ON[key];
      top.show(isSet(pack, now(), key));
      if (using !== "pick") pick.set({ value: toHex(v) || "#808080" });
      if (using !== "see") see.set({ value: Math.round(alphaOf(v) * 100) });
      see.el.hidden = !v || (using !== "see" && !!on && alphaOf(v) === 1); // see-through text only when the pack has it already
      const r = on ? contrast(v, colorOf(pack, now(), on), colorOf(pack, now(), "background")) : null, low = r !== null && r < 4.5, fixed = low && key === "accentText" ? wornPalette(pack.mode === "both" && now() === "dark" ? pack.darkColors ?? {} : pack.colors, now()).accentText : null;
      note.hidden = r === null;
      note.className = `small ${low ? "pc-warn" : "muted"}`;
      note.textContent = r === null ? "" : `Contrast ${r.toFixed(1)}:1 on ${words(on!).toLowerCase()}.${low ? fixed ? ` Too low to read, so ${fixed === "#ffffff" ? "white" : "black"} is used.` : " Hard to read: 4.5 or more is better." : ""}`;
    };
    const el = h("section", { class: "pc-f", "data-field": key }, top.el, pick.el, see.el, h("p", { class: "small muted" }, tok.desc), note);
    show();
    return { el, show };
  }
  function sizeField(key: string, owner: string | null): Field {
    const t = SIZE_TOKENS[key]!, top = head(key, () => edit((p) => setSize(p, key, null), key, owner)), value = () => pack.sizes[key] ?? START_SIZE[key] ?? t.min;
    const bar = slider({ label: words(key), hideLabel: true, min: t.min, max: t.max, step: key === "pageWidth" ? 10 : 1, value: value(), format: (v) => `${v} px`, onInput: (v) => edit((p) => setSize(p, key, v), key, owner) });
    const out = h("span", { class: "small num" }), show = () => { top.show(key in pack.sizes); bar.set({ value: value() }); out.textContent = `${value()} px`; };
    show();
    return { el: h("section", { class: "pc-f", "data-field": key }, top.el, bar.el, out, h("p", { class: "small muted" }, t.desc)), show };
  }

  // ── the properties beside the preview ──
  let fields: Field[] = [];
  const side = h("div", { class: `pc-side${visual ? "" : " pc-long"}`, role: "group", "aria-label": "Properties" });
  const drawSide = (from: "right" | "fade" = "fade") => {
    const p = visual ? PARTS[part ?? "page"]! : { colors: Object.keys(COLOR_TOKENS), sizes: Object.keys(SIZE_TOKENS) }, who = (k: string) => visual ? part : partOf(k);
    fields = [...p.colors.map((k) => colourField(k, who(k))), ...(p.sizes ?? []).map((k) => sizeField(k, who(k)))];
    void swap(side, fields.map((f) => f.el), { from });
  };

  // ── picking a part ──
  const mark = h("div", { class: "pc-mark" }), tag = h("span", { class: "pc-tag" }), hot = h("div", { class: "pc-hot", hidden: true }, tag), view = h("div", { class: "pc-view", "data-visual": visual || null }, pic.el);
  const partAt = (e: Event) => (e.target as Element | null)?.closest<HTMLElement>("[data-part]") ?? null;
  const choose = (id: string, el = pic.el.dataset.part === id ? pic.el : pic.el.querySelector<HTMLElement>(`[data-part="${id}"]`)) => {
    if (el) glide(mark, el);
    if (id === part) return;
    part = id; which.set({ value: id }); drawSide("right");
  };
  const which = select({ label: "Part", value: part, choices: Object.entries(PARTS).map(([value, p]) => ({ value, label: p.label })), onChange: (v) => choose(v) });
  if (visual) {
    let over: HTMLElement | null = null;
    view.append(hot, mark);
    view.addEventListener("pointermove", (e) => {
      const el = partAt(e);
      if (el === over) return;
      over = el;
      if (!el) { void exit(hot, { to: "fade", remove: false }); return; }
      tag.textContent = partName(el.dataset.part);
      tag.style.top = el.offsetTop < 24 ? "4px" : ""; tag.style.left = el.offsetTop < 24 ? "4px" : "";
      hot.style.width = ""; // it appears on the next part: a sliding box would stretch the name in it
      if (hot.hidden) { hot.hidden = false; void enter(hot, { from: "fade" }); }
      glide(hot, el);
    });
    view.addEventListener("pointerleave", () => { over = null; if (!hot.hidden) void exit(hot, { to: "fade", remove: false }); });
    view.addEventListener("click", (e) => { const el = partAt(e); if (el && e.isTrusted) choose(el.dataset.part!, el); });
    new ResizeObserver(() => { const el = pic.el.dataset.part === part ? pic.el : pic.el.querySelector<HTMLElement>(`[data-part="${part}"]`); if (el) { mark.style.width = ""; glide(mark, el); } }).observe(view); // both go away together
  }

  // ── edits ──
  const said = h("p", { class: "small muted", role: "status" }), notes = h("ul", { class: "small pc-warn", hidden: true });
  const back = button({ label: "Undo", disabled: true, onPress: () => {
    const u = undo(steps), was = pack;
    if (!u) return;
    pack = u.pack; steps = u.history;
    if (pack.mode !== "both") shade = pack.mode;
    const key = changes(was, pack)[0]?.split(".").at(-1), owner = key ? partOf(key) : null;
    if (visual && owner && !(PARTS[part ?? ""]?.colors.includes(key!) || PARTS[part ?? ""]?.sizes?.includes(key!))) choose(owner);
    name.set({ value: pack.name });
    bars(); show(key ? `${words(key)} is as it was.` : "");
    const el = key ? side.querySelector<HTMLElement>(`[data-field="${key}"]`) : null;
    if (el) void enter(el, { from: "fade" });
  } });
  const leave = button({ label: "Close", kind: "quiet", onPress: () => {
    if (!changes(first, pack).length || sure) { o.close(); return; }
    sure = true; leave.set({ label: "Discard changes" }); said.textContent = "Your changes are not applied. Press again to discard them.";
  } });
  const show = (what = "") => {
    pic.set(pack, now());
    for (const f of fields) f.show();
    back.set({ disabled: !steps.past.length });
    sure = false; leave.set({ label: "Close" });
    said.textContent = what;
  };
  function edit(change: (p: ThemePack) => ThemePack | null, key: string, owner: string | null): void {
    const next = change(pack);
    if (!next) return;
    steps = record(steps, pack, stepLabel(key, owner, pack.mode === "both" && COLOR_TOKENS[key] ? now() : undefined));
    pack = next;
    show();
  }

  const name = textField({ label: "Name", value: pack.name, maxLength: 60, onInput: (v) => { steps = record(steps, pack, "Changed name"); pack = { ...pack, name: v }; show(); } });
  const modes = segments({ label: "Made for", value: pack.mode, choices: [{ value: "both", label: "Light and dark" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }], onChange: (m) => {
    steps = record(steps, pack, "Changed mode"); pack = setMode(pack, m); if (m !== "both") shade = m; bars(); show();
  } });
  const shades = segments({ label: "Preview", value: shade, choices: [{ value: "light", label: "Edit light" }, { value: "dark", label: "Edit dark" }], onChange: (s) => { shade = s; show(); } });
  const bars = () => { modes.set({ value: pack.mode }); shades.el.hidden = pack.mode !== "both"; shades.set({ value: now() }); };

  /** Through the same check as a file from a stranger. */
  const checked = (): ThemePack | null => {
    const r = validatePack({ ...packFile(pack), name: pack.name.trim() || "My theme" }), low = r.pack ? r.warnings.filter(isLow) : r.errors;
    notes.hidden = !low.length; notes.replaceChildren(...low.map((w) => h("li", null, w)));
    return r.pack;
  };
  const go = button({ label: "Apply to Roblox", kind: "primary", onPress: () => {
    const p = checked(), sent = pack;
    if (!p) return;
    go.set({ busy: true });
    void o.apply(p).then((ok) => { if (ok) { first = clonePack(sent); if (pack === sent) show("Applied to Roblox."); } }).finally(() => go.set({ busy: false }));
  } });
  const file = button({ label: "Export file", kind: "quiet", onPress: () => { const p = checked(); if (p) o.save(packFile(p)); } });

  bars(); drawSide(); show();
  const all = h("section", { class: "pc", id: "rx-theme-creator", "aria-label": "Theme creator" },
    h("div", { class: "pc-bar" }, name.el, modes.el, shades.el),
    h("div", { class: "pc-work" }, view, h("div", { class: "pc-side" }, visual ? which.el : null, side)),
    notes, h("div", { class: "pc-end" }, said, leave.el, file.el, back.el, go.el));
  const stay = (e: Event) => { if (!all.isConnected) removeEventListener("beforeunload", stay); else if (changes(first, pack).length) e.preventDefault(); }; // the browser asks before a theme is lost
  addEventListener("beforeunload", stay);
  return all;
}
