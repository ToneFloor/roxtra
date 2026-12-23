// One 3D view in a box. It costs nothing while nothing moves: it draws only when something changed, is on screen, and the tab is visible.
import { h, setting } from "../../../core";
import { button, enter, isStill, mount } from "../../../ui";
import { IDENT, lookAt, makePainter, openGl, persp, times, type M4, type View } from "./gl";
import { clampPitch, control, type Spin } from "./input";
import { asAvatar3dError, Avatar3dError, plainNote } from "./model.shared";
import { fitDistance, initialOrbit } from "./obj";
import type { Scene } from "./scene";
import type { Orbit, PartInfo, PreviewCam, ViewerApi, ViewerHandle, ViewerSource } from "./types";

const CSS = `
.rx,.rx-v3d{height:100%}
.rx-v3d{position:relative;overflow:hidden;border-radius:inherit;container-type:inline-size}
canvas{display:block;width:100%;height:100%;cursor:grab;touch-action:none}
canvas:active{cursor:grabbing}
canvas:focus-visible{outline-offset:-2px}
.rx-3d-bar{position:absolute;inset:auto var(--rx-s2) var(--rx-s2);display:flex;gap:var(--rx-s1);align-items:center;pointer-events:none}
.rx-3d-bar>*{pointer-events:auto}
.rx-3d-hint{flex:1;pointer-events:none;color:var(--rx-text-muted);font-size:12px;line-height:16px}
.rx-3d-msg{position:absolute;inset:0;display:flex;flex-direction:column;gap:var(--rx-s3);align-items:center;justify-content:center;padding:var(--rx-s3);text-align:center;color:var(--rx-text-muted)}
@container (width < 440px){.rx-3d-hint{display:none}.rx-3d-bar{justify-content:center}}`;
const FOV = Math.PI / 6, AUTO_MS = 20_000, LOST_MS = 5_000;
const LABEL = "3D avatar. Drag or use arrow keys to rotate, hold Shift to move, scroll or +/- to zoom, double-click to reset.";

/** Boxes of the model's groups, for the editor's handles. */
function partsOf(scene: Scene): PartInfo[] {
  const by = new Map<string, PartInfo>();
  for (const b of scene.mesh.batches) {
    const name = b.group ?? "", p = by.get(name) ?? { name, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], center: [0, 0, 0], tris: 0 };
    by.set(name, p);
    p.tris += b.count / 3;
    for (let i = 0; i < b.count; i++) for (const k of [0, 1, 2] as const) { const v = b.data[i * 8 + k]!; if (v < p.min[k]) p.min[k] = v; if (v > p.max[k]) p.max[k] = v; }
    p.center = [(p.min[0] + p.max[0]) / 2, (p.min[1] + p.max[1]) / 2, (p.min[2] + p.max[2]) / 2];
  }
  return [...by.values()];
}

