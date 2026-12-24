// Reads fire, sparks, ribbons, lights and sounds out of an item's file, as plain data. Runs in the worker. Every number is a stranger's: it is
// cut to a sane range here, so what draws it needs no checks.
import { CAP } from "./caps";
import { at as move, clamp, ID, inv, mul, type V3 } from "./math";
import { fileOf, link, list, num, str, within, yes, type CF, type Inst } from "./rbxm";

export type Ref = number | string;
export type Range = [number, number];
type Base = { /** the item */ id: number; bone: number; /** place on that bone, without stretch */ at: CF };
/** A value over a life, STEPS points: for numbers value and give-or-take in turns, for colours r g b (sRGB). */
export type Curve = Float32Array;
export type Particles = Base & {
  kind: "particles"; /** null: the plain sparkle */ map: Ref | null; rate: number; /** this many once, at the start */ burst: number; life: Range; speed: Range; /** degrees */ spread: Range; drag: number; /** studs/s², axes of the world */ pull: V3;
  size: Curve; squash: Curve; clear: Curve; colour: Curve; /** degrees, clockwise */ turn: Range; spin: Range; grid: Range; fps: Range; play: "loop" | "once" | "swing" | "any"; anyStart: boolean;
  /** 0: covers, 1: adds light */ add: number; bright: number; near: number; stuck: boolean; shape: "box" | "ball" | "tube" | "disc"; partial: number; skin: boolean; flow: "out" | "in" | "both"; /** half the size of where they start */ room: V3; way: V3; face: "camera" | "upright" | "along" | "across"; pace: number;
};
/** A ribbon between two points: a trail is what they leave behind when they move, a beam goes from the one to the other. */
type Ribbon = Base & { /** the other end, on the same bone */ to: CF; map: Ref | null; clear: Curve; colour: Curve; add: number; bright: number; near: number; toCamera: boolean; /** repeats of the picture: over the whole, or one per so many studs */ fit: "whole" | "studs"; long: number };
export type Trail = Ribbon & { kind: "trail"; life: number; least: number; most: number; width: Curve };
export type Beam = Ribbon & { kind: "beam"; bend: Range; wide: Range; parts: number; flow: number };
export type Light = Base & { kind: "light"; colour: V3; bright: number; range: number; /** null: to all sides */ way: V3 | null; /** cosine of half the cone */ cone: number };
export type Sound = Base & { kind: "sound"; ref: Ref; volume: number; pitch: number };
export type Spark = Particles | Trail | Beam | Light | Sound;

export const STEPS = 64;
export const LIMIT = { each: 400, all: 2000, item: 64, rate: 1000, life: 20, speed: 500, size: 20, far: 1000, range: 60, volume: 1, segments: 60 };
const VOID = /^(?:ParticleEmitter|Fire|Smoke|Sparkles|ForceField|Explosion|Trail|Beam|PointLight|SpotLight|SurfaceLight|Sound)$/, FACES: V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]];
const safe = (v: unknown, lo: number, hi: number, or: number) => typeof v === "number" && v === v ? clamp(v, lo, hi) : or;
const n = (i: Inst, k: string, lo: number, hi: number, or: number) => safe(i.props.get(k), lo, hi, or);
const range = (i: Inst, k: string, lo: number, hi: number, or: Range): Range => { const v = list(i, k, or), a = safe(v[0], lo, hi, or[0]), b = safe(v[1], lo, hi, or[1]); return a < b ? [a, b] : [b, a]; };
const vec = (i: Inst, k: string, m: number, or: V3): V3 => { const v = list(i, k, or); return [safe(v[0], -m, m, or[0]), safe(v[1], -m, m, or[1]), safe(v[2], -m, m, or[2])]; };
const tone = (i: Inst, k: string, or: V3): V3 => vec(i, k, 1, or).map((v) => Math.max(0, v)) as V3;

