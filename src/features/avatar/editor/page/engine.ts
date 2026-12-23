// The one door between the editor and our 3D engine (../engine). No other file of the page may use three.js or the engine.
import { AmbientLight, Color, ColorManagement, DirectionalLight, Mesh, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, Scene, ShadowMaterial, Vector3, WebGLRenderer } from "three";
import { isStill } from "../../../../ui";
import { asking } from "../../../../ui/window.shared";
import type { WAsset } from "../../look/types";
import { bounds, makeStore, type Shown } from "../engine/figure";
import type { Figure } from "../engine/kinds";
import { makeLink } from "../engine/link";
import { HEADSHOT, LIGHT, makeLights } from "../engine/material";
import type { V3 } from "../engine/math";
import { makeMotion, type Moment, type Play } from "../engine/motion";
import { askNames } from "../engine/names";
import { openSaved, savedForm, type LocalJson } from "../engine/pack";
import { makeView, poseShot, type Pose } from "../engine/view";
import type { Doc } from "./state";

export type { LocalJson } from "../engine/pack";
export type { Pose } from "../engine/view";
export type { Moment, Move, Play } from "../engine/motion";
export type Options = { effects: boolean; muted: boolean; exact: boolean; dark: boolean };
/** CSS pixels from the top left of the box. */
export type Place = { x: number; y: number };
export type Handles = { origin: Place; X: Place; Y: Place; Z: Place; ring(axis: "X" | "Y" | "Z"): Place[]; long: number };
export type Studio = { fov: number; sun: { color: string; power: number }; moon: { color: string; power: number }; ambient: boolean; shadow: boolean; clear: boolean; back: string };
export type Said = { state: "loading" | "ready" | "error"; text?: string };
export const SUN = LIGHT.sun, MOON = LIGHT.moon, BACK = { dark: "#1b1c1f", light: "#f2f2f3" };

const NO_BODY = "Couldn't load the body.", NO_ITEM = "Couldn't load an item. It may be deleted, or the connection is bad.", NO_3D = "This browser couldn't start 3D", NO_PICTURE = "The picture couldn't be made";
const AWAKE = 20_000, AWAKE_STILL = 1500, STEP = 0.1, SLICE = 8, PATIENCE = 1500, SMALL = 150, TURNS = 48;
const EMPTY: ReturnType<typeof bounds> = { mid: [0, 4.6, 0], box: { lo: [-2, 0, -1], hi: [2, 5, 1] }, head: { lo: [-0.6, 4, -0.6], hi: [0.6, 5.2, 0.6] } };
const pause = (ms = 0) => new Promise<void>((ok) => { setTimeout(ok, ms); });

