// Move, turn or resize the chosen accessory: three handles on the model, or sliders with the number beside them. In the draft until Save.
import { h, type Ctx } from "../../../core";
import { button, iconButton } from "../../../ui";
import { segments } from "../../../ui/flow.shared";
import { slider, textField, toggle } from "../../../ui/forms.shared";
import { iClose } from "../../../ui/icons";
import { isDefault, keyTo, SNAP, snapTo, withScale, type Mode } from "../look/gizmo";
import { AXES, AXIS_NAMES, canRefine, ends, flip, refineBounds, refineOf, REFINE_DEFAULT, type Axis, type Refine } from "../look/refine";
import { picture } from "../view.shared";
import type { Model, Tool } from "./model";
import type { Stage } from "./state";

const KIND: Record<Mode, keyof Refine> = { move: "position", rotate: "rotation", scale: "scale" };
export function makeAdjust(ctx: Ctx, s: Stage, m: Model, tool: Tool): HTMLElement {
  const el = h("section", { class: "adjust stack", "aria-label": "Adjust accessory", hidden: true });
  let shown = 0, fill = (_r: Refine) => {};
  const help = h("p", { class: "small muted" }), tell = () => { help.textContent = m.canMove(shown) ? "Drag the handles on the model or use the sliders. Hold Shift to switch snapping." : "The model can't show this one moving. You see it after Save."; };
  m.onBuilt(tell);
  const value = (): Refine | null => { const a = s.draft.find((x) => x.id === shown); return a ? refineOf(a) : null; };

  /** A slider and its number, both ways. */
  function pair(o: { label: string; min: number; max: number; step: number; snap: number; show(v: number): string; read(text: string): number; set(v: number, was?: Refine | null): void }) {
    let typing = false, key = false, open = false, now = 0, stood = 0, was: Refine | null = null; // before the drag: where the bar stood and the exact numbers, which can lie between two of its steps
    const bar = slider({ label: o.label, min: o.min, max: o.max, step: o.step, value: 0, onInput: (v) => { open = v !== stood; s.begin(); o.set(key && tool.snap ? keyTo(now, v, o.snap) : v, open ? null : was); }, onChange: () => { open = false; s.end(); } }), input = bar.el.querySelector("input")!;
    for (const type of ["keydown", "pointerdown"]) ctx.on(input, type, (e) => { key = /^(Arrow|Page)/.test((e as KeyboardEvent).key ?? ""); });
    const box = textField({ label: `${o.label} number`, hideLabel: true, maxLength: 8, onInput: (t) => { const v = o.read(t); if (!t.trim() || !Number.isFinite(v)) return; typing = true; s.begin(); o.set(Math.max(o.min, Math.min(o.max, v))); typing = false; } });
    ctx.on(box.input, "change", () => s.end()); ctx.on(box.input, "blur", () => { s.end(); });
    return { el: h("div", { class: "pair" }, bar.el, box.el), put(v: number) { now = v; bar.set({ value: v }); if (!open) { stood = Number(input.value); was = value(); } if (!typing) box.set({ value: o.show(v) }); } };
  }
  function build(id: number): void {
    const a = s.draft.find((x) => x.id === id);
    shown = id;
    if (!a) return;
    const b = refineBounds(s.rules, a.assetType.name), rows = h("div", { class: "stack" }), changed = h("span", { class: "small muted" });
    const reset = button({ label: "Reset this", size: "s", onPress: () => { const r = value(), k = KIND[tool.mode]; if (r) { s.begin(); s.refine(id, { ...r, [k]: { ...REFINE_DEFAULT[k] } }); s.end(); } } });
    function show(): void {
      const set = (k: "position" | "rotation", x: Axis, v: number, was?: Refine | null) => { const r = value(); if (r) s.refine(id, { ...r, [k]: { ...r[k], [x]: was ? was[k][x] : tool.snap ? snapTo(v, SNAP[k]) : v } }); };
      const num = (t: string) => Number(t.trim().replace(",", ".").replace(/[°%]$/, ""));
      if (tool.mode === "scale") {
        const lo = withScale(REFINE_DEFAULT, 0, b).scale.X, hi = withScale(REFINE_DEFAULT, 99, b).scale.X;
        const p = pair({ label: "Size", min: lo, max: hi, step: 0.005, snap: SNAP.scale, show: (v) => `${Math.round(v * 100)}%`, read: (t) => num(t) / 100, set: (v, was) => { const r = value(); if (r) s.refine(id, was ? { ...r, scale: was.scale } : withScale(r, tool.snap ? snapTo(v, SNAP.scale) : v, b)); } });
        rows.replaceChildren(p.el); fill = ({ scale: s }) => p.put((s.X + s.Y + s.Z) / 3); // as the model shows it
      } else {
        const k = tool.mode === "move" ? "position" : "rotation", turn = k === "rotation";
        const ps = AXES.map((x) => [x, pair({ label: AXIS_NAMES[k][x], min: ends(b, k, x)[0], max: ends(b, k, x)[1], step: turn ? 0.5 : 0.005, snap: SNAP[k], show: (v) => (turn ? `${Math.round(v * 10) / 10}°` : String(Math.round(v * 1000) / 1000)), read: num, set: (v, was) => set(k, x, v * flip(k, x), was) })] as const);
        rows.replaceChildren(...ps.map(([, p]) => p.el)); fill = (r) => { for (const [x, p] of ps) p.put(r[k][x] * flip(k, x)); };
      }
      const base = fill;
      fill = (r) => { base(r); const same = isDefault(r, KIND[tool.mode]); changed.textContent = same ? "" : "Changed"; reset.set({ disabled: same }); };
      const r = value();
      if (r) fill(r);
      m.handles();
    }
    el.replaceChildren(h("div", { class: "row" }, h("span", { class: "thumb" }, picture(ctx, "assets", a.id)), h("span", { class: "what" }, h("b", null, a.name), h("span", { class: "small muted" }, a.assetType.name)), iconButton({ icon: iClose, label: "Close", kind: "quiet", onPress: () => s.select(0) }).el),
      segments<Mode>({ label: "What to change", value: tool.mode, choices: [{ value: "move", label: "Move" }, { value: "rotate", label: "Turn" }, { value: "scale", label: "Resize" }], onChange: (v) => { tool.mode = v; show(); } }).el, rows,
      h("div", { class: "row" }, toggle({ label: "Snap to steps", checked: tool.snap, onChange: (on) => { tool.snap = on; } }).el, changed, h("span", { class: "grow" }), reset.el, button({ label: "Reset all", kind: "quiet", size: "s", onPress: () => { s.begin(); s.refine(id, REFINE_DEFAULT); s.end(); } }).el),
      help);
    tell(); show();
  }
  s.watch(() => {
    const a = s.draft.find((x) => x.id === s.sel), ok = !!a && canRefine(s.rules, a.assetType.id);
    el.hidden = !ok; el.inert = s.busy;
    if (!a || !ok) { shown = 0; return; }
    if (shown !== a.id) build(a.id); else fill(refineOf(a));
  });
  return el;
}