/** Key points (time, then `k` values) as STEPS even points. */
function curve(keys: number[], k: number, lo: number, hi: number, or: number[]): Curve {
  const out = new Float32Array(STEPS * k), w = k === 3 ? 5 : 3, of = (key: number, j: number) => safe(keys[key * w + 1 + j], k === 2 && j ? 0 : lo, hi, or[j]!), last = Math.floor(keys.length / w) - 1;
  for (let s = 0, i = 0; s < STEPS; s++) {
    const t = s / (STEPS - 1); while (i < last && !(keys[(i + 1) * w]! > t)) i++;
    const t0 = safe(keys[i * w], 0, 1, 0), t1 = i < last ? safe(keys[(i + 1) * w], 0, 1, 1) : t0, f = t1 > t0 ? clamp((t - t0) / (t1 - t0), 0, 1) : 0;
    for (let j = 0; j < k; j++) { const a = last < 0 ? or[j]! : of(i, j); out[s * k + j] = f ? a + (of(i + 1, j) - a) * f : a; }
  }
  return out;
}
const numbers = (i: Inst, k: string, lo: number, hi: number, or: number) => curve(list(i, k, []), 2, lo, hi, [or, 0]);
const flat = (...v: number[]) => curve(v.flatMap((x, i) => i % 2 ? [] : [x, v[i + 1]!, 0]), 2, -1e3, 1e3, [0, 0]), plain = (c: V3) => curve([0, ...c, 0], 3, 0, 1, c);
/** Without stretch: an item made larger moves its effects outwards, but does not blow them up. */
function rigid(c: CF): CF | null {
  const o = c.slice(0, 12); for (let i = 0; i < 3; i++) { const l = Math.hypot(c[3 + i]!, c[6 + i]!, c[9 + i]!) || 1; o[3 + i]! /= l; o[6 + i]! /= l; o[9 + i]! /= l; o[i] = clamp(o[i]!, -LIMIT.far, LIMIT.far); }
  return o.length === 12 && o.every(Number.isFinite) ? o : null;
}

