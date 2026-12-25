// The camera and the turn of the figure: what the mouse does to them, the profile picture's places, and the glide from one to the next.
import type { PerspectiveCamera } from "three";
import type { Box } from "./kinds";
import { clamp, type V3 } from "./math";

export type Pose = { kind: "head" | "body"; /** Roblox's own camera */ old: boolean; fov: number; turn: number; distance: number };
export type Shot = { eye: V3; at: V3; fov: number };
export const FOV = 55;
const RAD = Math.PI / 180, START = { turn: 28, tilt: 14, far: 7.7 }, GLIDE = 250, NEAR = 1.5, FAR = 40;
const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k], add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const middle = (b: Box): V3 => mix(b.lo, b.hi, 0.5), size = (b: Box): V3 => add(b.hi, b.lo, -1);
/** Degrees, the short way round. */
const near = (d: number) => d - 360 * Math.round(d / 360), wide = (fov: number) => Math.tan(fov * RAD / 2);
/** 0, 0 is in front of the figure, which faces -z; a higher turn is further to the left of the picture. */
const way = (turn: number, tilt: number): V3 => { const t = turn * RAD, k = tilt * RAD; return [Math.sin(t) * Math.cos(k), Math.sin(k), -Math.cos(t) * Math.cos(k)]; };
const polar = (s: Shot): V3 => { const d = add(s.eye, s.at, -1), l = Math.hypot(...d); return [Math.atan2(d[0], -d[2]) / RAD, Math.asin(d[1] / l) / RAD, l]; };
/** On the way from one shot to the next: around what is looked at, never through the figure. */
function between(a: Shot, b: Shot, k: number): Shot { const p = polar(a), q = polar(b), at = mix(a.at, b.at, k), [turn, tilt, far] = mix(p, [p[0] + near(q[0] - p[0]), q[1], q[2]], k); return { at, eye: add(at, way(turn, tilt), far), fov: a.fov + (b.fov - a.fov) * k }; }

/** Where the profile picture is taken from; `mid` is the middle of the bare head. The body is measured (MEASURED.md): Roblox's own camera exactly, the own settings for people without an emote; with one the height at rest fits best (1 to 3% off).
 *  Roblox's own headshot (measured on 9 pictures, lens within 1.5 degrees): the camera always stands 3 studs in front of the middle of the head. What is worn on the head only opens the lens, from 30 to 100 degrees,
 *  and lifts the aim; `reach` is how far that goes up and to the side (figure.ts). A higher turn goes to the viewer's right. */
export function poseShot(p: Pose, all: Box, head: Box, mid: V3, tall: number, reach: number): Shot {
  const box = p.kind === "head" ? head : all, at = middle(box), s = size(box);
  if (p.old && p.kind === "body") return { at, eye: add(at, [-0.4056, 0.4056, -0.8192], Math.hypot(...s) / 2 / Math.sin(35 * RAD)), fov: 70 };
  if (p.old) { const open = Math.min(1, reach / 3) ** 2; return { at: [mid[0], mid[1] + open / 2, mid[2]], eye: add(mid, [0, 0, -3]), fov: 30 + 70 * open }; }
  const t = p.turn * RAD, k = 15 * RAD, dir: V3 = p.kind === "body" ? [-Math.sin(t), Math.sin(k) * Math.cos(t), -Math.cos(k) * Math.cos(t)] : [-Math.sin(t), 0, -Math.cos(t)], far = 1.1 * (p.kind === "body" ? tall : s[1]) / 2 / Math.tan(p.fov * RAD / 2) * (p.kind === "head" ? p.distance : 1);
  return { at, eye: add(at, dir, far), fov: p.fov };
}