export const makeViewer = (scenes: (source: ViewerSource, byGroup: boolean) => { scene: Promise<Scene>; release(): void }): ViewerApi => ({
  mountViewer(ctx, box, source, opts = {}) {
    const off = new AbortController(), signal = AbortSignal.any([ctx.signal, off.signal]), host = h("div", { style: { display: "block", height: "100%", borderRadius: "inherit" } });
    box.append(host);
    const view = h("div", { class: "rx-v3d" });
    mount(host, { css: CSS, signal }).box.append(view);
    const moved = new Map<string, M4>(), spin: Spin & Orbit = { yaw: 0, pitch: 0, zoom: 1, pan: [0, 0, 0], vy: 0, vp: 0 };
    let cam: PreviewCam | null = opts.camera ?? null, lit: string | null = null, parts: PartInfo[] = [], eye: [number, number, number] | null = null;
    let seen: { proj: M4; view: M4; w: number; h: number } | null = null, redraw = () => {}, reset = () => {};
    const say = (...kids: (Node | string)[]) => { view.replaceChildren(h("div", { class: "rx-3d-msg", role: "status" }, ...kids)); };
    const cancelled = () => { if (signal.aborted) throw new Avatar3dError("error", "cancelled"); };

    /** Counts down, then waits for a press: a build request never repeats by itself. */
    const waitForPress = (seconds: number) => new Promise<void>((go) => {
      let left = Math.max(1, Math.round(seconds || 30));
      const line = h("span"), again = button({ label: "Try again", size: "s", disabled: true, onPress: () => { stop(); go(); } });
      const draw = () => { line.textContent = left > 0 ? `Roblox limits how often 3D models can be built. Try again in ${left} s.` : "Roblox is ready to build the 3D model again."; again.set({ disabled: left > 0 }); };
      const timer = setInterval(() => { left--; draw(); if (left <= 0) clearInterval(timer); }, 1000), stop = () => clearInterval(timer);
      signal.addEventListener("abort", () => { stop(); go(); }, { once: true });
      draw(); say(line, again.el);
    });

    /** A reload that fails ends here again: the view must not vanish without a word. */
    const paused = (why: string): void => say(why, button({ label: "Reload 3D view", size: "s", onPress: () => { view.replaceChildren(); open().catch((e: unknown) => { const x = asAvatar3dError(e); if (!signal.aborted) paused(plainNote(x.kind, x.retryAfter)); }); } }).el);
    async function open(): Promise<void> {
      const canvas = h("canvas", { tabindex: opts.preview ? "-1" : "0", role: "img", "aria-label": LABEL }), gl = openGl(canvas);
      if (!gl) throw new Avatar3dError("nowebgl");
      signal.addEventListener("abort", () => gl.getExtension("WEBGL_lose_context")?.loseContext(), { once: true });
      let scene: Scene;
      for (;;) {
        cancelled();
        say(typeof source === "string" ? "Loading 3D model…" : "Asking Roblox to build the 3D model…");
        const s = scenes(source, !!opts.parts);
        signal.addEventListener("abort", s.release, { once: true });
        try { scene = await s.scene; break; } catch (e) {
          s.release(); cancelled();
          const x = asAvatar3dError(e);
          if (x.kind !== "rate" || opts.rateLimitUi === false) throw x;
          await waitForPress(x.retryAfter);
        }
      }
      cancelled();
      let paint = makePainter(gl, scene);

      const { mesh } = scene, { min, max } = mesh, start = initialOrbit(mesh, scene.camera), { center: c, size } = start, at = scene.camera?.position;
      const home: Orbit = { yaw: start.yaw, pitch: start.pitch, zoom: 1, pan: [0, 0, 0] };
      Object.assign(spin, home, opts.orbit);
      eye = at ? [at.x, at.y, at.z] : null;
      if (opts.parts) parts = partsOf(scene);

      /** The free view, or the fixed camera of the thumbnail tool: the whole body, or a box around the head, filling the picture. */
      function look(aspect: number): { eye: [number, number, number]; to: [number, number, number]; fov: number; dist: number } {
        let to: [number, number, number] = [c.x + spin.pan[0], c.y + spin.pan[1], c.z + spin.pan[2]], { yaw, pitch } = spin, fov = FOV;
        let dist = fitDistance(min, max, FOV, aspect, 1.18 + Math.abs(pitch) * 0.9) * spin.zoom; // tilted, the head comes nearer: more room
        if (cam) {
          to = [c.x, c.y, c.z];
          const hh = (max.y - min.y) * 0.22, head = cam.framing === "headshot", ext = head ? [hh * 1.2, hh, hh * 1.2] : [max.x - min.x, max.y - min.y, max.z - min.z];
          if (head) to = [c.x, max.y - hh / 2, c.z];
          fov = cam.fov * Math.PI / 180; yaw = home.yaw + cam.yaw * Math.PI / 180; pitch = cam.pitch * Math.PI / 180;
          dist = Math.hypot(...ext) / 2 / Math.max(1e-6, Math.sin(fov / 2)) * cam.distanceScale;
          Object.assign(canvas.dataset, { fov: cam.fov, camYaw: cam.yaw, framing: cam.framing, camDist: cam.distanceScale });
        }
        const flat = dist * Math.cos(pitch);
        return { eye: [to[0] + flat * Math.sin(yaw), to[1] + dist * Math.sin(pitch), to[2] + flat * Math.cos(yaw)], to, fov, dist };
      }
      const radius = Math.min(Math.max((max.x - min.x) * 0.55, size * 0.22), size * 0.45);
      let frames = 0;
      const draw = () => {
        const dpr = Math.min(devicePixelRatio || 1, 2), px = (n: number) => Math.min(2048, Math.max(1, Math.round(n * dpr))), w = px(canvas.clientWidth), hh = px(canvas.clientHeight);
        if (canvas.width !== w || canvas.height !== hh) { canvas.width = w; canvas.height = hh; }
        const l = look(w / hh), now: View = {
          proj: persp(l.fov, w / hh, Math.min(size * 0.05, l.dist * 0.1), size * 30 + l.dist), view: lookAt(l.eye, l.to), at: [c.x, min.y + size * 0.004, c.z],
          radius: [radius, Math.max((max.z - min.z) * 0.9, radius * 0.8)], strength: 0.4 * Math.max(0, Math.min(1, 1 + spin.pitch * 4)), moved, lit,
        };
        paint(now);
        seen = { proj: now.proj, view: now.view, w: canvas.clientWidth, h: canvas.clientHeight };
        Object.assign(canvas.dataset, { frames: ++frames, yaw: spin.yaw.toFixed(3), pitch: spin.pitch.toFixed(3), dist: l.dist.toFixed(3), zoom: spin.zoom.toFixed(3), pan: spin.pan.map((v) => (v / size).toFixed(3)).join() });
        try { handle.onDraw?.(); } catch { /* an overlay never stops the view */ }
      };

      // ── moving ──
      let raf = 0, last = 0, dirty = false, lost = false, visible = true, pointed = false, turning = (opts.autoRotate ?? true) && !isStill(), until = performance.now() + AUTO_MS;
      let back: { t: number; from: Orbit } | null = null;
      const lighter = setting("perf.lighter"); // then the idle turn runs only under the pointer
      const idles = () => turning && !isHeld() && (!lighter || pointed);
      const moves = () => !cam && (!!back || spin.vy !== 0 || spin.vp !== 0 || idles());
      const kick = () => { if (!raf && visible && !document.hidden && !lost && !signal.aborted && (dirty || moves())) raf = requestAnimationFrame(tick); };
      redraw = () => { dirty = true; kick(); };
      const auto = button({ label: turning ? "Pause rotation" : "Auto-rotate", size: "s", kind: "quiet", pressed: turning, onPress: () => turn(!turning) });
      const turn = (on: boolean) => { turning = on; until = performance.now() + AUTO_MS; auto.set({ label: on ? "Pause rotation" : "Auto-rotate", pressed: on }); kick(); };
      const tick = (now: number) => {
        raf = 0; dirty = false;
        if (signal.aborted) return;
        const dt = last ? Math.min(now - last, 50) : 16;
        last = now;
        if (back) {
          const k = Math.min(1, (now - back.t) / 320), e = 1 - (1 - k) ** 3, f = back.from, dy = home.yaw - f.yaw;
          spin.yaw = f.yaw + Math.atan2(Math.sin(dy), Math.cos(dy)) * e; spin.pitch = f.pitch + (home.pitch - f.pitch) * e; spin.zoom = f.zoom + (1 - f.zoom) * e; spin.pan = [f.pan[0] * (1 - e), f.pan[1] * (1 - e), f.pan[2] * (1 - e)];
          if (k >= 1) { Object.assign(spin, home); back = null; }
        } else if (!isHeld() && !cam) {
          const slow = Math.exp(-dt / 260), rest = (v: number) => Math.abs(v * slow) < 2e-5 ? 0 : v * slow;
          spin.yaw += spin.vy * dt; spin.pitch = clampPitch(spin.pitch + spin.vp * dt); spin.vy = rest(spin.vy); spin.vp = rest(spin.vp);
          if (idles() && !spin.vy && !spin.vp) { if (now > until) turn(false); else spin.yaw += 0.0005 * dt; }
        }
        draw();
        if (moves()) kick(); else last = 0;
      };
      reset = () => { spin.vy = spin.vp = 0; if (isStill()) Object.assign(spin, home); else back = { t: performance.now(), from: handle.orbit() }; last = 0; redraw(); };
      const isHeld = control(canvas, spin, {
        grab: () => { back = null; }, draw: () => redraw(), reset: () => reset(),
        drop: () => { until = performance.now() + AUTO_MS; last = 0; redraw(); },
        tap: (x, y) => { try { handle.onTap?.(x, y); } catch { /* the caller's own */ } },
        ...(opts.preview ? {} : { pan: (dx: number, dy: number) => {
          if (cam) return;
          const { yaw, pitch, pan } = spin, l = look(canvas.clientWidth / canvas.clientHeight), px = 2 * l.dist * Math.tan(l.fov / 2) / canvas.clientHeight, sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), x = -dx * px, y = dy * px;
          const far = (v: number) => Math.max(-size, Math.min(size, v)); // never so far that the model is lost
          spin.pan = [far(pan[0] + x * cy - y * sp * sy), far(pan[1] + y * Math.cos(pitch)), far(pan[2] - x * sy - y * sp * cy)];
          if (turning) turn(false); // it would turn the detail out of sight
          redraw();
        } }),
      }, signal);
      view.addEventListener("pointerenter", () => { pointed = true; kick(); }, { signal });
      view.addEventListener("pointerleave", () => { pointed = false; }, { signal });

      // ── the graphics card can drop a page's 3D at any time ──
      let lostTimer = 0;
      canvas.addEventListener("webglcontextlost", (e) => {
        if (signal.aborted) return;
        e.preventDefault(); lost = true; cancelAnimationFrame(raf); raf = 0;
        lostTimer = window.setTimeout(() => paused("3D view paused (graphics context lost)."), LOST_MS);
      }, { signal });
      canvas.addEventListener("webglcontextrestored", () => { clearTimeout(lostTimer); lost = false; paint = makePainter(gl, scene); redraw(); }, { signal });

      const io = new IntersectionObserver((list) => { if (!box.isConnected) return handle.destroy(); visible = !!list.at(-1)?.isIntersecting; last = 0; if (visible) redraw(); }), ro = new ResizeObserver(() => redraw());
      io.observe(view); ro.observe(canvas);
      document.addEventListener("visibilitychange", () => { last = 0; redraw(); }, { signal });
      signal.addEventListener("abort", () => { io.disconnect(); ro.disconnect(); clearTimeout(lostTimer); cancelAnimationFrame(raf); }, { once: true });

      canvas.dataset.tris = String(mesh.tris);
      const bare = opts.preview || opts.bare;
      view.replaceChildren(canvas, ...(bare ? [] : [h("div", { class: "rx-3d-bar" }, h("span", { class: "rx-3d-hint" }, "Drag to rotate, Shift + drag to move, scroll or pinch to zoom"), button({ label: "Reset view", size: "s", kind: "quiet", onPress: () => reset() }).el, auto.el)]));
      void enter(canvas, { from: "fade" });
      draw();
      kick();
    }

    const handle: ViewerHandle = {
      ready: Promise.resolve().then(open).catch((e: unknown) => { handle.destroy(); throw asAvatar3dError(e); }),
      parts: () => parts,
      setPartMatrix(name, m) { if (m) moved.set(name, m === IDENT ? IDENT : new Float32Array(m)); else moved.delete(name); redraw(); },
      setHighlight(name) { lit = name; redraw(); },
      project(x, y, z) {
        if (!seen) return null;
        const p = times(seen.proj, times(seen.view, [x, y, z, 1]));
        return p[3] <= 1e-6 ? null : [(p[0] / p[3] * 0.5 + 0.5) * seen.w, (0.5 - p[1] / p[3] * 0.5) * seen.h, p[2] / p[3]];
      },
      cameraPos: () => eye,
      orbit: () => ({ yaw: spin.yaw, pitch: spin.pitch, zoom: spin.zoom, pan: spin.pan }),
      onDraw: null, onTap: null,
      resetView: () => reset(),
      setCamera(next) { cam = next; spin.vy = spin.vp = 0; redraw(); },
      destroy: () => off.abort(),
    };
    handle.ready.catch(() => {}); // the caller may look later
    return handle;
  },
});