/** What all of them have in common unless the file says otherwise. */
const BASE = { kind: "particles" as const, burst: 0, spread: [0, 0] as Range, drag: 0, pull: [0, 0, 0] as V3, squash: flat(0, 0), turn: [0, 360] as Range, spin: [0, 0] as Range, grid: [1, 1] as Range, fps: [0, 0] as Range, play: "loop" as const, anyStart: false, add: 0, bright: 1, near: 0, stuck: false, shape: "box" as const, partial: 1, skin: false, flow: "out" as const, room: [0, 0, 0] as V3, way: [0, 1, 0] as V3, face: "camera" as const };
/** The old ready-made effects. Fire was fitted to Roblox's own pictures of two hats; the others follow the documentation and the look of their pictures. */
function old(i: Inst, b: Base & { pace: number }): Particles[] {
  if (i.cls === "Fire") {
    const size = safe(i.props.get("size_xml") ?? i.props.get("Size"), 2, 30, 5), heat = safe(i.props.get("heat_xml") ?? i.props.get("Heat"), -25, 25, 9), up = Math.sign(heat) || 1, h = Math.abs(heat), one = { ...BASE, ...b, map: "drawn/fire", way: [0, up, 0] as V3, add: 1 };
    const warm = (k: string, or: V3): V3 => { const [r, g, b] = tone(i, k, or); return [r, g, b * 0.8]; }; // Roblox's flame picture is a little yellow itself
    return [{ ...one, rate: 50, life: [1, 1.4], speed: [h * 0.4, h * 0.5], spread: [4, 4], size: flat(0, size * 0.85, 0.15, size * 0.72, 0.42, size * 0.3, 1, size * 0.08), clear: flat(0, 1, 0.05, 0.45, 0.2, 0.45, 0.8, 0.5, 1, 1), colour: plain(warm("Color", [236 / 255, 139 / 255, 70 / 255])), spin: [-60, 60] },
      { ...one, rate: 22, life: [1.4, 2], speed: [h * 0.42, h * 0.52], spread: [3, 3], size: flat(0, size * 0.55, 0.15, size * 0.45, 0.4, size * 0.22, 1, size * 0.06), clear: flat(0, 1, 0.1, 0.4, 0.7, 0.5, 1, 1), colour: plain(warm("SecondaryColor", [139 / 255, 80 / 255, 55 / 255])), spin: [-60, 60] }];
  }
  if (i.cls === "Smoke") {
    const size = safe(i.props.get("size_xml") ?? i.props.get("Size"), 0.1, 100, 1), thick = safe(i.props.get("opacity_xml") ?? i.props.get("Opacity"), 0, 1, 0.5), rise = safe(i.props.get("riseVelocity_xml") ?? i.props.get("RiseVelocity"), -25, 25, 1), most = Math.min(LIMIT.size, size * 2 + 3);
    return [{ ...BASE, ...b, map: "drawn/smoke", rate: 12, life: [4, 5], speed: [rise * 0.8, rise * 1.2], spread: [12, 12], size: flat(0, most * 0.25, 1, most), clear: flat(0, 1, 0.15, 1 - thick * 0.33, 0.45, 1 - thick * 0.25, 1, 1), colour: plain(tone(i, "Color", [1, 1, 1])), spin: [-35, 35] }];
  }
  if (i.cls === "Sparkles") return [{ ...BASE, ...b, map: "drawn/sparkle", rate: 24, life: [0.7, 1.4], speed: [2, 5], spread: [180, 180], pull: [0, -2, 0], size: flat(0, 0.25, 0.4, 0.75, 1, 0.1), clear: flat(0, 1, 0.15, 0.1, 0.7, 0.3, 1, 1), colour: plain(tone(i, i.props.has("SparkleColor") ? "SparkleColor" : "Color", [144 / 255, 25 / 255, 1])), spin: [-90, 90], add: 1 }];
  if (i.cls === "ForceField") {
    if (!yes(i, "Visible", true)) return []; const one = { ...BASE, ...b, stuck: true, add: 1, speed: [0, 0] as Range, colour: plain([0.35, 0.55, 1]) };
    return [{ ...one, map: "drawn/ring", rate: 2, life: [1.5, 2], size: flat(0, 4.5, 1, 5.5), clear: flat(0, 1, 0.3, 0.35, 0.7, 0.45, 1, 1), spin: [-120, 120] }, { ...one, map: "drawn/glow", rate: 1.5, life: [2, 2], size: flat(0, 5, 1, 5), clear: flat(0, 1, 0.5, 0.75, 1, 1) }];
  }
  if (!yes(i, "Visible", true)) return [];
  const r = n(i, "BlastRadius", 0, LIMIT.size, 4), one = { ...BASE, ...b, rate: 0, spread: [180, 180] as Range, drag: 3 }; // goes off once
  return [{ ...one, map: "drawn/fire", burst: 24, life: [0.5, 0.9], speed: [r, r * 3], size: flat(0, r * 0.4, 1, r), clear: flat(0, 0.1, 0.5, 0.4, 1, 1), colour: curve([0, 1, 0.9, 0.5, 0, 0.4, 1, 0.5, 0.15, 0, 1, 0.3, 0.1, 0.05, 0], 3, 0, 1, [1, 1, 1]), add: 1 },
    { ...one, map: "drawn/smoke", burst: 12, life: [1, 1.8], speed: [r * 0.5, r * 1.5], size: flat(0, r * 0.5, 1, r * 1.2), clear: flat(0, 0.6, 1, 1), colour: plain([0.25, 0.24, 0.23]) }];
}

