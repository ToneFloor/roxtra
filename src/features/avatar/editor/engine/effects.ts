// Draws what items give off: particles, trails and beams, and passes on their lights and sounds. All with one picture are one draw call. A particle is
// not moved step by step: its place follows from its start and its age, so standing still for a picture is a matter of choosing the ages.
import { BufferAttribute, BufferGeometry, type Camera, CustomBlending, DoubleSide, Group, InterleavedBuffer, InterleavedBufferAttribute, Matrix4, Mesh, type Object3D, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, ZeroFactor, type Texture, Vector3 } from "three";
import { dot, draw, drawnFor } from "./drawn";
import { matrix } from "./math";
import { makeSounds } from "./sound";
import { alive, LIMIT, STEPS, thin, type Beam, type Curve, type Light, type Particles, type Range, type Ref, type Spark, type Trail } from "./sparks";

export type Lamp = { at: Vector3; /** sRGB times brightness */ colour: Vector3; range: number; /** where a cone points */ way: Vector3; /** cosine of half the cone, -1: to all sides */ cone: number };
export type EffectOptions = {
  /** Multiplied by alpha, flipY off. It belongs to the effects from then on: free() throws it away. */ texture(ref: Ref): Promise<Texture | null>;
  sound(ref: Ref): Promise<ArrayBuffer | null>; muted: boolean;
  /** Gets the lamps once; their places are kept current in every step. Called with [] at the end. */ lights: { point(lamps: readonly Lamp[]): void };
};
/** Numbers per particle: age, life, start x y z, speed x y z, turn, spin, give-or-take of size, squash and transparency, first picture, pictures a second. */
const P = 15, V = 9, QUAD = V * 4, LAMPS = 4, HISTORY = 96, H = 7, SLOTS = 2048, RAD = Math.PI / 180;
type Cloud = { s: Particles; bone: Object3D; own: Matrix4; here: Matrix4; data: Float32Array; room: number; count: number; due: number; /** times each picture of the grid is asked for */ frames: number };
type Band = { s: Trail | Beam; bone: Object3D; a: Matrix4; b: Matrix4; past: Float32Array<ArrayBuffer>; count: number };
type Batch = { clouds: Cloud[]; bands: Band[]; sort: boolean; quads: number; mesh: Mesh<BufferGeometry, ShaderMaterial> | null; cover: Mesh<BufferGeometry, ShaderMaterial> | null; data: Float32Array<ArrayBuffer>; buffer: InterleavedBuffer | null; range: { start: number; count: number }; texture: Texture | null };

const VERTEX = "attribute vec2 at; attribute vec4 tint; varying vec2 vAt; varying vec4 vTint; void main() { vAt = at; vTint = tint; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }";
const FRAGMENT = "uniform sampler2D map; varying vec2 vAt; varying vec4 vTint; void main() { gl_FragColor = texture2D(map, vAt) * vTint; }";
// a second time over nothing, writing only how much is covered: light must cover too, or a see-through picture file loses it
const COVER = "uniform sampler2D map; varying vec2 vAt; varying vec4 vTint; void main() { vec4 c = texture2D(map, vAt) * vTint; gl_FragColor = vec4(max(0., max(c.r, max(c.g, c.b)) - c.a)); }";

