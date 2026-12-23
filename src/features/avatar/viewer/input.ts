// Turning, moving and zooming by mouse, finger and keyboard. It changes `spin`; the view decides when to draw.
export type Spin = { yaw: number; pitch: number; zoom: number; /** Speed after letting go, per ms. */ vy: number; vp: number };
export const clampPitch = (p: number): number => Math.max(-1.5, Math.min(1.5, p));
const clampZoom = (z: number) => Math.max(0.06, Math.min(3, z));

type Hooks = { /** Taken hold of. */ grab(): void; draw(): void; /** All fingers off. */ drop(): void; reset(): void; tap(x: number, y: number): void;
  /** The model follows the pointer by this many px. Without it only the left button works, so a card keeps its own clicks. */ pan?(dx: number, dy: number): void };
/** Returns whether it is held right now. */
export function control(canvas: HTMLCanvasElement, spin: Spin, on: Hooks, signal: AbortSignal): () => boolean {
  const held = new Map<number, { x: number; y: number }>();
  let gap = 1, zoom = 1, last = 0, lastTap = 0, turned = false, moving = false, from = { t: 0, x: 0, y: 0 };
  const spread = () => { const [a, b] = [...held.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) || 1 : 1; };
  const listen = <K extends keyof HTMLElementEventMap>(type: K, run: (e: HTMLElementEventMap[K]) => void) => canvas.addEventListener(type, run, { signal, passive: false });
  listen("pointerdown", (e) => {
    if (e.button > (on.pan ? 2 : 0)) return;
    moving = !!on.pan && (e.button === 2 || e.shiftKey); // as in Blender: the middle button turns, with Shift it moves
    canvas.setPointerCapture(e.pointerId);
    held.set(e.pointerId, { x: e.clientX, y: e.clientY });
    spin.vy = spin.vp = last = 0;
    on.grab();
    if (held.size === 1) { turned = false; from = { t: e.timeStamp, x: e.clientX, y: e.clientY }; } else { gap = spread(); zoom = spin.zoom; turned = true; }
  });
  listen("pointermove", (e) => {
    const p = held.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > 8) turned = true;
    if (held.size > 1) spin.zoom = clampZoom(zoom * gap / spread());
    else if (moving) on.pan?.(dx, dy);
    else {
      const dt = last ? Math.max(1, e.timeStamp - last) : 16;
      last = e.timeStamp;
      spin.yaw -= dx * 0.01; spin.pitch = clampPitch(spin.pitch + dy * 0.01);
      spin.vy = 0.7 * spin.vy - 0.3 * dx * 0.01 / dt; spin.vp = 0.7 * spin.vp + 0.3 * dy * 0.01 / dt;
    }
    on.draw();
  });
  const up = (e: PointerEvent) => {
    if (!held.delete(e.pointerId) || held.size) return;
    if (!last || e.timeStamp - last > 90) spin.vy = spin.vp = 0; // held still before letting go: no swing
    on.drop();
    if (e.type !== "pointerup" || turned || e.timeStamp - from.t > 500) return;
    if (e.pointerType === "touch") { const twice = e.timeStamp - lastTap < 350; lastTap = twice ? 0 : e.timeStamp; if (twice) return on.reset(); }
    const r = canvas.getBoundingClientRect();
    on.tap(e.clientX - r.left, e.clientY - r.top);
  };
  listen("pointerup", up);
  listen("pointercancel", up);
  if (on.pan) { listen("contextmenu", (e) => e.preventDefault()); listen("mousedown", (e) => { if (e.button === 1) e.preventDefault(); }); } // no menu after moving, no scroll mark
  listen("dblclick", (e) => { e.preventDefault(); on.reset(); });
  listen("wheel", (e) => { e.preventDefault(); spin.zoom = clampZoom(spin.zoom * Math.exp(e.deltaY * 0.0012)); on.draw(); });
  listen("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key, go = on.pan && e.shiftKey && ({ ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] } as Record<string, [number, number]>)[k];
    if (go) on.pan!(...go);
    else if (k === "ArrowLeft") spin.yaw += 0.15; else if (k === "ArrowRight") spin.yaw -= 0.15;
    else if (k === "ArrowUp") spin.pitch = clampPitch(spin.pitch + 0.1); else if (k === "ArrowDown") spin.pitch = clampPitch(spin.pitch - 0.1);
    else if (k === "+" || k === "=") spin.zoom = clampZoom(spin.zoom / 1.15); else if (k === "-") spin.zoom = clampZoom(spin.zoom * 1.15);
    else if (k === "Home" || k === "0") { e.preventDefault(); return on.reset(); }
    else return;
    e.preventDefault(); on.draw();
  });
  return () => held.size > 0;
}