function emitter(i: Inst, b: Base & { pace: number }, room: V3): Particles {
  const L = LIMIT, layout = n(i, "FlipbookLayout", 0, 4, 0), side = [1, 2, 4, 8][layout], grid: Range = side ? [side, side] : [Math.round(n(i, "FlipbookSizeX", 1, 32, 1)), Math.round(n(i, "FlipbookSizeY", 1, 32, 1))], lit = n(i, "LightInfluence", 0, 1, 0);
  // LightInfluence: that share is as bright as the light around it, and the figure stands in full light
  return { ...BASE, ...b, map: fileOf(str(i, "Texture") || str(i, "TextureId")), rate: n(i, "Rate", 0, L.rate, 20), life: range(i, "Lifetime", 0, L.life, [5, 10]), speed: range(i, "Speed", -L.speed, L.speed, [5, 5]), spread: list(i, "SpreadAngle", [0, 0]).slice(0, 2).map((v) => Math.abs(safe(v, -180, 180, 0))) as Range, drag: n(i, "Drag", -5, 100, 0), pull: vec(i, "Acceleration", L.speed, [0, 0, 0]),
    size: numbers(i, "Size", 0, L.size, 1), squash: numbers(i, "Squash", -3, 3, 0), clear: numbers(i, "Transparency", 0, 1, 0), colour: curve(list(i, "Color", []), 3, 0, 1, [1, 1, 1]), turn: range(i, "Rotation", -3600, 3600, [0, 0]), spin: range(i, "RotSpeed", -3600, 3600, [0, 0]),
    grid, fps: range(i, "FlipbookFramerate", 0, 30, [1, 1]), play: (["loop", "once", "swing", "any"] as const)[n(i, "FlipbookMode", 0, 3, 0)] ?? "loop", anyStart: yes(i, "FlipbookStartRandom"),
    add: n(i, "LightEmission", 0, 1, 0), bright: n(i, "Brightness", 0, 20, 1) * (1 - lit) + lit, near: n(i, "ZOffset", -100, 100, 0), stuck: yes(i, "LockedToPart"), shape: (["box", "ball", "tube", "disc"] as const)[n(i, "Shape", 0, 3, 0)] ?? "box", partial: n(i, "ShapePartial", 0, 1, 1), skin: num(i, "ShapeStyle") === 1,
    flow: (["out", "in", "both"] as const)[n(i, "ShapeInOut", 0, 2, 0)] ?? "out", room, way: FACES[n(i, "EmissionDirection", 0, 5, 1)] ?? FACES[1]!, face: (["camera", "upright", "along", "across"] as const)[n(i, "Orientation", 0, 3, 0)] ?? "camera" };
}

/** Effects of one item. `root` is the part it is held by, `handleOnBone` that part's place on the bone (with the item's stretch in it). */
export function sparks(id: number, root: Inst, item: Inst, bone: number, handleOnBone: CF): Spark[] {
  const out: Spark[] = [], back = inv(list(root, "CFrame", ID));
  /** The place of a part, or of a point in one, on the bone; null when it hangs in no part. */
  const placed = (i: Inst | null): { on: CF; part: Inst } | null => {
    let own = ID, p = i; for (; p && (p.cls === "Attachment" || p.cls === "Bone"); p = p.up) own = mul(list(p, "CFrame", ID), own);
    return p && /Part$|^Seat$|^SpawnLocation$|Operation$/.test(p.cls) ? { on: mul(mul(handleOnBone, mul(back, list(p, "CFrame", ID))), own), part: p } : null;
  };
  for (const i of within([item])) {
    if (!VOID.test(i.cls) || out.length >= LIMIT.item || !yes(i, "Enabled", true)) continue;
    if (i.cls === "Sound") { const ref = fileOf(str(i, "SoundId")); if (ref !== null && yes(i, "Playing") && yes(i, "Looped")) out.push({ kind: "sound", id, bone, at: ID, ref, volume: n(i, "Volume", 0, LIMIT.volume, 0.5), pitch: n(i, "PlaybackSpeed", 0.05, 10, n(i, "Pitch", 0.05, 10, 1)) }); continue; }
    const ribbon = i.cls === "Trail" || i.cls === "Beam", from = placed(ribbon ? link(i, "Attachment0") : i.up), at = from && rigid(from.on); if (!from || !at) continue;
    if (ribbon) {
      const end = placed(link(i, "Attachment1")), to = end && rigid(end.on); if (!to) continue; const lit = n(i, "LightInfluence", 0, 1, 0), mode = num(i, "TextureMode");
      const b = { id, bone, at, to, map: fileOf(str(i, "Texture") || str(i, "TextureId")), clear: numbers(i, "Transparency", 0, 1, i.cls === "Beam" ? 0.5 : 0), colour: curve(list(i, "Color", []), 3, 0, 1, [1, 1, 1]), add: n(i, "LightEmission", 0, 1, 0), bright: n(i, "Brightness", 0, 20, 1) * (1 - lit) + lit, near: n(i, "ZOffset", -100, 100, 0), toCamera: yes(i, "FaceCamera"), fit: mode ? "studs" as const : "whole" as const, long: n(i, "TextureLength", 0.01, 1000, 1) };
      if (i.cls === "Trail") out.push({ ...b, kind: "trail", life: n(i, "Lifetime", 0.01, LIMIT.life, 2), least: n(i, "MinLength", 0.01, 100, 0.1), most: n(i, "MaxLength", 0, LIMIT.far, 0) || LIMIT.far, width: numbers(i, "WidthScale", 0, 10, 1) });
      else out.push({ ...b, kind: "beam", bend: [n(i, "CurveSize0", -100, 100, 0), n(i, "CurveSize1", -100, 100, 0)], wide: [n(i, "Width0", 0, LIMIT.size, 1), n(i, "Width1", 0, LIMIT.size, 1)], parts: Math.round(n(i, "Segments", 1, LIMIT.segments, 10)), flow: n(i, "TextureSpeed", -50, 50, 1) });
      continue;
    }
    const size = i.up === from.part ? vecOf(from) : [0, 0, 0] as V3, b = { id, bone, at, pace: n(i, "TimeScale", 0, 1, 1) };
    if (i.cls.endsWith("Light")) {
      const all = i.cls === "PointLight", way = FACES[n(i, "Face", 0, 5, 5)] ?? FACES[5]!, s = i.cls === "SurfaceLight" ? 1 : 0;
      out.push({ kind: "light", id, bone, at: s ? rigid(mul(at, move(way[0] * size[0], way[1] * size[1], way[2] * size[2]))) ?? at : at, colour: tone(i, "Color", [1, 1, 1]), bright: n(i, "Brightness", 0, 10, 1), range: n(i, "Range", 0, LIMIT.range, all ? 8 : 16), way: all ? null : way, cone: Math.cos(n(i, "Angle", 0, 180, 90) * Math.PI / 360) });
    } else if (i.cls === "ParticleEmitter") { const p = emitter(i, b, size); if (p.rate > 0 && p.life[1] > 0) out.push(p); } else out.push(...old(i, b));
  }
  return thin(out);
}
/** Half the size of a part as it is worn, stretch included. */
function vecOf(p: { on: CF; part: Inst }): V3 { return vec(p.part, "Size", 100, [1, 1, 1]).map((v, i) => clamp(Math.abs(v) * Math.hypot(p.on[3 + i]!, p.on[6 + i]!, p.on[9 + i]!) / 2, 0, 100) || 0) as V3; }

