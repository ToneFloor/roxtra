// Animation files as tables: every joint's movement and every face control, read off at even steps, so the page only has to mix two rows. Runs in the worker.
import { CAP } from "./caps";
import { angles, clamp, ID, mul, quat, type V3 } from "./math";
import { list, num, within, type CF, type Inst } from "./rbxm";

/** `table`: per step, per name: x y z and the turn as x y z w. `face`: per step, per control, 0 to 1. `marks`: the moments of its keyframes in seconds. */
export type Clip = { id: number; rate: number; steps: number; long: number; names: string[]; table: Float32Array; controls: string[]; face: Float32Array; marks: number[]; /** hip height of the body it was made on */ hip: number; /** it also moves an arm that holds something */ strong: boolean };
type Key<T> = { t: number; v: T; ease: (k: number) => number };
type Turn = [number, number, number, number];
const FINE = 60, COARSE = 30, LONG = 20, MOST = 180, TICKS = 2400;

const bounce = (k: number): number => { const n = 7.5625, d = 2.75; return k < 1 / d ? n * k * k : k < 2 / d ? n * (k - 1.5 / d) ** 2 + 0.75 : k < 2.5 / d ? n * (k - 2.25 / d) ** 2 + 0.9375 : n * (k - 2.625 / d) ** 2 + 0.984375; };
/** How a curve arrives: fast first, soft or springy at the end. */
const EVEN = (k: number) => k, HOLD = () => 0, SOFT: Record<number, (k: number) => number> = { 2: (k) => k <= 0 ? 0 : k >= 1 ? 1 : 2 ** (-10 * k) * Math.sin((k * 10 - 0.75) * 2 * Math.PI / 3) + 1, 3: (k) => 1 - (1 - k) ** 3, 4: bounce, 5: (k) => 1 - (1 - k) ** 3 };
/** Roblox's styles: Linear, Constant, Elastic, Cubic, Bounce, CubicV2. In and Out are swapped in all but the last, as Roblox's reference says. */
export function easing(style: number, way: number): (k: number) => number {
  if (style === 1) return HOLD; const end = SOFT[style]; if (!end) return EVEN; const start = (k: number) => 1 - end(1 - k);
  return way === 2 ? (k) => k < 0.5 ? start(2 * k) / 2 : 0.5 + end(2 * k - 1) / 2 : (way === 0) === (style === 5) ? start : end;
}
const mix = (a: Turn, b: Turn, k: number): Turn => { // the shorter way round, at even speed
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; const s = d < 0 ? -1 : 1; d = Math.min(1, Math.abs(d)); const w = Math.acos(d), n = Math.sin(w), p = n < 1e-4 ? 1 - k : Math.sin((1 - k) * w) / n, q = (n < 1e-4 ? k : Math.sin(k * w) / n) * s;
  return [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q, a[3] * p + b[3] * q];
};
/** The value of a row of keys at a moment. `at` remembers where it was: the moments only go up. */
function reader<T>(keys: Key<T>[], between: (a: T, b: T, k: number) => T): (t: number) => T {
  keys.sort((a, b) => a.t - b.t); let i = 0;
  return (t) => { while (i < keys.length - 1 && keys[i + 1]!.t <= t) i++; const a = keys[i]!, b = keys[i + 1]; return !b || t <= a.t ? a.v : between(a.v, b.v, a.ease(clamp((t - a.t) / (b.t - a.t), 0, 1))); };
}
type Tracks = { joints: Map<string, (t: number) => { p: V3; q: Turn }>; controls: Map<string, (t: number) => number>; marks: number[]; long: number };

