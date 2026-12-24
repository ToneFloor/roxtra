// The theme creator: a small drawn Roblox page and the colors and sizes beside it. Roblox itself changes only on Apply.
// Only panel.ts opens it, by a dynamic import on the press.
import { h } from "../../../core";
import { button, enter, glide, real, use } from "../../../ui";
import { select } from "../../../ui/float.shared";
import { segments, swap } from "../../../ui/flow.shared";
import { colorField, slider, textField } from "../../../ui/forms.shared";
import { blankPack, changes, clonePack, colorOf, fieldName, groupOf, isSet, newHistory, opacityOf, PARTS, partOf, previewModeFor, record, setColor, setMode, setSize, solid, stepLabel, TEXT_ON, undo, unseen, withAlphaOf, withOpacity, type Shade } from "./model";
import { COLOR_TOKENS, contrastOn, isLow, LIMITS, packFile, SIZE_TOKENS, validatePack, wornPalette, type ThemePack } from "./pack.shared";
import { partName, picture } from "./picture";

export interface CreatorOptions {
  /** null: a blank pack. */ start: ThemePack | null; mode: "visual" | "classic";
  /** false: not saved, and the user knows why. */ apply(pack: ThemePack): Promise<boolean>;
  save(file: Record<string, unknown>): void; close(): void;
}

const GREY = "#969696"; // the well of a color only the browser knows
// Side by side only when the creator itself has room: it also stands in Roblox's narrower settings
const CSS = `
.pc{display:grid;gap:12px;container-type:inline-size}
.pc-bar,.pc-do{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center}.pc-bar>.k-fd{flex:1;min-width:160px;max-width:320px}
.pc-say{min-height:20px}.pc-say>ul{display:grid;gap:4px;max-height:160px;margin-top:4px;overflow-y:auto}.pc-warn{color:var(--rx-warn)}
.pc-work{display:grid;gap:20px;align-items:start}
.pc-view{position:relative;min-width:0;container-type:inline-size}.pc-view[data-visual]>.pk-pic{cursor:pointer}
.pc-mark,.pc-hot,.pc-tag{position:absolute;pointer-events:none}
.pc-mark,.pc-hot{border-radius:6px;outline:3px solid var(--rx-text);outline-offset:-1px;box-shadow:0 0 0 4px var(--rx-surface-0),inset 0 0 0 2px var(--rx-surface-0)}.pc-hot{outline-style:dashed}
.pc-tag{max-width:100%;padding:2px 8px;border-radius:var(--rx-r1);background:var(--rx-text-strong);color:var(--rx-surface-0);font-size:12px;line-height:16px;font-weight:600;white-space:nowrap}
.pc-side{display:grid;gap:16px;min-width:0}.pc-side>.k-se{justify-self:start}
.pc-list,.pc-list>.k-pane{display:grid;gap:20px}
.pc-long{position:relative;max-height:min(60vh,560px);padding:2px 12px 2px 2px;overflow-y:auto}
.pc-f{display:grid;gap:6px}.pc-f,.pc-bar>*{scroll-margin:calc(var(--rx-top,0px) + 8px) 0 8px}
.pc-f>header{display:flex;flex-wrap:wrap;gap:0 8px;align-items:center;min-height:32px}.pc-f>header>span{flex:1}
@media (min-width:761px){@container (min-width:700px){.pc-work{grid-template-columns:minmax(0,1fr) 300px}.pc-view{position:sticky;top:calc(var(--rx-top,0px) + 8px)}}}`;

type Row = { key: string; el: HTMLElement; draw(): void };
const choices = <V extends string>(words: Readonly<Record<V, string>>): { value: V; label: string }[] => (Object.keys(words) as V[]).map((value) => ({ value, label: words[value] }));
/** A slider and its input, which is called `name`: the visible label is the same in every field. */
function dial(name: string, o: Parameters<typeof slider>[0]) {
  const bar = slider(o), input = bar.el.querySelector("input")!;
  input.setAttribute("aria-label", name);
  return { bar, input };
}