export function makeEffects(all: Spark[], bones: Object3D[], o: EffectOptions) {
  const root = new Group(), batches = new Map<string, Batch>(), list = thin(all).filter((s) => bones[s.bone]), sounds = makeSounds(list, o.sound, o.muted);
  let dead = false, fresh = true, bursts = true, seed = 1, live = 0, time = 0, over = false;
  /** Mulberry32 by Tommy Ettinger, CC0. */
  const random = () => { seed = Math.imul(seed ^ seed >>> 15, seed | 1) + 0x6d2b79f5 | 0; const t = Math.imul(seed ^ seed >>> 7, seed | 61) ^ seed; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; }, pick = (r: Range) => r[0] + (r[1] - r[0]) * random(), either = () => random() * 2 - 1;
  const eye = new Vector3(), right = new Vector3(), up = new Vector3(), look = new Vector3(), v = new Vector3(), w = new Vector3(), x = new Vector3(), y = new Vector3(), p0 = new Vector3(), p1 = new Vector3(), p2 = new Vector3(), p3 = new Vector3(), z0 = new Vector3(), z1 = new Vector3();
  const keys = new Uint32Array(SLOTS), place = new Float32Array(SLOTS * 3), whose = new Uint32Array(SLOTS), which = new Uint32Array(SLOTS);
  let out = new Float32Array(0), at = 0, r = 0, g = 0, b = 0, a = 0; // where the next corner goes, and its colour
  const corner = (px: number, py: number, pz: number, tu: number, tv: number) => { out[at++] = px; out[at++] = py; out[at++] = pz; out[at++] = tu; out[at++] = tv; out[at++] = r; out[at++] = g; out[at++] = b; out[at++] = a; };
  const value = (c: Curve, t: number, k: number, j: number) => { const f = t * (STEPS - 1), i = Math.min(STEPS - 2, Math.floor(f)); const from = c[i * k + j]!; return from + (c[i * k + k + j]! - from) * (f - i); };
  const vary = (c: Curve, t: number, by: number) => value(c, t, 2, 0) + value(c, t, 2, 1) * by;
  const paint = (s: Particles | Trail | Beam, t: number, alpha: number) => { const k = alpha * s.bright; r = value(s.colour, t, 3, 0) * k; g = value(s.colour, t, 3, 1) * k; b = value(s.colour, t, 3, 2) * k; a = alpha * (1 - s.add); };
  /** Moves a point toward the camera without a change of its size on screen: gives the size it must have there. */
  const nearer = (q: Vector3, by: number) => { if (!by) return 1; const d = q.distanceTo(eye), n = Math.max(0.05, d - by) / Math.max(0.05, d); q.lerpVectors(eye, q, n); return n; };

  for (const s of list) if (s.kind === "particles" || s.kind === "trail" || s.kind === "beam") {
    const own = typeof s.map === "string" ? drawnFor(s.map) : s.map === null ? s.kind === "particles" ? "sparkle" : "square" : null, key = own ? `drawn/${own}` : String(s.map), bone = bones[s.bone]!;
    let q = batches.get(key); if (!q) batches.set(key, q = { clouds: [], bands: [], sort: false, quads: 0, mesh: null, cover: null, data: out, buffer: null, range: { start: 0, count: 0 }, texture: null });
    if (s.kind === "particles") { const room = Math.min(LIMIT.each, Math.ceil(alive(s)) + 1); q.clouds.push({ s, bone, own: new Matrix4().fromArray(matrix(s.at)), here: new Matrix4(), data: new Float32Array(room * P), room, count: 0, due: 0, frames: s.grid[0] * s.grid[1] }); q.quads += room; q.sort ||= s.add < 1; }
    else { q.bands.push({ s, bone, a: new Matrix4().fromArray(matrix(s.at)), b: new Matrix4().fromArray(matrix(s.to)), past: new Float32Array(s.kind === "trail" ? HISTORY * H : 0), count: 0 }); q.quads += s.kind === "trail" ? HISTORY : s.parts; }
  }
  const lamps = list.filter((s): s is Light => s.kind === "light" && s.bright > 0 && s.range > 0).sort((l, m) => m.bright * m.range - l.bright * l.range).slice(0, LAMPS).map((s) => ({ s, own: new Matrix4().fromArray(matrix(s.at)), lamp: { at: new Vector3(), colour: new Vector3(...s.colour).multiplyScalar(s.bright), range: s.range, way: new Vector3(0, -1, 0), cone: s.way ? s.cone : -1 } as Lamp }));
  if (lamps.length) o.lights.point(lamps.map((l) => l.lamp));

  function build(q: Batch, texture: Texture) {
    const index = new Uint32Array(q.quads * 6), geo = new BufferGeometry(); for (let i = 0; i < q.quads; i++) index.set([0, 1, 2, 2, 1, 3].map((k) => i * 4 + k), i * 6);
    q.data = new Float32Array(q.quads * QUAD); q.buffer = new InterleavedBuffer(q.data, V).setUsage(35048 /* changes every frame */); q.texture = texture;
    geo.setIndex(new BufferAttribute(index, 1)); geo.setAttribute("position", new InterleavedBufferAttribute(q.buffer, 3, 0)); geo.setAttribute("at", new InterleavedBufferAttribute(q.buffer, 2, 3)); geo.setAttribute("tint", new InterleavedBufferAttribute(q.buffer, 4, 5)); geo.setDrawRange(0, 0);
    const draws = (fragmentShader: string, order: number, onlyCover: boolean) => { const m = new Mesh(geo, new ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms: { map: { value: texture } }, transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: onlyCover ? ZeroFactor : OneFactor, blendDst: onlyCover ? OneFactor : OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: onlyCover ? OneFactor : OneMinusSrcAlphaFactor })); m.frustumCulled = false; m.renderOrder = order; root.add(m); return m; };
    q.mesh = draws(FRAGMENT, 5, false); q.cover = draws(COVER, 6, true); q.mesh.visible = q.cover.visible = false;
  }
  const ready = Promise.all([...batches].map(async ([key, q]) => {
    const own = drawnFor(key); let t = own ? draw(own) : await o.texture(/^\d+$/.test(key) ? Number(key) : key).catch(() => null);
    t ??= q.bands.length ? draw("square") : null; // a ribbon without its picture is a plain band, a particle is nothing
    if (dead) t?.dispose(); else if (t) build(q, t);
  })).then(() => {});

  /** One more particle that is `age` seconds old already. */
  function spawn(c: Cloud, age: number) {
    const { s } = c, life = pick(s.life); if (age >= life || c.count >= c.room || live >= LIMIT.all) return;
    const [hx, hy, hz] = s.room, [dx, dy, dz] = s.way; v.set(0, 0, 0); w.set(dx, dy, dz);
    if (s.shape === "box") { v.set(hx * either(), hy * either(), hz * either()); if (s.skin) { if (dx) v.x = hx * dx; else if (dy) v.y = hy * dy; else v.z = hz * dz; } }
    else {
      // measured along the axis `way`: u and t across it
      const turn = random() * Math.PI * 2, far = s.skin ? 1 : Math.sqrt(random()), up = s.shape === "ball" ? 1 - 2 * random() * s.partial : either(), wide = s.shape === "ball" ? Math.sqrt(1 - up * up) * far : s.shape === "disc" ? s.partial + (1 - s.partial) * far : far * (up > 0 ? s.partial + (1 - s.partial) * (1 - up) / 2 : 1 - (1 - s.partial) * (1 + up) / 2);
      const u = Math.cos(turn) * wide, t = Math.sin(turn) * wide, l = s.shape === "ball" ? up * far : s.shape === "disc" ? 0 : up; v.set(dx ? l * dx : u, dy ? l * dy : dx ? u : t, dz ? l * dz : t);
      if (s.shape !== "disc") { w.copy(v); if (s.shape === "tube") { if (dx) w.x = 0; else if (dy) w.y = 0; else w.z = 0; } if (w.lengthSq() < 1e-9) w.set(dx, dy, dz); w.normalize(); }
      if (s.flow === "in" || s.flow === "both" && random() < 0.5) w.negate(); v.x *= hx; v.y *= hy; v.z *= hz;
    }
    if (s.spread[0] || s.spread[1]) { x.set(Math.abs(w.x) > 0.9 ? 0 : 1, Math.abs(w.x) > 0.9 ? 1 : 0, 0).cross(w).normalize(); y.crossVectors(w, x); w.applyAxisAngle(y, either() * s.spread[0] * RAD).applyAxisAngle(x, either() * s.spread[1] * RAD); }
    w.multiplyScalar(pick(s.speed)); if (!s.stuck) { v.applyMatrix4(c.here); const e = c.here.elements, { x: wx, y: wy, z: wz } = w; w.set(e[0]! * wx + e[4]! * wy + e[8]! * wz, e[1]! * wx + e[5]! * wy + e[9]! * wz, e[2]! * wx + e[6]! * wy + e[10]! * wz); }
    const d = c.data, i = c.count++ * P; live++; d[i] = age; d[i + 1] = life; d[i + 2] = v.x; d[i + 3] = v.y; d[i + 4] = v.z; d[i + 5] = w.x; d[i + 6] = w.y; d[i + 7] = w.z; d[i + 8] = pick(s.turn); d[i + 9] = pick(s.spin);
    d[i + 10] = either(); d[i + 11] = either(); d[i + 12] = either(); d[i + 13] = s.anyStart ? Math.floor(random() * c.frames) : 0; d[i + 14] = pick(s.fps);
  }
  /** Lets time pass for one emitter: old ones go, new ones come, each at its own moment within the step. */
  function pass(c: Cloud, dt: number) {
    const { s, data: d } = c; c.here.multiplyMatrices(c.bone.matrixWorld, c.own);
    if (fresh) { c.count = c.due = 0; for (let k = 0, n = Math.floor(s.rate * s.life[1]); k <= n && s.rate; k++) spawn(c, k / s.rate); if (bursts) for (let k = 0; k < s.burst; k++) spawn(c, 0); return; }
    const t = dt * s.pace; for (let i = 0; i < c.count;) { const j = i * P; d[j]! += t; if (d[j]! < d[j + 1]!) i++; else { c.count--; live--; d.copyWithin(j, c.count * P, c.count * P + P); } }
    c.due += s.rate * t; while (c.due >= 1) { c.due--; spawn(c, c.due / s.rate); }
  }
  /** The places of a batch's particles now, far ones first when they cover each other; then a square for each. */
  function squares(q: Batch) {
    let n = 0;
    for (let k = 0; k < q.clouds.length; k++) {
      const c = q.clouds[k]!, { s, data: d } = c, e = c.here.elements, drag = s.drag * Math.LN2, [ax, ay, az] = s.pull;
      for (let i = 0; i < c.count && n < SLOTS; i++) {
        const j = i * P, t = d[j]!, slow = Math.abs(drag) > 1e-3, f = slow ? (1 - Math.exp(-drag * t)) / drag : t, h = slow ? (t - f) / drag : t * t / 2; // way made by the first speed, and by the pull
        let X = d[j + 2]! + d[j + 5]! * f, Y = d[j + 3]! + d[j + 6]! * f, Z = d[j + 4]! + d[j + 7]! * f; if (s.stuck) { const lx = X, ly = Y; X = e[0]! * lx + e[4]! * ly + e[8]! * Z + e[12]!; Y = e[1]! * lx + e[5]! * ly + e[9]! * Z + e[13]!; Z = e[2]! * lx + e[6]! * ly + e[10]! * Z + e[14]!; }
        X += ax * h; Y += ay * h; Z += az * h; if (!(Math.abs(X) + Math.abs(Y) + Math.abs(Z) < 1e4)) continue; // flown away, or no number any more
        place[n * 3] = X; place[n * 3 + 1] = Y; place[n * 3 + 2] = Z; whose[n] = k; which[n] = j; const deep = (X - eye.x) * look.x + (Y - eye.y) * look.y + (Z - eye.z) * look.z; keys[n] = (1048575 - Math.min(1048575, Math.max(0, Math.floor(deep * 2048)))) * SLOTS + n; n++;
      }
    }
    if (q.sort) { keys.fill(0xffffffff, n); keys.sort(); }
    for (let i = 0; i < n; i++) { const k = keys[i]! % SLOTS; square(q.clouds[whose[k]!]!, which[k]!, v.set(place[k * 3]!, place[k * 3 + 1]!, place[k * 3 + 2]!)); }
  }
  function square(c: Cloud, j: number, q: Vector3) {
    const { s, data: d } = c, age = d[j]!, t = age / d[j + 1]!, alpha = 1 - vary(s.clear, t, d[j + 12]!), size = vary(s.size, t, d[j + 10]!) / 2; if (!(alpha > 0.002 && size > 0)) return;
    const thin = 2 ** Math.max(-3, Math.min(3, vary(s.squash, t, d[j + 11]!))), turn = (d[j + 8]! + d[j + 9]! * age) * RAD, cos = Math.cos(turn), sin = Math.sin(turn); paint(s, t, Math.min(1, alpha));
    x.copy(right); y.copy(up);
    if (s.face !== "camera") {
      w.set(d[j + 5]!, d[j + 6]!, d[j + 7]!).multiplyScalar(2 ** (-s.drag * age)); if (s.stuck) w.transformDirection(c.here); w.x += s.pull[0] * age; w.y += s.pull[1] * age; w.z += s.pull[2] * age;
      if (s.face === "upright") { y.set(0, 1, 0); x.crossVectors(y, w.subVectors(eye, q)); } else if (w.lengthSq() > 1e-8) { if (s.face === "along") { y.copy(w).normalize(); x.crossVectors(y, w.subVectors(eye, q)); } else { x.crossVectors(Math.abs(w.y) > 0.99 * w.length() ? right : p0.set(0, 1, 0), w); y.crossVectors(w, x).normalize(); } }
      if (x.lengthSq() < 1e-8) x.copy(right); else x.normalize();
    }
    const near = size * nearer(q, s.near), W = near / thin, T = near * thin, xx = (x.x * cos - y.x * sin) * W, xy = (x.y * cos - y.y * sin) * W, xz = (x.z * cos - y.z * sin) * W, yx = (x.x * sin + y.x * cos) * T, yy = (x.y * sin + y.y * cos) * T, yz = (x.z * sin + y.z * cos) * T;
    let u0 = 0, v0 = 0, uw = 1, vh = 1;
    if (c.frames > 1) {
      const [cols, rows] = s.grid, n = c.frames, k = (s.play === "once" ? Math.min(n - 1, Math.floor(t * n)) : Math.floor(age * d[j + 14]!)) + d[j + 13]!, swing = k % (2 * n - 2), f = s.play === "swing" ? (swing < n ? swing : 2 * n - 2 - swing) : s.play === "any" ? Math.floor(dot(k, Math.round(d[j + 8]! * 9999)) * n) : k % n;
      uw = 1 / cols; vh = 1 / rows; u0 = f % cols * uw; v0 = Math.floor(f / cols) * vh;
    }
    const e = 0.004 * uw, h = 0.004 * vh, u1 = u0 + uw - e, v1 = v0 + vh - h; u0 += e; v0 += h; // the picture next to it must not bleed in
    corner(q.x - xx + yx, q.y - xy + yy, q.z - xz + yz, u0, v0); corner(q.x - xx - yx, q.y - xy - yy, q.z - xz - yz, u0, v1); corner(q.x + xx + yx, q.y + xy + yy, q.z + xz + yz, u1, v0); corner(q.x + xx - yx, q.y + xy - yy, q.z + xz - yz, u1, v1);
  }
  /** The two edge points at one place of a ribbon; every place but the first and the last is the end of one square and the start of the next. */
  function edge(q: Vector3, side: Vector3, wide: number, along: number, first: boolean, last: boolean, near: number) {
    const n = nearer(q, near) * wide / 2; for (let k = first || last ? 1 : 2; k--;) { corner(q.x + side.x * n, q.y + side.y * n, q.z + side.z * n, along, 0); corner(q.x - side.x * n, q.y - side.y * n, q.z - side.z * n, along, 1); }
  }
  const across = (side: Vector3, way: Vector3, q: Vector3) => { side.crossVectors(way, look.subVectors(eye, q)); if (side.lengthSq() < 1e-10) side.copy(up); else side.normalize(); };
  function beam(c: Band, s: Beam) {
    const A = c.a.elements, B = c.b.elements, M = c.bone.matrixWorld;
    p0.set(A[12]!, A[13]!, A[14]!); p1.set(A[0]!, A[1]!, A[2]!).multiplyScalar(s.bend[0]).add(p0); p3.set(B[12]!, B[13]!, B[14]!); p2.set(B[0]!, B[1]!, B[2]!).multiplyScalar(-s.bend[1]).add(p3); z0.set(A[8]!, A[9]!, A[10]!).transformDirection(M); z1.set(B[8]!, B[9]!, B[10]!).transformDirection(M);
    p0.applyMatrix4(M); p1.applyMatrix4(M); p2.applyMatrix4(M); p3.applyMatrix4(M);
    const n = s.parts, reps = s.fit === "whole" ? s.long : (p0.distanceTo(p1) + p1.distanceTo(p2) + p2.distanceTo(p3) + p0.distanceTo(p3)) / 2 / s.long, shift = (time * s.flow) % 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n, k = 1 - t; v.set(0, 0, 0).addScaledVector(p0, k * k * k).addScaledVector(p1, 3 * k * k * t).addScaledVector(p2, 3 * k * t * t).addScaledVector(p3, t * t * t);
      w.set(0, 0, 0).addScaledVector(p0, -k * k).addScaledVector(p1, k * k - 2 * k * t).addScaledVector(p2, 2 * k * t - t * t).addScaledVector(p3, t * t); if (w.lengthSq() < 1e-10) w.subVectors(p3, p0);
      if (s.toCamera) across(x, w, v); else x.lerpVectors(z0, z1, t).normalize();
      paint(s, t, 1 - value(s.clear, t, 2, 0)); edge(v, x, s.wide[0] + (s.wide[1] - s.wide[0]) * t, t * reps - shift, !i, i === n, s.near);
    }
  }
  function trail(c: Band, s: Trail, dt: number) {
    const d = c.past, M = c.bone.matrixWorld; p0.setFromMatrixPosition(c.a).applyMatrix4(M); p1.setFromMatrixPosition(c.b).applyMatrix4(M); if (fresh) c.count = 0;
    for (let i = 0; i < c.count; i++) d[i * H + 6]! += dt; while (c.count && d[(c.count - 1) * H + 6]! >= s.life) c.count--;
    // the newest point is always where the item is now; a new one is kept only after the shortest step
    const step = c.count < 2 ? Infinity : Math.max(Math.hypot(d[H]! - p0.x, d[H + 1]! - p0.y, d[H + 2]! - p0.z), Math.hypot(d[H + 3]! - p1.x, d[H + 4]! - p1.y, d[H + 5]! - p1.z));
    if (step >= s.least) { c.count = Math.min(HISTORY, c.count + 1); d.copyWithin(H, 0, (c.count - 1) * H); }
    d[0] = p0.x; d[1] = p0.y; d[2] = p0.z; d[3] = p1.x; d[4] = p1.y; d[5] = p1.z; d[6] = 0; if (c.count < 2) return;
    let way = 0, n = 1; for (; n < c.count && way < s.most; n++) way += Math.hypot(d[n * H]! - d[n * H - H]!, d[n * H + 1]! - d[n * H - H + 1]!, d[n * H + 2]! - d[n * H - H + 2]!);
    if (way < 1e-3) return; const whole = way; way = 0;
    for (let i = 0; i < n; i++) {
      const j = i * H, k = Math.max(0, i - 1) * H, t = Math.min(1, d[j + 6]! / s.life); p2.set(d[j]!, d[j + 1]!, d[j + 2]!); p3.set(d[j + 3]!, d[j + 4]!, d[j + 5]!); v.addVectors(p2, p3).multiplyScalar(0.5); x.subVectors(p2, p3); const wide = x.length(); if (wide > 1e-6) x.divideScalar(wide);
      if (i) way += Math.hypot(d[j]! - d[k]!, d[j + 1]! - d[k + 1]!, d[j + 2]! - d[k + 2]!); if (s.toCamera) { const m = Math.min(n - 1, i + 1) * H; w.set(d[m]! - d[k]!, d[m + 1]! - d[k + 1]!, d[m + 2]! - d[k + 2]!); across(x, w, v); }
      paint(s, t, 1 - value(s.clear, t, 2, 0)); edge(v, x, wide * value(s.width, t, 2, 0), s.fit === "whole" ? way / whole * s.long : way / s.long, !i, i === n - 1, s.near);
    }
  }

  return {
    root, /** settles when every picture is here or given up: draw again then */ ready,
    /** `root` belongs in the scene itself, not under the figure. Call it when the bones are in place. */
    step(dt: number, camera: Camera): boolean {
      dt = Math.min(0.1, Math.max(0, dt || 0)); time = fresh ? 0 : (time + dt) % 3600; if (fresh) { seed = 1; live = 0; } let moving = false;
      const m = camera.matrixWorld.elements; right.set(m[0]!, m[1]!, m[2]!); up.set(m[4]!, m[5]!, m[6]!); eye.set(m[12]!, m[13]!, m[14]!);
      for (const s of list) bones[s.bone]!.updateWorldMatrix(true, false);
      for (const q of batches.values()) {
        for (const c of q.clouds) { pass(c, dt); moving ||= c.count > 0 || c.s.rate * c.s.pace > 0; }
        if (!q.mesh || !q.buffer) continue; out = q.data; at = 0; look.set(-m[8]!, -m[9]!, -m[10]!); squares(q);
        for (const c of q.bands) if (c.s.kind === "beam") { beam(c, c.s); moving ||= c.s.flow !== 0; } else { trail(c, c.s, dt); moving ||= c.count > 1; }
        q.mesh.visible = at > 0; q.cover!.visible = over && at > 0; q.mesh.geometry.drawRange.count = at / QUAD * 6; q.range.count = at; q.buffer.updateRanges.length = 0; q.buffer.updateRanges.push(q.range); if (at) q.buffer.needsUpdate = true;
      }
      for (const { s, own, lamp } of lamps) { const M = bones[s.bone]!.matrixWorld; lamp.at.setFromMatrixPosition(own).applyMatrix4(M); if (s.way) lamp.way.set(...s.way).transformDirection(own).transformDirection(M); }
      if (fresh) bursts = false; fresh = false; return moving;
    },
    muted(on: boolean) { sounds.muted(on); },
    /** Pictures are taken standing still: the next step starts from the same steady state every time, with no trails. */
    settle() { fresh = true; bursts = false; },
    /** For pictures over nothing: light covers what is behind it there. Counts from the next step on. */
    clear(on: boolean) { over = on; },
    free() {
      if (dead) return; dead = true; root.removeFromParent(); sounds.free(); if (lamps.length) o.lights.point([]);
      for (const q of batches.values()) { q.mesh?.geometry.dispose(); q.mesh?.material.dispose(); q.cover?.material.dispose(); q.texture?.dispose(); q.mesh = null; } batches.clear();
    },
  };
}
export type Effects = ReturnType<typeof makeEffects>;
