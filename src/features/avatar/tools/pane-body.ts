// Exact body scales and colours, and R6 or R15. Only what you changed is in the request's plan; the rest stays as Roblox has it at that moment.
import { h } from "../../../core";
import { button } from "../../../ui";
import { segments } from "../../../ui/flow.shared";
import { slider, textField } from "../../../ui/forms.shared";
import { COLOR_LABEL, type AvatarType, type Colors, type Edit, type Look, type Scales } from "../api/avatar.shared";
import { askAndWear, toneOf } from "../ask.shared";
import { redraw } from "../classic/page.shared";
import { EDITABLE_SCALES, nameOfHex, parseColor, scaleRule, validateScales } from "../look/body";
import { COLOR_KEYS, type ColorKey, type ScaleKey } from "../look/types";
import type { Pane } from "./panel";
import { preview } from "./preview";

type Draft = { type: AvatarType | null; scales: Partial<Record<ScaleKey, string>>; colors: Partial<Record<ColorKey, string>> };
const SCALE_LABEL: Partial<Record<ScaleKey, string>> = { bodyType: "Body type" }, two = (n: number) => String(Math.round(n * 100) / 100);

export const pane: Pane = (ctx, d) => {
  const draft = d.keep<Draft>("body", () => ({ type: null, scales: {}, colors: {} })), view = preview(ctx), form = h("div", { class: "stack" }), errors = h("p", { class: "small bad", role: "alert" });
  const go = button({ label: "Review and change", kind: "primary", onPress: () => { void apply(); } }), reset = button({ label: "Undo changes", kind: "quiet", onPress: () => { draft.type = null; draft.scales = {}; draft.colors = {}; build(); } });
  const palette = () => d.rules?.bodyColorsPalette ?? [];
  let shown: Look | null = null;

  /** The draft on top of `cur`, and what is wrong with it. */
  function on(cur: Look, of = draft): { look: Look; wrong: string[] } {
    const wrong: string[] = [], look: Look = { ...cur, type: of.type ?? cur.type };
    if (Object.keys(of.scales).length) {
      if (!cur.scales) wrong.push("Your body scales couldn't be read.");
      else { const v = validateScales(of.scales, cur.scales, d.rules); look.scales = v.scales as Scales; wrong.push(...v.errors); }
    }
    const colors = Object.entries(of.colors) as [ColorKey, string][];
    if (colors.length && !cur.colors) wrong.push("Your body colors couldn't be read.");
    else if (colors.length && cur.colors) {
      const next: Colors = { ...cur.colors };
      for (const [k, text] of colors) { const p = parseColor(text, palette()); if (p.ok) next[k] = p.hex; else wrong.push(`${COLOR_LABEL[k]}: ${p.error}`); }
      look.colors = next;
    }
    return { look, wrong };
  }
  function show(): void {
    if (!d.look) return;
    const { look, wrong } = on(d.look), any = !!draft.type || Object.keys(draft.scales).length + Object.keys(draft.colors).length > 0;
    errors.textContent = wrong.join(" ");
    go.set({ disabled: !any || wrong.length > 0 }); reset.set({ disabled: !any });
    view?.show(look);
  }
  function build(): void {
    const l = shown = d.look;
    if (!l) return;
    const scales = l.scales, colors = l.colors, label = (k: ScaleKey) => SCALE_LABEL[k] ?? k[0]!.toUpperCase() + k.slice(1);
    const scaleRow = (k: ScaleKey, now: number) => {
      const r = scaleRule(k, d.rules), v = draft.scales[k] ?? two(now), set = (text: string) => { if (text.trim() === two(now)) delete draft.scales[k]; else draft.scales[k] = text; show(); };
      const box = textField({ label: `${label(k)} value`, hideLabel: true, value: v, maxLength: 6, onInput: (t) => { const n = Number(t.replace(",", ".")); if (t.trim() && Number.isFinite(n)) bar.set({ value: Math.min(r.max, Math.max(r.min, n)) }); set(t); } });
      const bar = slider({ label: label(k), min: r.min, max: r.max, step: r.increment || 0.01, value: Number(v.replace(",", ".")) || now, onInput: (n) => { box.set({ value: two(n) }); set(two(n)); } });
      return h("div", { class: "exact" }, bar.el, box.el);
    };
    const colorRow = (k: ColorKey, now: string) => {
      const dot = h("i", { class: "dot" }), hint = h("span", { class: "small muted" });
      const paint = (text: string) => { const p = parseColor(text, palette()); if (p.ok) dot.style.background = p.hex; hint.textContent = p.ok ? nameOfHex(p.hex, palette()) ?? "" : ""; };
      const f = textField({ label: COLOR_LABEL[k], value: draft.colors[k] ?? now, maxLength: 40, onInput: (t) => { if (t.trim().toLowerCase() === now.toLowerCase()) delete draft.colors[k]; else draft.colors[k] = t; paint(t); show(); } });
      paint(draft.colors[k] ?? now);
      return { f, paint, el: h("div", { class: "colorline" }, dot, f.el, hint), k };
    };
    const rows = colors ? COLOR_KEYS.map((k) => colorRow(k, colors[k])) : [];
    const all = textField({ label: "All parts", placeholder: "#FF8800, 194 or a color's name", maxLength: 40, onInput: (t) => {
      const p = parseColor(t, palette());
      all.set({ error: !t.trim() || p.ok ? null : p.error });
      if (p.ok) { for (const r of rows) { r.f.set({ value: p.hex }); r.paint(p.hex); if (colors && colors[r.k].toLowerCase() === p.hex.toLowerCase()) delete draft.colors[r.k]; else draft.colors[r.k] = p.hex; } show(); }
    } });
    form.replaceChildren(
      segments<AvatarType>({ label: "Avatar type", value: draft.type ?? l.type ?? "R15", choices: [{ value: "R6", label: "R6" }, { value: "R15", label: "R15" }], onChange: (t) => { draft.type = t === l.type ? null : t; show(); } }).el,
      h("p", { class: "small muted" }, "R6 has six body parts, R15 has 15. Some items fit only one of them."),
      h("h3", null, "Body scales"), ...(scales ? [...EDITABLE_SCALES.map((k) => scaleRow(k, scales[k])), h("p", { class: "small muted" }, `Depth ${two(scales.depth)} follows from the others.`)] : [h("p", null, "Your body scales couldn't be read.")]),
      h("h3", null, "Body colors"), ...(colors ? [all.el, ...rows.map((r) => r.el)] : [h("p", null, "Your body colors couldn't be read.")]));
    show();
  }
  async function apply(): Promise<void> {
    const sent = structuredClone(draft), edit: Edit = (cur) => { const r = on(cur, sent); return r.wrong.length ? { error: r.wrong.join(" ") } : r.look; };
    go.set({ busy: true });
    const r = await askAndWear(ctx, { title: "Change your body?", confirm: "Change it", edit }).finally(() => go.set({ busy: false }));
    if (!r.text) return;
    if (r.state === "done") {
      // what was moved while it was saved stays, to be saved next
      if (draft.type === sent.type) draft.type = null;
      for (const part of ["scales", "colors"] as const) { const now: Record<string, string> = draft[part]; for (const [k, v] of Object.entries(sent[part])) if (now[k] === v) delete now[k]; }
      build(); redraw();
    }
    d.say(r.text, toneOf(r));
  }
  const body = (l: Look | null) => l && JSON.stringify([l.type, l.scales, l.colors]);
  d.watch(ctx, () => { if (body(d.look) !== body(shown)) build(); else show(); }); // the same body: the field in use stays. The palette can come later
  return h("div", { class: "cols" }, view?.el ?? null, h("div", { class: "stack" }, form, errors, h("div", { class: "row" }, reset.el, go.el)));
};