export function openCreator(o: CreatorOptions): HTMLElement {
  use(CSS);
  const visual = o.mode === "visual";
  let saved = clonePack(o.start ?? blankPack()), draft = saved, past = newHistory(); // a change makes a new pack, so both can start as one
  let shade: Shade = previewModeFor(draft, "light"), part = "page", rows: Row[] = [], asked = false;
  let run = 0; // part of every step's name: a new number starts a new step, also for the same field
  const dirty = () => changes(saved, draft).length > 0;

  // ── one change, one step ──
  function change(next: ThemePack | null, field: string): void {
    if (!next || unseen(draft, next, shade, field)) return;
    past = record(past, draft, `${stepLabel(field, partOf(field), shade)}/${run}`);
    draft = next;
    const back = undo(past); // dragged back to where it began: no step, or Undo would seem to do nothing
    if (back && unseen(back.pack, draft, shade, field)) { past = back.history; draft = back.pack; }
    say(""); draw();
  }
  /** A step of its own, whatever stands before and after it. */
  const alone = (next: ThemePack | null, field: string) => { run++; change(next, field); run++; };

  // ── the fields ──
  function row(key: string, reset: () => void, desc: string, ...body: HTMLElement[]) {
    const label = fieldName(key), state = h("span", { class: "small muted" });
    // the button goes with the press: the focus stays in this field
    const back = button({ label: "Reset", size: "s", kind: "quiet", onPress: () => { reset(); el.focus({ preventScroll: true }); } });
    back.el.setAttribute("aria-label", `Reset ${label}`);
    const el = h("div", { class: "pc-f", "data-field": key, role: "group", "aria-label": label, tabindex: -1 }, h("header", null, h("b", null, label), state, back.el), ...body, h("p", { class: "small muted" }, desc));
    return { el, own: (mine: boolean) => { state.textContent = mine ? "This theme's" : "Roblox's own"; back.el.hidden = !mine; } };
  }
  function colorRow(key: string): Row {
    const label = fieldName(key), ground = TEXT_ON[key], color = () => colorOf(draft, shade, key);
    const put = (to: string) => change(setColor(draft, shade, key, to), key);
    const well = colorField({ label, value: solid(color()) || GREY, onChange: (hex) => put(withAlphaOf(hex, color())) });
    const { bar: sheer, input: percent } = dial(`${label}, opacity`, { label: "Opacity", value: opacityOf(color()) ?? 100, min: 0, max: 100, onInput: (to) => put(withOpacity(color(), to)), format: (n) => n + "%" });
    const read = h("p", { class: "small", hidden: true });
    const r = row(key, () => alone(setColor(draft, shade, key, null), key), COLOR_TOKENS[key]!.desc, well.el, sheer.el, read);
    const showSheer = (inUse: boolean) => { const a = opacityOf(color()); sheer.el.hidden = a === null || (!!ground && !inUse && !(isSet(draft, shade, key) && a < 100)); };
    sheer.el.addEventListener("focusout", () => showSheer(false));
    const drawRead = () => {
      const pal = draft[groupOf(draft, shade)] ?? {}, n = ground ? contrastOn(pal, shade, key, ground) : null;
      read.hidden = n === null;
      if (n === null) return;
      const used = key === "accentText" ? wornPalette(pal, shade).accentText : undefined, swapped = !!used && used !== color();
      read.classList.toggle("pc-warn", n < 4.5);
      // cut, not rounded: 4.46 must not read as a good 4.5
      read.textContent = `${(Math.floor(n * 10) / 10).toFixed(1)}:1 on ${fieldName(ground!).toLowerCase()}${n >= 4.5 ? "" : swapped ? `. Hard to read, so Roblox gets ${solid(used) === "#000000" ? "black" : "white"} text here` : ". Hard to read"}`;
    };
    const draw = () => {
      const c = color(), a = opacityOf(c);
      r.own(isSet(draft, shade, key));
      well.set({ value: solid(c) || GREY });
      if (a !== null && Number(percent.value) !== a) sheer.set({ value: a });
      showSheer(!sheer.el.hidden && sheer.el.matches(":focus-within")); // also at 100, while it is in use
      drawRead();
    };
    draw();
    return { key, el: r.el, draw };
  }
  function sizeRow(key: string): Row {
    const t = SIZE_TOKENS[key]!, value = () => draft.sizes[key] ?? parseInt(t.def); // "8 to 12" starts at 8, as the drawing does
    // the words come from the pack: a slider in steps can't stand on every width a file may hold
    const { bar, input } = dial(fieldName(key), {
      label: "Size", value: value(), format: () => `${value()} px`, onInput: (px) => change(setSize(draft, key, px), key),
      min: t.min, max: t.max, step: t.max > 1000 ? 20 : 1, // a page is too wide to go by single pixels
    });
    const r = row(key, () => alone(setSize(draft, key, null), key), t.desc, bar.el);
    const draw = () => { r.own(key in draft.sizes); bar.set(Number(input.value) === draft.sizes[key] ? {} : { value: value() }); };
    draw();
    return { key, el: r.el, draw };
  }
  const build = (colors: readonly string[], sizes: readonly string[] = []) => (rows = [...colors.map(colorRow), ...sizes.map(sizeRow)]).map((r) => r.el);

  // ── the preview ──
  const over = (cls: string) => h("div", { class: cls, hidden: true });
  const pic = picture(draft, shade), mark = over("pc-mark"), hot = over("pc-hot"), tag = over("pc-tag");
  const view = h("div", { class: "pc-view", "data-visual": visual ? "" : null, "aria-hidden": "true" }, pic.el, visual ? [mark, hot, tag] : null); // the drop-down is the way without a mouse
  let spot: HTMLElement | null = null, aimed: HTMLElement | null = null;
  const under = (e: Event) => (e.target as Element).closest<HTMLElement>("[data-part]");
  /** Some parts are drawn more than once, and a narrow preview leaves some out. */
  const find = (id: string) => [pic.el, ...pic.el.querySelectorAll<HTMLElement>("[data-part]")].find((x) => x.dataset.part === id && x.offsetWidth) ?? null;
  const outline = (line: HTMLElement, on: HTMLElement | null) => { line.hidden = !on?.offsetWidth; if (on && !line.hidden) glide(line, on); else line.style.width = ""; };
  function point(to: HTMLElement | null): void {
    aimed = to;
    outline(hot, to);
    tag.hidden = hot.hidden;
    if (!to || tag.hidden) return;
    tag.textContent = partName(to.dataset.part);
    const { offsetLeft: x, offsetTop: y, offsetHeight: tall } = to, high = tag.offsetHeight, below = y + tall + 6;
    // above the part, else under it, else in its upper corner
    const top = y >= high + 6 ? y - high - 6 : below + high <= view.offsetHeight ? below : y + 6;
    Object.assign(tag.style, { left: `${Math.max(0, Math.min(x, view.offsetWidth - tag.offsetWidth))}px`, top: `${top}px` });
  }
  const list = h("div", { class: visual ? "pc-list" : "pc-list pc-long" });
  function choose(id: string, at: HTMLElement | null = find(id)): void {
    spot = at;
    outline(mark, spot);
    if (id === part) return;
    part = id;
    picker.set({ value: id });
    void swap(list, build(PARTS[id]!.colors, PARTS[id]!.sizes));
  }
  const names = Object.fromEntries(Object.keys(PARTS).map((id) => [id, partName(id)]));
  const picker = select({ label: "Part of the page", hideLabel: true, size: "s", choices: choices(names), value: part, onChange: (id) => choose(id) });
  if (visual) {
    pic.el.addEventListener("pointerover", (e) => { if (e.isTrusted) point(under(e)); });
    pic.el.addEventListener("pointerleave", () => point(null));
    pic.el.addEventListener("click", (e) => { const at = under(e); if (at && real(e)) choose(at.dataset.part!, at); });
    // the first size, another width, put back into the page: the outlines jump, they don't glide
    new ResizeObserver(() => {
      mark.style.width = hot.style.width = "";
      if (!spot?.offsetWidth) spot = find(part);
      outline(mark, spot); point(aimed);
    }).observe(pic.el);
  }
  list.append(...(visual ? build(PARTS[part]!.colors, PARTS[part]!.sizes) : build(Object.keys(COLOR_TOKENS), Object.keys(SIZE_TOKENS))));

  // ── name and modes ──
  const name = textField({ label: "Name", hideLabel: true, size: "s", placeholder: "Name of the theme", maxLength: LIMITS.name, value: draft.name, onInput: (v) => change({ ...draft, name: v }, "name") });
  const modes = segments({ label: "Roblox modes", size: "s", choices: choices<ThemePack["mode"]>({ light: "Light only", dark: "Dark only", both: "Both modes" }), value: draft.mode, onChange: (to) => alone(setMode(draft, to), "mode") });
  const shades = segments({ label: "Colors to edit", size: "s", choices: choices<Shade>({ light: "Edit light", dark: "Edit dark" }), value: shade, onChange: (to) => { shade = to; draw(); } });

  // ── messages and buttons ──
  const status = h("div", { class: "pc-say small", role: "status" });
  /** The question of Close stands here too: another line takes it away, so the button is an ordinary Close again. */
  function say(text: string, notes: string[] = []): void {
    asked = false;
    closer.set({ label: "Close" });
    status.replaceChildren(...(text ? [h("p", null, text)] : []), ...(notes.length ? [h("ul", null, ...notes.map((n) => h("li", { class: "pc-warn" }, n)))] : []));
  }
  const letters = (text: string) => text.split(/\s/).join(""); // spaces are only tidied, that is no loss
  /** The draft through the same check as a stranger's file. Everything that would be lost or is hard to read is in `notes`. */
  function checked(): { pack: ThemePack; notes: string[] } | null {
    if (!draft.name.trim()) change({ ...draft, name: blankPack().name }, "name");
    const { pack, errors, warnings } = validatePack(draft);
    if (!pack) { say("This theme can't be used yet:", errors); return null; }
    const notes = [...warnings.filter((w) => !isLow(w)), ...warnings.filter(isLow)];
    if (letters(pack.name) !== letters(draft.name)) notes.unshift(`The name is saved as "${pack.name}": some characters can't be used in it.`);
    return { pack, notes };
  }
  const undoer = button({ label: "Undo", size: "s", kind: "quiet", disabled: true, onPress: () => {
    const back = undo(past);
    if (!back) return;
    const all = changes(draft, back.pack), what = all.includes("mode") ? "mode" : all[0] ?? "", [set, key] = what.split(".");
    past = back.history; draft = back.pack; run++;
    if (key && set !== "sizes" && draft.mode === "both") shade = set === "darkColors" ? "dark" : "light"; // never undo out of sight
    const shown = PARTS[part]!;
    if (visual && key && !shown.colors.includes(key) && !shown.sizes?.includes(key)) choose(partOf(key) ?? part);
    draw();
    const el = key ? rows.find((r) => r.key === key)?.el : what === "name" ? name.el : modes.el;
    if (el) { el.scrollIntoView({ block: "nearest" }); void enter(el, { from: "fade" }); }
    say(key ? `${fieldName(key)}${set !== "sizes" && draft.mode === "both" ? ` (${shade})` : ""} is back to what it was.` : what === "name" ? "The name is back to what it was." : "The modes are back to what they were.");
  } });
  const apply = button({ label: "Apply to Roblox", size: "s", kind: "primary", onPress: async () => {
    const good = checked(), sent = draft; // no change ever writes into a pack, so this one stays as it was sent
    if (!good) return;
    run++; // what comes now is a step of its own
    say("");
    apply.set({ busy: true });
    let ok = false;
    try { ok = await o.apply(good.pack); } catch { say("Couldn't apply the theme. Try again."); } finally { apply.set({ busy: false }); }
    if (!ok) return;
    saved = sent;
    draw();
    say(dirty() ? "The theme is on as it was when you pressed Apply. What you changed since then is not on yet." : `${good.pack.name} is on.`, good.notes);
  } });
  const saver = button({ label: "Save as a file", size: "s", onPress: () => { const good = checked(); if (good) { say(good.notes.length ? "Saved, with notes:" : "", good.notes); o.save(packFile(good.pack)); } } });
  const closer = button({ label: "Close", size: "s", onPress: (e) => {
    if (dirty() && !asked) { say("Your changes are not on Roblox yet. Press again to throw them away."); asked = true; closer.set({ label: "Discard changes" }); return; }
    if (asked && e.detail > 1) return; // the second half of a double click has read nothing
    removeEventListener("beforeunload", leaving);
    o.close();
  } });
  // Roblox may take the element out and put it back, so the listener stays; out of the page for good it asks nothing
  const leaving = (e: BeforeUnloadEvent) => { if (dirty() && el.isConnected) e.returnValue = "unsaved"; /* any text makes the browser ask, old ones too */ };

  /** Everything follows the draft. The kit leaves a control alone that says it already. */
  function draw(): void {
    shade = previewModeFor(draft, shade);
    pic.set(draft, shade);
    for (const r of rows) r.draw();
    name.set({ value: draft.name });
    modes.set({ value: draft.mode });
    shades.set({ value: shade });
    shades.el.hidden = draft.mode !== "both";
    undoer.set({ disabled: !past.past.length });
    if (dirty()) addEventListener("beforeunload", leaving); else removeEventListener("beforeunload", leaving);
  }
  const el = h("section", { class: "pc", id: "rx-theme-creator", "aria-label": "Theme creator" },
    h("div", { class: "pc-do" }, undoer.el, saver.el, closer.el, apply.el), status,
    h("div", { class: "pc-bar" }, name.el, modes.el, shades.el),
    h("div", { class: "pc-work" }, view, h("div", { class: "pc-side" }, visual ? picker.el : null, list)));
  draw();
  return el;
}
