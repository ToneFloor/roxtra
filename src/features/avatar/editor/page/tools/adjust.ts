// Adapted from RoAvatar (GPL-3.0) src/react/accessoryAdjustment.tsx and avatarAdjustment.tsx@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
// Move, turn or resize one accessory: with the coloured handles in the 3D view, with sliders, or by typing. Always inside Roblox's limits.
import { h } from "../../../../../core";
import { button } from "../../../../../ui";
import { emptyState, segments, skeleton } from "../../../../../ui/flow.shared";
import { slider, textField } from "../../../../../ui/forms.shared";
import { AXES, canRefine, refineBounds, REFINE_DEFAULT, refineOf, withRefine, type Axis, type Refine } from "../../../look/refine";
import { failed, picture } from "../../../view.shared";
import type { Screen } from "../app";
import type { Place } from "../engine";
import { rulesNow } from "../now";

type Mode = "position" | "rotation" | "scale";
const COLOR: Record<Axis, string> = { X: "#d42327", Y: "#08a84b", Z: "#0f5ff3" }, WORDS: Record<Mode, Record<Axis, string>> = { position: { X: "Left and right", Y: "Up and down", Z: "Forward and back" }, rotation: { X: "Tilt", Y: "Turn", Z: "Roll" }, scale: { X: "Size", Y: "Size", Z: "Size" } };
/** Roblox counts left/right and forward/back the other way round than you see it. */
export const flip = (mode: Mode, a: Axis): 1 | -1 => mode === "position" && a !== "Y" ? -1 : 1;
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const svg = (tag: string, props: Record<string, string>) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(props)) e.setAttribute(k, v); return e; };
/** How far along the arrow (in studs) a move of the mouse goes. 0 when the arrow points at the camera. */
export function along(from: Place, to: Place, dx: number, dy: number, long: number): number { const x = to.x - from.x, y = to.y - from.y, len = x * x + y * y; return len < 64 ? 0 : (dx * x + dy * y) / len * long; }
/** Degrees around the ring: the way the mouse goes along the ring where it was taken. */
export function around(ring: readonly Place[], at: Place, dx: number, dy: number): number {
  let best = 0, d = Infinity;
  ring.forEach((p, i) => { const n = Math.hypot(p.x - at.x, p.y - at.y); if (n < d) { d = n; best = i; } });
  const n = ring.length - 1, a = ring[(best - 1 + n) % n]!, b = ring[(best + 1) % n]!, x = b.x - a.x, y = b.y - a.y, len = Math.hypot(x, y);
  return len < 0.5 ? 0 : (dx * x + dy * y) / (len * len) * (720 / n);
}

