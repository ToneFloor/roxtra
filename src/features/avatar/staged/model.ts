// The staged editor's picture: Roblox's model of the draft, with handles on the chosen accessory. Moving an accessory turns its part here, so no
// new model is asked for; adding or taking off builds a new one, and the old one stays until it is there.
import { h, type Ctx } from "../../../core";
import { AGAIN } from "../../../core/again";
import { viewer as me } from "../net";
import { mapParts, renderAssets } from "../look/draft";
import { apply, applyGizmo, axisDelta, axisDir, basisFrom, deltaMatrix, IDENT, ringPlane, ringSign, scaleRatio, sweep, type Basis, type M4, type Mode, type V3 } from "../look/gizmo";
import { lookToV2 } from "../look/groups";
import { AXES, canRefine, refineBounds, refineOf, type Axis, type Bounds, type Refine } from "../look/refine";
import { defaultCam, previewCamera } from "../look/thumbcam";
import type { WAsset } from "../look/types";
import { loadViewer } from "../public";
import { away, picture } from "../view.shared";
import { asAvatar3dError, definitionKey, plainNote, renderBody } from "../viewer/model.shared";
import type { PartInfo, ViewerHandle } from "../viewer/types";
import type { Stage } from "./state";

const SAVED = "This is what is saved. Changes show in 3D.", LOADING = "Loading the 3D preview…", WAIT = 700;
const UPDATING = "Loading the new look in 3D…";
/** The feet stand a little below the edge of the floor. The note is on the floor then, so it takes the stronger text color. */
const SCENE_CSS = `.stage.scene{background:color-mix(in srgb,var(--rx-surface-3) 96%,var(--rx-text))}
.stage.scene::before{content:"";position:absolute;inset:80% 0 0;border-top:1px solid var(--rx-line);background:color-mix(in srgb,var(--rx-surface-3) 88%,var(--rx-text))}.stage.scene .note{color:var(--rx-text)}`;
export const MODEL_CSS = `.stage{position:relative;width:100%;aspect-ratio:1/1.08;min-height:240px;max-height:560px;border-radius:var(--rx-r3);overflow:hidden;background:var(--rx-surface-3)}
.stage:fullscreen{aspect-ratio:auto;max-height:none;border-radius:0}
${SCENE_CSS}
.stage>.v,.stage>.pic{position:absolute;inset:0;aspect-ratio:auto;background:none}.stage>svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.stage svg [data-axis]{pointer-events:stroke;cursor:grab;touch-action:none}.stage svg rect[data-axis]{pointer-events:all}
.stage .note{position:absolute;inset:auto 8px 8px;margin:0;text-align:center;font-size:12px;color:var(--rx-text-muted);pointer-events:none}`;