export function makeView(el: HTMLElement, camera: PerspectiveCamera, on: { moved(): void; free(on: boolean): void; still(): boolean }, signal: AbortSignal) {
  let /** the figure's own turn, in degrees: higher brings its front to the right */ spin = 0, turn = START.turn, tilt = START.tilt, far = START.far, fov = FOV, centre: V3 = [0, 3, 0], shift: V3 = [0, 0, 0], free = false, pose: (() => Shot) | null = null, studio = false;
  type Now = Shot & { spin: number }; let shown: Now | null = null, from: Now | null = null, start = 0;
  const goal = (): Now => { if (pose) return { ...pose(), spin: 0 }; const at = add(centre, shift); return { at, eye: add(at, way(turn, tilt), far), fov, spin }; }; // a picture is taken of a figure that faces ahead
  const glide = () => { if (shown && !on.still()) { from = shown; start = performance.now(); } on.moved(); }, setFree = (v: boolean) => { if (free !== v) { free = v; on.free(v); } };
  /** Puts the camera where it belongs now. True while it is on its way. */
  function step(now: number): boolean {
    let s = goal(); const k = from ? clamp((now - start) / GLIDE, 0, 1) : 1;
    if (from && k < 1) { const e = k * k * (3 - 2 * k); s = { ...between(from, s, e), spin: from.spin + near(s.spin - from.spin) * e }; } else from = null;
    shown = s; camera.position.set(...s.eye); camera.fov = s.fov; camera.up.set(0, 1, 0); camera.lookAt(...s.at); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    return k < 1;
  }
  const listen = <K extends keyof HTMLElementEventMap>(type: K, f: (e: HTMLElementEventMap[K]) => void) => el.addEventListener(type, f, { signal, passive: false });
  const twist = (by: number) => { if (pose) return; from = null; spin = near(spin + by); setFree(true); on.moved(); };
  let drag: { id: number; does: "twist" | "orbit" | "slide"; x: number; y: number } | null = null;
  listen("pointerdown", (e) => { if (pose || drag) return; drag = { id: e.pointerId, does: e.button === 1 || e.shiftKey || e.ctrlKey || e.metaKey ? "slide" : e.button === 2 ? "orbit" : "twist", x: e.clientX, y: e.clientY }; try { el.setPointerCapture(e.pointerId); } catch { /* the pointer is gone already */ } });
  listen("pointermove", (e) => {
    if (!drag || drag.id !== e.pointerId || pose) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; if (!dx && !dy) return;
    if (drag.does === "twist") { if (dx) twist(dx * 0.4); return; } // the front of the figure goes where the pointer goes
    from = null; setFree(true);
    if (drag.does === "slide") {
      const k = 2 * far * wide(fov) / Math.max(1, el.clientHeight), t = turn * RAD, d = way(turn, tilt), right: V3 = [-Math.cos(t), 0, -Math.sin(t)], up: V3 = [right[1] * d[2] - right[2] * d[1], right[2] * d[0] - right[0] * d[2], right[0] * d[1] - right[1] * d[0]];
      shift = add(add(shift, right, -dx * k), up, -dy * k); const l = Math.hypot(...shift); if (l > FAR / 2) shift = shift.map((v) => v * FAR / 2 / l) as V3;
    } else { turn = (turn + dx * 0.4) % 360; tilt = clamp(tilt + dy * 0.4, -80, 85); }
    on.moved();
  });
  const end = (e: PointerEvent) => { if (drag?.id === e.pointerId) drag = null; }; listen("pointerup", end); listen("pointercancel", end); listen("lostpointercapture", end);
  listen("wheel", (e) => { if (pose) return; e.preventDefault(); from = null; far = clamp(far * Math.exp(clamp(e.deltaY * (e.deltaMode ? 33 : 1), -200, 200) * 0.0015), NEAR, FAR); on.moved(); });
  listen("mousedown", (e) => { if (e.button === 1) e.preventDefault(); }); // the browser's own scrolling
  listen("contextmenu", (e) => e.preventDefault());
  return {
    step, get shown() { return shown ?? goal(); }, twist, get free() { return free; }, get posed() { return !!pose; },
    /** Where the figure's middle is now. */
    follow(c: V3) { centre = c; },
    recentre() { spin = 0; ({ turn, tilt } = START); far = clamp(START.far * wide(FOV) / wide(fov), NEAR, FAR * 4); shift = [0, 0, 0]; setFree(false); glide(); },
    pose(f: (() => Shot) | null) { pose = f; drag = null; glide(); },
    lens(v: number | null) { const next = v ?? FOV; if (next === fov && studio === (v !== null)) return; far = clamp(far * wide(fov) / wide(next), NEAR, FAR * 4); fov = next; studio = v !== null; glide(); },
  };
}
export type View = ReturnType<typeof makeView>;