export async function startEngine(box: HTMLElement, o: Options, say: (s: Said) => void, signal: AbortSignal) {
  signal.throwIfAborted();
  ColorManagement.enabled = false; // every colour here is as the screen shows it, like Roblox's own pictures
  let gl: WebGLRenderer; try { gl = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" }); } catch { throw new Error(NO_3D); }
  const end = new AbortController(), dead = end.signal, scene = new Scene(), camera = new PerspectiveCamera(50, 1, 0.1, 400), lights = makeLights(), store = makeStore(lights, Math.min(8, gl.capabilities.getMaxAnisotropy()));
  const sun = new DirectionalLight(0xffffff, 1), shade = new ShadowMaterial({ opacity: 0.28 }), floor = new Mesh(new PlaneGeometry(80, 80), shade);
  gl.shadowMap.enabled = true; gl.shadowMap.type = PCFSoftShadowMap; gl.shadowMap.autoUpdate = false; sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 4; Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 60 });
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(sun, sun.target, floor, new AmbientLight(0xffffff, 0));
  gl.domElement.style.cssText = "display:block;width:100%;height:100%"; box.append(gl.domElement);

  let opts = { ...o }, now: Shown | null = null, seq = 0, newest = 0, doc: Doc | null = null, awake = 0, frame = 0, nap = 0, dirty = true, last = 0, studio: Studio | null = null, posed: Pose | null = null, stood = false, w = 1, h = 1;
  const watchers = new Set<() => void>(), freeWatchers = new Set<(on: boolean) => void>(), making = new Map<number, (f: Figure | null, why?: "body" | "item") => void>(), lost = new WeakMap<WAsset[], number[]>();
  const draw = () => { dirty = true; if (!frame && !nap && !dead.aborted && !document.hidden) frame = requestAnimationFrame(tick); };
  const wake = (ms = isStill() ? AWAKE_STILL : AWAKE) => { awake = Math.max(awake, performance.now() + ms); draw(); };
  const link = makeLink(dead, { figure: (n, f) => making.get(n)?.(f), failed: (n, why) => making.get(n)?.(null, why) });
  const motion = makeMotion(link.clip, draw), view = makeView(gl.domElement, camera, { moved: draw, free: (on) => { for (const f of freeWatchers) f(on); }, still: isStill }, dead);

  // ── drawing ──
  function light(plain: boolean): void {
    const s = plain ? null : studio, k = !plain && !s && posed?.kind === "head" ? HEADSHOT : LIGHT, set = (v: Vector3, c: { color: string; power: number } | undefined, or: number) => { if (c) { const k = new Color(c.color); v.set(k.r, k.g, k.b).multiplyScalar(c.power); } else v.setScalar(or); };
    set(lights.sun.value, s?.sun, k.sun); set(lights.moon.value, s?.moon, k.moon); lights.all.value.setScalar(s && !s.ambient ? 0 : k.all);
    lights.sunFrom.value.set(...(s && aims.sun || LIGHT.from)); if (k === HEADSHOT) lights.moonFrom.value.set(...HEADSHOT.fill); else if (s && aims.moon) lights.moonFrom.value.set(...aims.moon); else lights.moonFrom.value.set(...LIGHT.from).negate();
  }
  function paint(what = scene): void {
    const back = studio ? studio.clear ? null : studio.back : BACK[opts.dark ? "dark" : "light"]; if (back) gl.setClearColor(new Color(back), 1); else gl.setClearColor(0, 0);
    light(what !== scene); lights.toView.value.setFromMatrix4(camera.matrixWorldInverse); floor.visible = !posed && (studio?.shadow ?? true);
    if (floor.visible && what === scene) { const f = lights.sunFrom.value; sun.position.set(f.x, Math.max(1.6, f.y * 2), f.z).setLength(30); gl.shadowMap.needsUpdate = true; } // steeper than the light, so the shadow stays near the feet
    gl.render(what, camera);
  }
  function stand(): void { if (!now) return; const y = now.figure.hip + motion.lift; now.root.position.y = y; view.follow([0, y - 0.35, 0]); }
  function tick(at: number): void {
    frame = 0; if (dead.aborted) return;
    if (asking()) { nap = window.setTimeout(() => { nap = 0; last = performance.now(); draw(); }, 200); return; } // a question is open: the picture waits, and goes on where it was
    const dt = Math.min(STEP, Math.max(0, (at - last) / 1000)); last = at; dirty = false;
    const alive = at < awake && !motion.held, turning = motion.step(alive ? dt : motion.held || motion.looking ? dt : 0); stand(); const moving = view.step(at);
    paint(); for (const f of [...watchers]) f(); if (alive || moving || dirty || turning) draw();
  }

  // ── a new figure ──
  const make = (d: Doc, aside: boolean): [number, Promise<{ f: Figure | null; why: "body" | "item" | undefined }>] => { const n = ++seq; return [n, new Promise((ok) => { making.set(n, (f, why) => { making.delete(n); ok({ f, why }); }); link.make(n, d.look, opts.exact, store.have, aside); })]; };
  /** Brings pictures and programs to the graphics card in small bites, so the page keeps answering. */
  async function arrive(f: Figure, aside: boolean): Promise<Shown | null> {
    let from = performance.now(); for (const t of store.take(f)) { gl.initTexture(t); if (performance.now() - from > SLICE) { await pause(); if (dead.aborted) return null; from = performance.now(); } }
    const s = store.build(f, aside); s.root.position.y = f.hip; const all = new Scene(); all.add(s.root); await Promise.race([gl.compileAsync(all, camera), pause(PATIENCE)]).catch(() => {}); return dead.aborted ? null : s;
  }
  const tidy = () => { if (!making.size) store.sweep(); };
  async function show(d: Doc): Promise<void> {
    doc = d; say({ state: "loading" }); making.delete(newest); const [n, made] = make(d, false); newest = n;
    const { f, why } = await made; if (n !== newest || dead.aborted) return; if (!f) { say({ state: "error", text: why === "body" ? NO_BODY : NO_ITEM }); return; }
    const next = await arrive(f, false); if (!next || n !== newest) { next?.free(); return; }
    await Promise.race([motion.take(next), pause(PATIENCE)]); if (n !== newest || dead.aborted) { next.free(); return; }
    const old = now; now = next; scene.add(next.root); old?.free(); tidy(); motion.step(0); stand();
    const names = [...(lost.get(d.look.assets) ?? []).map((id) => `#${id}`), ...f.lost.map((id) => d.look.assets.find((a) => a.id === id)?.name || `#${id}`)];
    say({ state: "ready", ...(names.length ? { text: `Not shown, because we couldn't load the file: ${names.join(", ")}.` } : {}) }); wake();
  }

  // ── files of the picture ──
  /** Draws at exactly this size and puts everything back, all in one go: nobody sees it. */
  function print(px: number, draw: () => void): HTMLCanvasElement {
    const c = document.createElement("canvas"); c.width = c.height = px;
    try { gl.setPixelRatio(1); gl.setSize(px, px, false); draw(); c.getContext("2d")!.drawImage(gl.domElement, 0, 0, px, px); } finally { fit(); }
    return c;
  }
  const fit = () => { gl.setPixelRatio(Math.min(2, devicePixelRatio)); gl.setSize(w, h, false); camera.aspect = w / h; view.step(performance.now()); paint(); };
  const save = (c: HTMLCanvasElement, type: string, quality: number) => new Promise<Blob>((ok, no) => { c.toBlob((b) => { if (b) ok(b); else no(new Error(NO_PICTURE)); }, type, quality); });
  const text = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(new Error(NO_PICTURE)); r.readAsDataURL(b); });
  let shooting: Promise<unknown> = Promise.resolve(), smalls: Promise<unknown> = Promise.resolve(); const kept = new Map<string, string>();
  async function small(get: () => Promise<Doc>, quality: number): Promise<string | null> {
    const { f } = await make(await get(), true)[1]; if (!f || dead.aborted) return null; const s = await arrive(f, true); if (!s) return null; const pose = makeMotion(link.clip, () => {});
    try {
      await pose.freeze(null); await pose.take(s); pose.step(0); if (dead.aborted) return null; const other = new Scene(); other.add(s.root);
      const all = bounds(s).box, tall = all.hi[1] - all.lo[1], wide = all.hi[0] - all.lo[0], at: V3 = [(all.lo[0] + all.hi[0]) / 2, (all.lo[1] + all.hi[1]) / 2, 0], far = Math.max(tall, wide) * 0.53 / Math.tan(15 * Math.PI / 180) - Math.min(0, all.lo[2]);
      const c = print(SMALL, () => { const was = studio; studio = null; camera.aspect = 1; camera.fov = 30; camera.position.set(at[0], at[1], -far); camera.up.set(0, 1, 0); camera.lookAt(...at); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); try { paint(other); } finally { studio = was; } });
      return await text(await save(c, "image/webp", quality));
    } finally { pose.stop(); s.free(); tidy(); }
  }

  // ── lights of the studio ──
  const aims: { sun: V3 | null; moon: V3 | null } = { sun: null, moon: null }; let stare: V3 | null = null;
  const eye = (): V3 => { const p = camera.position, r = now?.root.position; return [p.x - (r?.x ?? 0), p.y - (r?.y ?? 3), p.z - (r?.z ?? 0)]; };

  /** The box the picture's camera looks at: read off again only after the figure or its pose changed. */
  let frameOf: { of: Shown; at: number; b: typeof EMPTY } | null = null;
  const framed = () => { if (!now) return EMPTY; if (frameOf?.of !== now || frameOf.at !== motion.changes) frameOf = { of: now, at: motion.changes, b: bounds(now) }; return frameOf.b; };
  const spot = new Vector3(), place = (v: V3): Place => { spot.set(...v).project(camera); return { x: (spot.x + 1) / 2 * w, y: (1 - spot.y) / 2 * h }; };
  function handles(id: number): Handles | null {
    const g = now?.hangs.get(id), bone = g && now?.bones[g.bone]; if (!g || !bone) return null;
    const m = bone.matrixWorld, c = g.at, mid = new Vector3(c[0], c[1], c[2]).applyMatrix4(m), long = g.long, axis = (k: number, way: number) => new Vector3(c[3 + k], c[6 + k], c[9 + k]).transformDirection(m).multiplyScalar(way);
    const X = axis(0, -1), Y = axis(1, 1), Z = axis(2, -1), off = (a: Vector3, k: number, b?: Vector3, l = 0): V3 => { const v = mid.clone().addScaledVector(a, k * long); if (b) v.addScaledVector(b, l * long); return [v.x, v.y, v.z]; };
    const round = { X: [Y, Z], Y: [Z, X], Z: [X, Y] } as const;
    return { origin: place([mid.x, mid.y, mid.z]), X: place(off(X, 1)), Y: place(off(Y, 1)), Z: place(off(Z, 1)), long, ring: (a) => { const [p, q] = round[a]; return Array.from({ length: TURNS + 1 }, (_, i) => { const t = i % TURNS / TURNS * 2 * Math.PI; return place(off(p, Math.cos(t), q, Math.sin(t))); }); } };
  }

  const size = new ResizeObserver(() => { w = Math.max(1, box.clientWidth); h = Math.max(1, box.clientHeight); fit(); }); size.observe(box);
  dead.addEventListener("abort", () => { cancelAnimationFrame(frame); clearTimeout(nap); size.disconnect(); motion.stop(); now?.free(); store.stop(); floor.geometry.dispose(); shade.dispose(); sun.dispose(); gl.dispose(); gl.forceContextLoss(); gl.domElement.remove(); watchers.clear(); freeWatchers.clear(); for (const f of [...making.values()]) f(null); });
  signal.addEventListener("abort", () => end.abort(signal.reason), { once: true });
  for (const e of ["pointerdown", "pointermove", "wheel", "keydown", "focus"]) window.addEventListener(e, () => wake(), { signal: dead, passive: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); }, { signal: dead });
  gl.domElement.addEventListener("dblclick", () => { if (posed || studio) return; motion.look(motion.looking ? null : eye); wake(); }, { signal: dead });

  const engine = {
    show(d: Doc) { void show(d); },
    play(what: Play) { stood = false; motion.play(what); wake(); }, get playing(): Play { return motion.what; }, jump() { if (posed) return; motion.jump(); wake(); },
    recentre: () => view.recentre(), onFree(f: (on: boolean) => void) { freeWatchers.add(f); }, onFrame(f: () => void) { watchers.add(f); return () => { watchers.delete(f); }; }, handles,
    /** The figure stands as in Roblox's picture while the camera is there, unless the panel chose a movement. */
    pose(p: Pose | null) {
      const m = motion.what; if (p && !posed && !motion.held && m && "move" in m && m.move === "idle") { stood = true; motion.look(null); }
      if (stood) { motion.play(p?.kind === "head" && p.old ? null : { move: "idle" }); if (p) void motion.freeze(null); else stood = false; } // Roblox's own headshot has the rest pose
      posed = p; view.pose(p ? () => { const b = framed(); return poseShot(posed ?? p, b.box, b.head, b.mid, now?.figure.type === "R6"); } : null); wake();
    },
    studio(s: Studio | null) { if (!s) { aims.sun = aims.moon = null; if (stare) { stare = null; motion.look(null); } } studio = s; view.lens(s?.fov ?? null); wake(); },
    stare(on: boolean) { stare = on ? eye() : null; const to = stare; motion.look(to ? () => to : null, Infinity); wake(); },
    aim(which: "sun" | "moon", here: boolean) { const p = camera.position, t = view.shown.at, d = new Vector3(p.x - t[0], p.y - t[1], p.z - t[2]).normalize(); aims[which] = here ? [d.x, d.y, d.z] : null; wake(); },
    hold(on: boolean) { motion.hold(on); wake(); }, get held() { return motion.held; }, time: () => motion.time, seek(v: number) { motion.seek(v); wake(); },
    freeze(at: Moment | null) { stood = false; void motion.freeze(at); wake(); }, moment: (id: number) => motion.moment(id),
    shot(px: number, type: "png" | "jpeg" | "webp"): Promise<Blob> {
      const run = shooting.then(async () => save(print(px, () => { camera.aspect = 1; view.step(performance.now()); paint(); }), `image/${type}`, 0.95)).catch(() => { throw new Error(NO_PICTURE); });
      shooting = run.catch(() => {}); return run;
    },
    /** One after the other, so ten saved avatars don't stop the page. */
    picture(key: string, get: () => Promise<Doc>, quality = 0.7): Promise<string | null> {
      const run = smalls.then(async () => { const have = kept.get(key); if (have) return have; if (dead.aborted) return null; const s = await small(get, quality); if (s) kept.set(key, s); return s; }).catch(() => null); smalls = run; return run;
    },
    pack: (d: Doc, n: string, me: number): LocalJson => savedForm(d, n, me),
    async unpack(j: LocalJson): Promise<Doc> { const { doc: d, gone } = await openSaved(j, askNames); if (gone.length) lost.set(d.look.assets, gone); return d; },
    options(next: Partial<Options>) { const again = next.exact !== undefined && next.exact !== opts.exact; opts = { ...opts, ...next }; if (again && doc) void show(doc); wake(); }, stop() { end.abort(); },
  };
  draw();
  return engine;
}
export type Engine = Awaited<ReturnType<typeof startEngine>>;
