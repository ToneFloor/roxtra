// The staged editor's picture: Roblox's model of the draft, with handles on the chosen accessory. Moving an accessory turns its part here, so no
// new model is asked for; adding or taking off builds a new one, and the old one stays until it is there.
import { h, type Ctx } from "../../../core";
import { AGAIN } from "../../../core/again";
import { viewer as me } from "../net";
import { mapParts, renderAssets } from "../look/draft";
import { apply, applyGizmo, axisDelta, axisDir, basisFrom, deltaMatrix, IDENT, ringPlane, ringSign, scaleRatio, sweep, type Axis, type Basis, type M4, type Mode, type V3 } from "../look/gizmo";
import { lookToV2 } from "../look/groups";
import { AXES, canRefine, refineBounds, refineOf, REFINE_DEFAULT, type Refine } from "../look/refine";
import { defaultCam, previewCamera } from "../look/thumbcam";
import { loadViewer } from "../public";
import { away, picture } from "../view.shared";
import { asAvatar3dError, definitionKey, plainNote, renderBody } from "../viewer/model.shared";
import type { PartInfo, ViewerHandle } from "../viewer/types";
import type { Stage } from "./state";

type P2 = [number, number];
const SAVED = "This is what is saved. Changes show in 3D.", LOADING = "Loading the 3D preview…";
const COLOR: Record<Axis, string> = { X: "#e5484d", Y: "#30a46c", Z: "#3e7bfa" }, WAIT = 700;
export const MODEL_CSS = `.stage{position:relative;width:100%;aspect-ratio:1/1.08;min-height:240px;max-height:560px;border-radius:var(--rx-r3);overflow:hidden;background:var(--rx-surface-3)}
.stage:fullscreen{aspect-ratio:auto;max-height:none;border-radius:0}
.stage.scene{background:color-mix(in srgb,var(--rx-surface-3) 72%,#d8c7a8)}.stage.scene::before{content:"";position:absolute;inset:66% 0 0;background:color-mix(in srgb,var(--rx-surface-3) 84%,#000)}
.stage>.v,.stage>.pic{position:absolute;inset:0;aspect-ratio:auto;background:none}.stage>svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.stage svg [data-axis]{pointer-events:stroke;cursor:grab;touch-action:none}.stage svg rect[data-axis]{pointer-events:all}
.stage .note{position:absolute;inset:auto 8px 8px;margin:0;text-align:center;font-size:12px;color:var(--rx-text-muted);pointer-events:none}`;
const svgEl = (tag: string, attrs: Record<string, string | number>): SVGElement => { const el = document.createElementNS("http://www.w3.org/2000/svg", tag) as SVGElement; for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v)); return el; };