/** The pictures its effects will ask for, before the item is in its place. */
export const pictures = (item: Inst): Ref[] => [...within([item])].flatMap((i) => /^(?:ParticleEmitter|Trail|Beam)$/.test(i.cls) && yes(i, "Enabled", true) ? fileOf(str(i, "Texture") || str(i, "TextureId")) ?? [] : []).filter((r) => typeof r === "number").slice(0, LIMIT.item);

export const alive = (p: Particles): number => p.rate * p.life[1] + p.burst;
/** Slows down what would have too many particles in the air: each, and all together. What a figure has too many of is left out. */
export function thin(from: Spark[]): Spark[] {
  let loud = 0; const all = from.filter((s) => s.kind !== "sound" || ++loud <= CAP.sounds).slice(0, CAP.sparks);
  const cut = all.map((s) => s.kind === "particles" && alive(s) > LIMIT.each ? { ...s, rate: (LIMIT.each - s.burst) / s.life[1] } : s), sum = cut.reduce((a, s) => a + (s.kind === "particles" ? alive(s) : 0), 0), k = LIMIT.all / sum;
  return k < 1 ? cut.map((s) => s.kind === "particles" ? { ...s, rate: s.rate * k, burst: Math.floor(s.burst * k) } : s) : cut;
}

/** The background item: the number of its picture and the colour around it. */
export function readBackdrop(roots: Inst[]): { image: Ref; tint: V3 | null } | null {
  let image: Ref | null = null, tint: V3 | null = null;
  for (const i of within(roots)) {
    if (i.name === "ImageId") { const v = i.props.get("Value"); image ??= typeof v === "number" ? (Number.isSafeInteger(v) && v > 0 ? v : null) : fileOf(str(i, "Value")); }
    if (i.name === "Color" && i.cls === "Color3Value") tint = tone(i, "Value", [1, 1, 1]);
  }
  return image === null ? null : { image, tint };
}