/** As the setting says: X red, Y green, Z blue. Mid tones, seen on light and dark. */
const COLOR: Readonly<Record<Axis, string>> = { X: "#e5383b", Y: "#2b9a4b", Z: "#3b7bf0" };
/** Px from the middle to the end of the longest handle: inside the smallest model box (240 px), and apart enough for a finger. */
const REACH = 64;
/** Px of the arrowhead, its length and half its width. The tip stays inside the round end (12 px) of the wide line that is grabbed. */
const TIP = 11, WING = 7;
type P2 = [number, number];
type Built = { part: PartInfo; was: Refine };
export type Tool = { mode: Mode; snap: boolean };
export function makeModel(ctx: Ctx, s: Stage, tool: Tool) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), note = h("p", { class: "note", role: "status" }), el = h("div", { class: "stage", "data-rx": "aved-stage" }, svg, note);
  svg.setAttribute("aria-hidden", "true");
  let v: ViewerHandle | null = null, box: HTMLElement | null = null, key = "", want = "", timer: (() => void) | null = null, flat: HTMLElement | null = null, chosen = false /* the flat one, by the user */, framed = false, lost = 0;
  let built = () => {}, cancel = () => {};

  // ── the model ──
  const body = () => { const assets = renderAssets(s.draft, s.base.assets); return { assets, body: renderBody(lookToV2({ ...s.base, assets })) }; };
  let basis: Basis = basisFrom([0, 0, 0]);
  /** Item id to its own part and the placement that was built. Items without a part are not in it. */
  const own = new Map<number, Built>();
  function adopt(assets: readonly WAsset[]): void {
    const all = v?.parts() ?? [], names = mapParts(all.map((p) => p.name), assets);
    own.clear();
    for (const a of assets) {
      const part = all.find((p) => p.name === names.get(a.id));
      if (part) own.set(a.id, { part, was: refineOf(a) });
    }
    const halfway = (i: 0 | 1 | 2): number => { const walls = all.flatMap((p) => [p.min[i], p.max[i]]).sort((a, b) => a - b); return ((walls[0] ?? 0) + (walls.at(-1) ?? 0)) / 2; };
    basis = basisFrom([halfway(0), halfway(1), halfway(2)], v?.cameraPos());
    el.dataset["parts"] = String(own.size);
  }
  const canMove = (id: number): boolean => own.has(id);
  /** From where the part was built to where the draft wants it. null: the same place. */
  function shift(id: number): M4 | null {
    const mine = own.get(id), item = mine && s.draft.find((a) => a.id === id);
    if (!item) return null;
    const { part, was } = mine, want = refineOf(item);
    return JSON.stringify(want) === JSON.stringify(was) ? null : deltaMatrix(part.center, basis, was, want);
  }
  function place(): void {
    if (!v) return;
    for (const [id, { part }] of own) v.setPartMatrix(part.name, shift(id));
    v.setHighlight(own.get(s.sel)?.part.name ?? null);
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
    note.textContent = first ? LOADING : UPDATING;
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
    adopt(b.assets);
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
  /** The smallest one under the pointer: small things sit in front of big ones. */
  function pick(x: number, y: number): void {
    let best = 0, least = Infinity;
    for (const [id, { part: p }] of own) {
      const a = s.draft.find((i) => i.id === id);
      if (!a || !canRefine(s.rules, a.assetType.id)) continue;
      const m = shift(id) ?? IDENT, at = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((n) => { const c = v?.project(...apply(m, [(n & 1 ? p.max : p.min)[0], (n & 2 ? p.max : p.min)[1], (n & 4 ? p.max : p.min)[2]])); return c ? [c] : []; });
      const xs = at.map((c) => c[0]), ys = at.map((c) => c[1]), l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys), size = (r - l) * (b - t);
      if (x >= l && x <= r && y >= t && y <= b && size < least) { best = id; least = size; }
    }
    s.select(best);
  }

  // ── handles ──
  /** The chosen accessory's middle on the screen, and how far a stud goes there in any direction. null: no handles. */
  function grip() {
    const a = s.draft.find((x) => x.id === s.sel), p = own.get(s.sel)?.part;
    if (!ctx.get("aved.gizmo") || !v || flat || !a || !p || !canRefine(s.rules, a.assetType.id)) return null;
    const view = v, c = apply(shift(a.id) ?? IDENT, p.center), o = view.project(...c);
    if (!o) return null;
    /** Measured on a tenth: a whole stud can already be behind a near camera. */
    const stud = (d: V3): P2 | null => { const q = view.project(c[0] + d[0] / 10, c[1] + d[1] / 10, c[2] + d[2] / 10); return q && [(q[0] - o[0]) * 10, (q[1] - o[1]) * 10]; };
    const studs = AXES.map((x) => [x, stud(axisDir(basis, x))] as const), longest = Math.max(...studs.map(([, d]) => d ? Math.hypot(...d) : 0));
    if (longest < 1) return null;
    const k = REACH / longest, ring = (x: Axis): P2[] | null => {
      const [p1, p2] = ringPlane(basis, x), d1 = stud(p1), d2 = stud(p2);
      return d1 && d2 && Array.from({ length: 60 }, (_, i): P2 => { const w = i / 30 * Math.PI /* every 6 degrees: no corner to be seen at this size */, x1 = Math.cos(w) * k, x2 = Math.sin(w) * k; return [o[0] + d1[0] * x1 + d2[0] * x2, o[1] + d1[1] * x1 + d2[1] * x2]; });
    };
    return { item: a, o: [o[0], o[1]] as P2, k, studs: new Map(studs), ring };
  }
  const shape = (tag: string, a: Record<string, string | number>) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, x] of Object.entries(a)) e.setAttribute(k, String(x)); return e; };
  function handles(): void {
    const g = grip(), seen: Element[] = [], grab: Element[] = []; // what is grabbed lies over all that is seen
    if (g) for (const x of AXES) {
      const stroke = COLOR[x], d = g.studs.get(x), look = { stroke, fill: "none", "stroke-width": 3, "stroke-linejoin": "round", "stroke-linecap": "round" }, wide = { ...look, stroke: "transparent", "data-axis": x };
      if (tool.mode === "rotate") {
        const points = g.ring(x)?.map((q) => q.map((n) => n.toFixed(1)).join()).join(" ");
        if (points) { seen.push(shape("polygon", { ...look, points })); grab.push(shape("polygon", { ...wide, points, "stroke-width": 16 })); }
        continue;
      }
      if (!d) continue;
      const [x1, y1] = g.o, x2 = x1 + d[0] * g.k, y2 = y1 + d[1] * g.k, len = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / len, uy = (y2 - y1) / len, line = { x1, y1, x2, y2 };
      seen.push(shape("line", { ...look, ...line }), tool.mode === "scale" ? shape("rect", { x: x2 - 6, y: y2 - 6, width: 12, height: 12, rx: 2, fill: stroke })
        : shape("polygon", { fill: stroke, points: [[x2 + ux * TIP, y2 + uy * TIP], [x2 - uy * WING, y2 + ux * WING], [x2 + uy * WING, y2 - ux * WING]].map((q) => q.join()).join(" ") }));
      grab.push(shape("line", { ...wide, ...line, "stroke-width": 24 })); // round ends: it reaches over the tip
    }
    if (seen.length || svg.firstChild) svg.replaceChildren(...seen, ...grab);
  }
  /** In the model's box, like the handles: the page can scroll during a drag. */
  const spot = (e: PointerEvent): P2 => { const r = svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  let drag: { pointer: number; id: number; axis: Axis; mode: Mode; start: Refine; bounds: Bounds; mid: P2; from: P2; last: P2; stud: P2; sign: 1 | -1; turned: number } | null = null;
  ctx.on(el, "pointerdown", (e) => {
    const axis = AXES.find((x) => x === (e.target as Element).getAttribute("data-axis"));
    if (!axis) return;
    e.preventDefault(); e.stopPropagation(); // or the camera would turn too
    const g = grip(), stud = g?.studs.get(axis), ring = tool.mode === "rotate" ? g?.ring(axis) : null, at = spot(e);
    if (drag || !e.isTrusted || e.button || s.busy || !g || !stud) return;
    svg.setPointerCapture(e.pointerId); // the pressed line is drawn anew with every picture, and a finger would be lost with it
    drag = { pointer: e.pointerId, id: g.item.id, axis, mode: tool.mode, start: refineOf(g.item), bounds: refineBounds(s.rules, g.item.assetType.name), mid: g.o, from: at, last: at, stud, sign: ring ? ringSign(ring) : 1, turned: 0 };
    s.begin();
  });
  ctx.on(window, "pointermove", (e) => {
    const d = drag;
    if (!d || e.pointerId !== d.pointer) return;
    const at = spot(e), { axis } = d;
    d.turned += sweep(d.mid, d.last, at); d.last = at; // the angle is added up, not the item's turn: past half a circle it would change its sign
    const a = s.draft.find((x) => x.id === d.id);
    if (!a) return;
    const amount = d.mode === "move" ? axisDelta(d.stud, [at[0] - d.from[0], at[1] - d.from[1]]) : d.mode === "rotate" ? d.turned * d.sign : scaleRatio(d.mid, d.from, at);
    const next = applyGizmo(d.start, d.mode, axis, amount, tool.snap !== e.shiftKey, d.bounds), now = refineOf(a), k = d.mode === "move" ? "position" : "rotation";
    s.refine(d.id, d.mode === "scale" ? { ...now, scale: next.scale } : { ...now, [k]: { ...now[k], [axis]: next[k][axis] } }); // the rest as it is now: it can have changed in another tab
  });
  const drop = (e: PointerEvent) => { if (drag?.pointer === e.pointerId) { drag = null; s.end(); } };
  ctx.on(window, "pointerup", drop); ctx.on(window, "pointercancel", drop);

  s.watch(draw); ctx.watch(["aved.gizmo"], draw);
  return {
    el, handles, flatten, isFlat: () => !!flat, isFramed: () => framed,
    /** Roblox has a new picture of the avatar. */
    renew(): void { const uid = me(); if (flat && uid) { const old = flat; old.replaceWith(flat = saved(uid)); } },
    /** Framed like the profile picture. */
    frame(on: boolean): void { framed = on; v?.setCamera(on ? previewCamera("fullBody", defaultCam()) : null); },
    reset(): void { v?.resetView(); },
    canMove,
    /** After every new model: `canMove` can have changed. */
    onBuilt(run: () => void): void { built = run; },
  };
}
export type Model = ReturnType<typeof makeModel>;