export type Tool = { mode: Mode; snap: boolean };
export function makeModel(ctx: Ctx, s: Stage, tool: Tool, gizmo: boolean) {
  const svg = svgEl("svg", { "aria-hidden": "true" }), note = h("p", { class: "note", role: "status" }), el = h("div", { class: "stage", "data-rx": "aved-stage" }, svg, note);
  let v: ViewerHandle | null = null, box: HTMLElement | null = null, key = "", want = "", timer: (() => void) | null = null, flat: HTMLElement | null = null, chosen = false /* the flat one, by the user */, framed = false, lost = 0;
  let partOf = new Map<number, string>(), parts = new Map<string, PartInfo>(), shown = new Map<number, Refine>(), basis: Basis = basisFrom([0, 0, 0]), built = () => {}, cancel = () => {};
  const find = (id: number) => s.draft.find((a) => a.id === id), partFor = (id: number) => parts.get(partOf.get(id) ?? "");

  // ── the model ──
  const body = () => { const assets = renderAssets(s.draft, s.base.assets); return { assets, body: renderBody(lookToV2({ ...s.base, assets })) }; };
  const delta = (id: number): M4 => { const a = find(id), p = partFor(id); return a && p ? deltaMatrix(p.center, basis, shown.get(id) ?? REFINE_DEFAULT, refineOf(a)) : IDENT; };
  function place(): void {
    if (!v) return;
    for (const [id, name] of partOf) { const a = find(id), same = !a || JSON.stringify(refineOf(a)) === JSON.stringify(shown.get(id) ?? REFINE_DEFAULT); v.setPartMatrix(name, same ? null : delta(id)); }
    v.setHighlight(partOf.get(s.sel) ?? null);
    handles();
  }
  function draw(): void {
    want = definitionKey(body().body);
    if (want === key) { place(); return; }
    lost = 0; timer?.(); timer = ctx.after(key ? WAIT : 0, () => { void build(); });
  }
  async function build(): Promise<void> {
    const b = body(), mine = definitionKey(b.body);
    if (mine === key) return;
    key = mine; cancel(); // nobody waits for that one any more, and Roblox builds one after the other
    const next = h("div", { class: "v" }), first = !v;
    let made: ViewerHandle | null = null;
    cancel = () => { made?.destroy(); next.remove(); };
    note.textContent = first ? LOADING : "Updating the 3D preview…";
    try {
      const api = await loadViewer();
      if (mine !== key || ctx.signal.aborted) return;
      if (!first) away(next, true);
      el.insertBefore(next, svg);
      made = api.mountViewer(ctx, next, b.body, { parts: true, bare: true, autoRotate: false, rateLimitUi: false, orbit: v?.orbit() ?? null, camera: framed ? previewCamera("fullBody", defaultCam()) : null });
      await made.ready;
    } catch (e) {
      if (mine !== key || ctx.signal.aborted) return;
      cancel(); key = "";
      const err = asAvatar3dError(e), again = err.kind === "rate" ? (err.retryAfter || 30) * 1000 : err.kind === "error" ? AGAIN[lost++] : 0;
      note.textContent = plainNote(err.kind, err.retryAfter);
      if (again) { timer?.(); timer = ctx.after(again, () => { void build(); }); }
      if (first && !chosen) flatten(true, note.textContent);
      return;
    }
    if (mine !== key) return;
    cancel = () => {};
    v?.destroy(); box?.remove();
    v = made; box = next;
    if (first && !chosen) flatten(false); else note.textContent = flat ? SAVED : "";
    away(next, !!flat);
    if (framed) v.setCamera(previewCamera("fullBody", defaultCam()));
    const all = v.parts();
    parts = new Map(all.map((p) => [p.name, p])); partOf = mapParts(all.map((p) => p.name), b.assets); shown = new Map(b.assets.map((a) => [a.id, refineOf(a)]));
    const mid = (k: 0 | 1 | 2) => (all.length ? (Math.min(...all.map((p) => p.min[k])) + Math.max(...all.map((p) => p.max[k]))) / 2 : 0);
    basis = basisFrom([mid(0), mid(1), mid(2)], v.cameraPos());
    el.dataset["parts"] = String(partOf.size); // for the browser checks
    v.onDraw = handles; v.onTap = pick;
    draw(); built();
  }
  /** The saved picture instead of the model. */
  function flatten(on: boolean, why = ""): void {
    flat?.remove(); flat = null; chosen = on && !why;
    const uid = me();
    if (on && uid) el.insertBefore(flat = saved(uid), svg);
    if (box) away(box, on);
    note.textContent = on ? why || SAVED : v ? "" : LOADING;
    handles();
    if (!on && !v) void build(); // it could not be built before
  }
  const saved = (uid: number) => picture(ctx, "users/avatar", uid, "420x420", "Your saved avatar");
  /** The accessory under the pointer: the smallest box on screen that holds the point. */
  function pick(x: number, y: number): void {
    let best = 0, area = Infinity;
    for (const id of partOf.keys()) {
      const p = partFor(id), a = find(id);
      if (!v || !p || !a || !canRefine(s.rules, a.assetType.id)) continue;
      const m = delta(id), pts = Array.from({ length: 8 }, (_, i) => v!.project(...apply(m, [i & 1 ? p.max[0] : p.min[0], i & 2 ? p.max[1] : p.min[1], i & 4 ? p.max[2] : p.min[2]]))).filter((q) => !!q);
      const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && (x1 - x0) * (y1 - y0) < area) { area = (x1 - x0) * (y1 - y0); best = id; }
    }
    s.select(best);
  }

  // ── handles ──
  type Drag = { id: number; axis: Axis; mode: Mode; start: Refine; from: P2; mid: P2; stud: P2; sign: number };
  let drag: Drag | null = null, mid: P2 = [0, 0];
  const lines = new Map<Axis, { stud: P2; sign: number }>();
  function handles(): void {
    const a = find(s.sel), p = partFor(s.sel), clear = () => { if (svg.firstChild) svg.replaceChildren(); };
    if (!gizmo || !v || flat || !a || !p || !canRefine(s.rules, a.assetType.id)) { clear(); return; }
    const at = apply(delta(s.sel), p.center), o = v.project(...at), on = (d: V3, k: number) => v!.project(at[0] + d[0] * k, at[1] + d[1] * k, at[2] + d[2] * k);
    if (!o) { clear(); return; }
    mid = [o[0], o[1]];
    const px = Math.max(...AXES.map((x) => { const e = on(axisDir(basis, x), 1); return e ? Math.hypot(e[0] - o[0], e[1] - o[1]) : 0; }));
    if (px < 1e-3) { clear(); return; }
    const len = 70 / px, out: SVGElement[] = []; // the longest one is about 70 px
    for (const x of AXES) {
      const c = COLOR[x], dir = axisDir(basis, x), e = on(dir, len), one = on(dir, 1);
      if (!e || !one) continue;
      const stud: P2 = [one[0] - o[0], one[1] - o[1]];
      if (tool.mode === "rotate") {
        const [u, w] = ringPlane(basis, x), pts = Array.from({ length: 48 }, (_, i): P2 | null => { const t = (i / 48) * Math.PI * 2, cos = Math.cos(t), sin = Math.sin(t), q = on([u[0] * cos + w[0] * sin, u[1] * cos + w[1] * sin, u[2] * cos + w[2] * sin], len * 0.85); return q && [q[0], q[1]]; }).filter((q) => !!q);
        lines.set(x, { stud, sign: ringSign(pts) });
        const points = pts.map((q) => q.join(",")).join(" ");
        out.push(svgEl("polygon", { points, fill: "none", stroke: c, "stroke-width": 2.5 }), svgEl("polygon", { points, fill: "none", stroke: "transparent", "stroke-width": 14, "data-axis": x }));
        continue;
      }
      lines.set(x, { stud, sign: 1 });
      const dx = e[0] - o[0], dy = e[1] - o[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
      out.push(svgEl("line", { x1: o[0], y1: o[1], x2: e[0], y2: e[1], stroke: c, "stroke-width": 3, "stroke-linecap": "round" }),
        tool.mode === "move" ? svgEl("polygon", { points: `${e[0] + ux * 12},${e[1] + uy * 12} ${e[0] - uy * 6},${e[1] + ux * 6} ${e[0] + uy * 6},${e[1] - ux * 6}`, fill: c }) : svgEl("rect", { x: e[0] - 5, y: e[1] - 5, width: 10, height: 10, rx: 2, fill: c, "data-axis": x }),
        svgEl("line", { x1: o[0], y1: o[1], x2: e[0] + ux * 12, y2: e[1] + uy * 12, stroke: "transparent", "stroke-width": 16, "data-axis": x }));
    }
    svg.replaceChildren(...out);
  }
  const point = (e: PointerEvent): P2 => { const r = svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  ctx.on(svg as unknown as HTMLElement, "pointerdown", (e) => {
    const x = (e.target as Element).closest("[data-axis]")?.getAttribute("data-axis") as Axis | null, a = find(s.sel), l = x && lines.get(x);
    if (!x || !l || !a || !e.isTrusted || e.button || s.busy) return;
    e.preventDefault(); e.stopPropagation();
    drag = { id: a.id, axis: x, mode: tool.mode, start: refineOf(a), from: point(e), mid, stud: l.stud, sign: l.sign };
    s.begin();
  });
  ctx.on(window, "pointermove", (e) => {
    const a = drag && find(drag.id);
    if (!drag || !a) return;
    const p = point(e), d = drag, by = d.mode === "move" ? axisDelta(d.stud, [p[0] - d.from[0], p[1] - d.from[1]]) : d.mode === "rotate" ? sweep(d.mid, d.from, p) * d.sign : scaleRatio(d.mid, d.from, p);
    s.refine(d.id, applyGizmo(d.start, d.mode, d.axis, by, tool.snap !== e.shiftKey, refineBounds(s.rules, a.assetType.name)));
  });
  const drop = () => { if (drag) { drag = null; s.end(); } };
  ctx.on(window, "pointerup", drop); ctx.on(window, "pointercancel", drop);

  s.watch(draw);
  return {
    el, handles, flatten, isFlat: () => !!flat, isFramed: () => framed,
    /** Roblox has a new picture of the avatar. */
    renew(): void { const uid = me(); if (flat && uid) { const old = flat; old.replaceWith(flat = saved(uid)); } },
    /** Framed like the profile picture. */
    frame(on: boolean): void { framed = on; v?.setCamera(on ? previewCamera("fullBody", defaultCam()) : null); },
    reset(): void { v?.resetView(); },
    canMove: (id: number): boolean => partOf.has(id),
    /** After every new model: `canMove` can have changed. */
    onBuilt(run: () => void): void { built = run; },
  };
}
export type Model = ReturnType<typeof makeModel>;