export const screen: Screen = (e, ctx, arg) => {
  const { store, stage } = e, able = () => store.look.assets.filter((a) => canRefine(e.rules, a.assetType.id));
  let id = typeof arg === "number" ? arg : able()[0]?.id ?? 0, mode: Mode = "position";
  const row = h("div", { class: "cats", role: "toolbar", "aria-label": "Item", style: { padding: "0" } }), body = h("div", { class: "form" }), el = h("div", { class: "form" });
  const item = () => store.look.assets.find((a) => a.id === id), now = (): Refine | null => { const a = item(); return a ? refineOf(a) : null; };
  const put = (r: Refine, done: boolean) => { const w = withRefine(store.look.assets, id, r, e.rules); if ("error" in w) return; if (done) store.edit({ assets: w.assets }); else store.editLive({ assets: w.assets }); };
  const change = (a: Axis, v: number, done: boolean) => { const r = now(); if (!r) return; put({ ...r, [mode]: mode === "scale" ? { X: v, Y: v, Z: v } : { ...r[mode], [a]: v } }, done); };

  let set: (() => void)[] = [];
  function fields(): void {
    const a = item();
    set = [];
    if (!a) { body.replaceChildren(); return; }
    const b = refineBounds(e.rules, a.assetType.name)[mode], axes = mode === "scale" ? ["X" as const] : AXES, unit = mode === "rotation" ? "°" : "";
    body.replaceChildren(...axes.map((x) => {
      const f = mode === "scale" ? 100 : flip(mode, x), lo = Math.min(b[x][0] * f, b[x][1] * f), hi = Math.max(b[x][0] * f, b[x][1] * f), digits = mode === "position" ? 2 : 0, show = () => round((now()?.[mode][x] ?? 0) * f, digits) + 0, label = WORDS[mode][x];
      const s = slider({ label, min: lo, max: hi, step: mode === "position" ? 0.01 : 1, value: show(), format: (v) => mode === "scale" ? `${round(v, 0)}%` : `${round(v, digits)}${unit}`, onInput: (v) => change(x, v / f, false), onChange: (v) => change(x, v / f, true) });
      const t = textField({ label: `${label}, exact`, hideLabel: true, type: "number", value: String(show()), onSubmit: (v) => { const n = Number(v); if (!v.trim() || !Number.isFinite(n)) return t.set({ error: "Type a number" }); t.set({ error: n < lo || n > hi ? `${round(lo)} to ${round(hi)}` : null }); change(x, Math.min(hi, Math.max(lo, n)) / f, true); } });
      set.push(() => { s.set({ value: show() }); if (!t.el.contains((t.input.getRootNode() as ShadowRoot).activeElement)) t.set({ value: String(show()) }); });
      return h("div", { class: "axis", style: { accentColor: COLOR[x] } }, s.el, t.el);
    }), h("div", { class: "actions" }, button({ label: `Reset ${mode === "scale" ? "size" : mode}`, kind: "quiet", onPress: () => { const r = now(); if (r) put({ ...r, [mode]: REFINE_DEFAULT[mode] }, true); } }).el));
  }
  const kind = segments<Mode>({ label: "What to change", value: mode, choices: [{ value: "position", label: "Move" }, { value: "rotation", label: "Turn" }, { value: "scale", label: "Resize" }], onChange: (m) => { mode = m; fields(); stage.engine?.recentre(); handles(); } });
  let shownIds = "";
  /** Without Roblox's limits nothing can be moved, and that is not "Nothing to adjust". */
  function limits(): void {
    el.replaceChildren(skeleton("box", { height: 160 }));
    rulesNow(ctx).then((r) => { e.rules = r; draw(); }, (x: unknown) => { if (!ctx.signal.aborted) el.replaceChildren(failed("Couldn't load what can be adjusted.", x, limits)); });
  }
  function draw(): void {
    if (!e.rules) return;
    const all = able();
    if (!item()) id = all[0]?.id ?? 0;
    const key = `${id} ${all.map((a) => a.id).join()}`;
    if (key === shownIds) { for (const s of set) s(); return; }
    shownIds = key;
    if (!all.length) { el.replaceChildren(emptyState({ title: "Nothing to adjust", text: "Hats, hair and other accessories can be moved, turned and resized. Put one on first." })); return; }
    row.replaceChildren(...all.map((a) => { const b = h("button", { type: "button", class: "mini", "aria-label": a.name, title: a.name, "aria-pressed": String(a.id === id), style: a.id === id ? { boxShadow: "inset 0 0 0 2px var(--rx-brand)" } : {} }, picture(ctx, "assets", a.id)); b.addEventListener("click", (v) => { if (v.isTrusted) { id = a.id; draw(); } }); return b; }));
    el.replaceChildren(row, h("h3", null, item()?.name ?? ""), kind.el, body);
    fields(); handles();
  }

  // ── handles in the 3D view ──
  const over = stage.over, parts = new Map<Axis, { line: SVGElement; hit: SVGElement; dot: SVGElement }>();
  for (const a of AXES) {
    const line = svg("path", { fill: "none", stroke: COLOR[a], "stroke-width": "4", "stroke-linecap": "round", "stroke-linejoin": "round" }), dot = svg("circle", { r: "8", fill: COLOR[a] }), hit = svg("path", { class: "hit" });
    parts.set(a, { line, hit, dot }); over.append(line, dot, hit);
    hit.addEventListener("pointerdown", (ev) => {
      const p = ev as PointerEvent, r = now(), g = stage.handles(id), box = over.getBoundingClientRect();
      if (!p.isTrusted || p.button || !r || !g) return;
      p.preventDefault(); p.stopPropagation(); hit.setPointerCapture(p.pointerId);
      const at = { x: p.clientX - box.left, y: p.clientY - box.top }, start = r[mode === "scale" ? "position" : mode][a], m = mode, ring = g.ring(a), off = new AbortController(), o = { signal: off.signal };
      let v = start, moved = false;
      hit.addEventListener("pointermove", (ev2) => { const q = ev2 as PointerEvent, dx = q.clientX - p.clientX, dy = q.clientY - p.clientY; moved = true;
        v = m === "rotation" ? start + around(ring, at, dx, dy) : start + along(g.origin, g[a], dx, dy, g.long) * flip("position", a); change(a, v, false); }, o);
      const end = (keep: boolean) => { off.abort(); if (moved && keep) change(a, v, true); else store.drop(); };
      hit.addEventListener("pointerup", () => end(true), o); hit.addEventListener("pointercancel", () => end(false), o);
    });
  }
  function handles(): void {
    const g = item() && mode !== "scale" ? stage.handles(id) : null;
    for (const [a, p] of parts) {
      const d = !g ? "" : mode === "rotation" ? `M${g.ring(a).map((q) => `${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join("L")}` : `M${g.origin.x.toFixed(1)} ${g.origin.y.toFixed(1)}L${g[a].x.toFixed(1)} ${g[a].y.toFixed(1)}`;
      for (const x of [p.line, p.hit]) x.setAttribute("d", d);
      p.dot.setAttribute("display", g && mode === "position" ? "" : "none");
      if (g) { p.dot.setAttribute("cx", String(g[a].x)); p.dot.setAttribute("cy", String(g[a].y)); }
    }
  }
  void stage.started.then((g) => { if (!ctx.signal.aborted) ctx.undo(g.onFrame(handles)); }, () => {});
  ctx.undo(() => { store.drop(); over.replaceChildren(); });
  store.on(draw, ctx.signal);
  if (e.rules) draw(); else limits();
  return el;
};
