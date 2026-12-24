// The camera: turning, zooming and moving with the mouse, the profile picture's places, and the glide from one to the next.
import type { PerspectiveCamera } from "three";
import type { Box } from "./kinds";
import { clamp, type V3 } from "./math";

export type Pose = { kind: "head" | "body"; /** Roblox's own camera */ old: boolean; fov: number; turn: number; distance: number };
export type Shot = { eye: V3; at: V3; fov: number };
export const FOV = 55;
const RAD = Math.PI / 180, START = { turn: 28, tilt: 14, far: 7.7 }, GLIDE = 250, NEAR = 1.5, FAR = 40;
const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k], add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const middle = (b: Box): V3 => mix(b.lo, b.hi, 0.5), size = (b: Box): V3 => add(b.hi, b.lo, -1);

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
  let turn = START.turn, tilt = START.tilt, far = START.far, fov = FOV, centre: V3 = [0, 3, 0], shift: V3 = [0, 0, 0], free = false, pose: (() => Shot) | null = null, studio = false;
  let shown: Shot | null = null, from: Shot | null = null, start = 0;
  const dir = (): V3 => { const t = turn * RAD, k = tilt * RAD; return [Math.sin(t) * Math.cos(k), Math.sin(k), -Math.cos(t) * Math.cos(k)]; };
  const goal = (): Shot => { if (pose) return pose(); const at = add(centre, shift); return { at, eye: add(at, dir(), far), fov }; };
  const glide = () => { if (shown && !on.still()) { from = shown; start = performance.now(); } on.moved(); }, setFree = (v: boolean) => { if (free !== v) { free = v; on.free(v); } };
  /** Puts the camera where it belongs now. True while it is on its way. */
  function step(now: number): boolean {
    let s = goal(); const k = from ? clamp((now - start) / GLIDE, 0, 1) : 1;
    if (from && k < 1) { const e = k * k * (3 - 2 * k); s = { at: mix(from.at, s.at, e), eye: mix(from.eye, s.eye, e), fov: from.fov + (s.fov - from.fov) * e }; } else from = null;
    shown = s; camera.position.set(...s.eye); camera.fov = s.fov; camera.up.set(0, 1, 0); camera.lookAt(...s.at); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    return k < 1;
  }
  const listen = <K extends keyof HTMLElementEventMap>(type: K, f: (e: HTMLElementEventMap[K]) => void) => el.addEventListener(type, f, { signal, passive: false });
  let drag: { id: number; move: boolean; x: number; y: number } | null = null;
  listen("pointerdown", (e) => { if (pose || drag) return; drag = { id: e.pointerId, move: e.button === 2 || e.shiftKey || e.ctrlKey || e.metaKey, x: e.clientX, y: e.clientY }; try { el.setPointerCapture(e.pointerId); } catch { /* the pointer is gone already */ } });
  listen("pointermove", (e) => {
    if (!drag || drag.id !== e.pointerId || pose) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; if (!dx && !dy) return; from = null;
    if (drag.move) {
      const k = 2 * far * Math.tan(fov * RAD / 2) / Math.max(1, el.clientHeight), t = turn * RAD, d = dir(), right: V3 = [-Math.cos(t), 0, -Math.sin(t)], up: V3 = [right[1] * d[2] - right[2] * d[1], right[2] * d[0] - right[0] * d[2], right[0] * d[1] - right[1] * d[0]];
      shift = add(add(shift, right, -dx * k), up, -dy * k); const l = Math.hypot(...shift); if (l > FAR / 2) shift = shift.map((v) => v * FAR / 2 / l) as V3; setFree(true);
    } else { turn = (turn - dx * 0.4) % 360; tilt = clamp(tilt + dy * 0.4, -80, 85); }
    on.moved();
  });
  const end = (e: PointerEvent) => { if (drag?.id === e.pointerId) drag = null; }; listen("pointerup", end); listen("pointercancel", end); listen("lostpointercapture", end);
  listen("wheel", (e) => { if (pose) return; e.preventDefault(); from = null; far = clamp(far * Math.exp(clamp(e.deltaY * (e.deltaMode ? 33 : 1), -200, 200) * 0.0015), NEAR, FAR); on.moved(); });
  listen("mousedown", (e) => { if (e.button === 1) e.preventDefault(); }); // the browser's own scrolling
  listen("contextmenu", (e) => e.preventDefault());
  return {
    step, get shown() { return shown ?? goal(); }, get free() { return free; }, get posed() { return !!pose; },
    /** Where the figure's middle is now. */
    follow(c: V3) { centre = c; },
    recentre() { if (free || shift.some(Boolean)) { shift = [0, 0, 0]; setFree(false); } glide(); },
    pose(f: (() => Shot) | null) { pose = f; drag = null; glide(); },
    lens(v: number | null) { const next = v ?? FOV; if (next === fov && studio === (v !== null)) return; far = clamp(far * Math.tan(fov * RAD / 2) / Math.tan(next * RAD / 2), NEAR, FAR * 4); fov = next; studio = v !== null; glide(); },
  };
}
export type View = ReturnType<typeof makeView>;