function keyframes(root: Inst): Tracks {
  const joints = new Map<string, Key<{ p: V3; q: Turn }>[]>(), controls = new Map<string, Key<number>[]>(), marks: number[] = [];
  const add = <T>(m: Map<string, Key<T>[]>, i: Inst, t: number, v: T) => { let l = m.get(i.name); if (!l) m.set(i.name, l = []); l.push({ t, v, ease: easing(num(i, "EasingStyle"), num(i, "EasingDirection")) }); };
  for (const frame of root.kids) if (frame.cls === "Keyframe") {
    const t = num(frame, "Time"); marks.push(t);
    // a pose without weight says nothing about its joint
    for (const i of within([frame])) if (i.cls === "Pose" && num(i, "Weight", 1) > 0) { const c = list(i, "CFrame", ID); add(joints, i, t, { p: c.slice(0, 3) as V3, q: quat(c) }); } else if (i.cls === "NumberPose" && num(i, "Weight", 1) > 0) add(controls, i, t, num(i, "Value"));
  }
  marks.sort((a, b) => a - b);
  return { joints: new Map([...joints].map(([n, k]) => [n, reader(k, (a, b, w) => ({ p: a.p.map((v, i) => v + (b.p[i]! - v) * w) as V3, q: mix(a.q, b.q, w) }))])), controls: new Map([...controls].map(([n, k]) => [n, reader(k, (a, b, w) => a + (b - a) * w)])), marks, long: marks.at(-1) ?? 0 };
}
/** The packed keys of a curve: version, count, then for each key its way of joining the next, a flag, the value and its slope on both sides; then the same head and the moments. */
function curve(i: Inst | undefined, width: number): { t: number; how: number; v: number[]; left: number; right: number }[] {
  const b = i?.props.get("ValuesAndTimes"); if (!(b instanceof Uint8Array) || b.length < 16) return [];
  const d = new DataView(b.buffer, b.byteOffset, b.length), n = d.getUint32(4, true); if (!n) return []; const size = (b.length - 16) / n - 4; if (!Number.isInteger(size) || size < 2 + 4 * width) return [];
  return Array.from({ length: n }, (_, k) => { const p = 8 + k * size, more = size >= 10 + 4 * width; return { t: d.getInt32(16 + n * size + k * 4, true) / TICKS, how: d.getUint8(p), v: Array.from({ length: width }, (_, j) => d.getFloat32(p + 2 + j * 4, true)), left: more ? d.getFloat32(p + 2 + 4 * width, true) : 0, right: more ? d.getFloat32(p + 6 + 4 * width, true) : 0 }; });
}
function number(i: Inst | undefined): { at(t: number): number; long: number } | null {
  const keys = curve(i, 1); if (!keys.length) return null; let k = 0;
  return { long: keys.at(-1)!.t, at(t) {
    while (k < keys.length - 1 && keys[k + 1]!.t <= t) k++; const a = keys[k]!, b = keys[k + 1], v = a.v[0]!; if (!b || t <= a.t || a.how === 0) return v; const h = b.t - a.t, x = (t - a.t) / h, w = b.v[0]!; if (a.how === 1) return v + (w - v) * x;
    const y = x * x, z = y * x; return (2 * z - 3 * y + 1) * v + (z - 2 * y + x) * h * a.right + (3 * y - 2 * z) * w + (z - y) * h * b.left; // slopes are per second
  } };
}
const ORDERS = ["xyz", "xzy", "yzx", "yxz", "zxy", "zyx"], DEG = 180 / Math.PI;
function curves(root: Inst): Tracks {
  const joints: Tracks["joints"] = new Map(), controls: Tracks["controls"] = new Map(); let long = 0;
  const three = (i: Inst | undefined) => ["X", "Y", "Z"].map((n) => { const c = number(i?.kids.find((k) => k.name === n && k.cls === "FloatCurve")); long = Math.max(long, c?.long ?? 0); return c; });
  for (const f of within([root])) if (f.cls === "Folder") {
    if (f.name === "FaceControls") { for (const c of f.kids) if (c.cls === "FloatCurve") { const n = number(c); if (n) { long = Math.max(long, n.long); controls.set(c.name, n.at); } } continue; }
    const place = f.kids.find((k) => k.name === "Position" && k.cls === "Vector3Curve"), turn = f.kids.find((k) => k.name === "Rotation"); if (!place && !turn) continue;
    const p = three(place), e = turn?.cls === "EulerRotationCurve" ? three(turn) : null, order = ORDERS[turn ? num(turn, "RotationOrder") : 0] ?? "xyz";
    // shortcut: turns between rotation keys go at even speed, their slopes are not used; no such file was found to check them with
    const keys = turn?.cls === "RotationCurve" ? curve(turn, 4).map((k) => ({ t: k.t, v: k.v as Turn, ease: easing(k.how === 0 ? 1 : 0, 0) })) : []; long = Math.max(long, keys.at(-1)?.t ?? 0); const q = keys.length ? reader(keys, mix) : null;
    joints.set(f.name, (t) => { let c: CF = ID; if (e) for (const x of order) { const v = (e["xyz".indexOf(x)]?.at(t) ?? 0) * DEG; if (v) c = mul(c, angles(x === "x" ? v : 0, x === "y" ? v : 0, x === "z" ? v : 0)); } return { p: p.map((c) => c?.at(t) ?? 0) as V3, q: q ? q(t) : quat(c) }; });
  }
  return { joints, controls, marks: [], long };
}

/** Null when the file holds no animation. One wrong number in it and the whole file is broken: the figure would fly apart. */
export function readClip(id: number, roots: Inst[]): Clip | null {
  const root = [...within(roots)].find((i) => i.cls === "KeyframeSequence" || i.cls === "CurveAnimation"); if (!root) return null;
  const { joints, controls, marks, long } = root.cls === "CurveAnimation" ? curves(root) : keyframes(root), use = Math.min(long, MOST), rate = use > LONG ? COARSE : FINE, steps = Math.floor(use * rate + 1e-6) + 1, names = [...joints.keys()], faces = [...controls.keys()];
  if (names.length > CAP.joints || faces.length > CAP.joints || steps * (names.length + faces.length) > CAP.rows || !(steps > 0)) throw new Error("Broken animation: too much");
  const table = new Float32Array(steps * names.length * 7), face = new Float32Array(steps * faces.length), js = [...joints.values()], fs = [...controls.values()];
  for (let s = 0, o = 0, f = 0; s < steps; s++) { const t = s / rate; for (const j of js) { const { p, q } = j(t); table.set(p, o); table.set(q, o + 3); o += 7; } for (const c of fs) face[f++] = c(t); }
  for (const v of [table, face]) if (!v.every((x) => Math.abs(x) <= CAP.far)) throw new Error("Broken animation: a place too far away");
  const hip = num(root, "AuthoredHipHeight", 2);
  return { id, rate, steps, long: use, names, table, controls: faces, face, marks, hip: hip > 0.2 && hip < 20 ? hip : 2, strong: num(root, "Priority", 2) % 1000 > 0 };
}
