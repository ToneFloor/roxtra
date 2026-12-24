// Moves the figure's bones: the playing animation, the blend from the one before, the raised arm, the face, looking at someone, and the jump. Page side.
import type { Object3D } from "three";
import type { Clip } from "./clip";
import type { Shown } from "./figure";
import type { Moving } from "./link";
import { angles, at, clamp, inv, matrix, mul, point, type V3 } from "./math";
import type { CF } from "./rbxm";

/** What the figure plays. null: it stands in its rest pose. */
export type Play = { move: Move } | { emote: number } | { file: number } | null;
export type Move = "idle" | "walk" | "run" | "jump" | "fall" | "swim" | "climb" | "pose" | "dance1" | "dance2" | "dance3";
export type Moment = { seconds?: number; keyframe?: number };
type Layer = { clip: Clip | null; t: number; /** 0 to 1: how far it has taken over from what is under it */ w: number; bones: Int16Array; controls: Int16Array };
const FADE = 0.2, JUMP = 50, GRAVITY = 196.2, FRAMES = 30, LOOK = { long: 8, yaw: 65, chest: 15, up: 35, down: 30, ease: 6 }, RAD = 180 / Math.PI;
const IDLE: Play = { move: "idle" }, ARM = new Set(["RightUpperArm", "RightLowerArm", "RightHand", "Right Arm"]);

/** `lost`: the movement that was chosen couldn't be loaded, and the figure idles instead. */
export function makeMotion(get: (id: number) => Promise<Moving>, changed: () => void, lost = () => {}) {
  let shown: Shown | null = null, index = new Map<string, number>(), controls: string[] = [], pos = new Float32Array(), rot = new Float32Array(), strength = new Float32Array(), mood = new Float32Array(), felt = new Uint8Array(), arm: Layer | null = null;
  let what: Play = IDLE, layers: Layer[] = [], seq = 0, changes = 0, held = false, still: { at: Moment | null } | null = null, jump: { t: number; fell: boolean } | null = null, look: { to: () => V3; left: number } | null = null, yaw = 0, pitch = 0, turning = false;
  const layer = (clip: Clip | null, w: number): Layer => ({ clip, t: 0, w, bones: Int16Array.from(clip?.names ?? [], (n) => index.get(n) ?? -1), controls: Int16Array.from(clip?.controls ?? [], (n) => controls.indexOf(n)) });
  /** The files a movement can use. What the body doesn't have shows idle, and so does an emote on an R6 body: it moves none of its parts. */
  const files = (p: Play): [number, number][] => { if (!p) return []; if ("emote" in p && shown?.figure.type !== "R6") return [[p.emote, 1]]; if ("file" in p) return [[p.file, 1]]; const m = shown?.figure.moves ?? {}; return "move" in p && m[p.move]?.length ? m[p.move]! : m["idle"] ?? []; };
  const moves = (p: Play, ...any: Move[]) => !!p && "move" in p && any.includes(p.move);
  const pick = (l: [number, number][]): number | null => { let r = Math.random() * l.reduce((s, x) => s + x[1], 0); for (const [id, w] of l) if ((r -= w) <= 0) return id; return l[0]?.[0] ?? null; };
  const top = () => layers.at(-1) ?? null, /** stands as in Roblox's pictures */ posing = (p: Play) => still && !still.at && moves(p, "idle", "pose");
  /** Starts a movement over the one that plays. The newest call counts. Roblox's pictures show its "pose"; without one (see look.ts) it is at rest. */
  async function start(p: Play, snap = false): Promise<void> {
    const mine = ++seq, own = posing(p) ? shown?.figure.moves : null, id = p === null ? null : own ? own["pose"]?.[0]?.[0] ?? null : layers.length ? pick(files(p)) : files(p)[0]?.[0] ?? null;
    const m = id === null ? null : await get(id); if (mine !== seq || !shown) return; if (m && !m.clip && !moves(p, "idle")) { if (p === what) { what = IDLE; lost(); } await start(IDLE, snap); return; }
    const next = layer(m?.clip ?? null, snap || !layers.length || still ? 1 : 0), c = next.clip;
    if (still && c) { const mid = own ? 0 : c.long / 2, k = still.at?.keyframe; next.t = clamp(k !== undefined ? c.marks[k] ?? k / FRAMES : (still.at?.seconds ?? mid) % (c.long + 1e-3), 0, c.long); }
    layers.push(next); if (still) write(-1); changes++; changed();
  }
  function add(l: Layer): void {
    const c = l.clip, w = l.w * l.w * (3 - 2 * l.w), n = pos.length / 3, seen = new Uint8Array(n);
    if (c) {
      const f = clamp(l.t * c.rate, 0, c.steps - 1), a = Math.floor(f), b = Math.min(c.steps - 1, a + 1), k = f - a, wide = c.names.length * 7, hip = shown && shown.figure.type === "R15" ? (shown.figure.hip - 1) / (c.hip || 2) : 1;
      for (let j = 0; j < l.bones.length; j++) {
        const i = l.bones[j]!; if (i < 0) continue; seen[i] = 1; const p = a * wide + j * 7, q = b * wide + j * 7, T = c.table, big = i === 1 ? hip : 1; // the hips move as far as the legs are long
        for (let x = 0; x < 3; x++) { const v = (T[p + x]! + (T[q + x]! - T[p + x]!) * k) * big, o = i * 3 + x; pos[o] = pos[o]! + (v - pos[o]!) * w; }
        const s = T[p + 3]! * T[q + 3]! + T[p + 4]! * T[q + 4]! + T[p + 5]! * T[q + 5]! + T[p + 6]! * T[q + 6]! < 0 ? -k : k; turn(i, T[p + 3]! * (1 - k) + T[q + 3]! * s, T[p + 4]! * (1 - k) + T[q + 4]! * s, T[p + 5]! * (1 - k) + T[q + 5]! * s, T[p + 6]! * (1 - k) + T[q + 6]! * s, w);
      }
      if (!shown?.figure.calm) for (let j = 0; j < l.controls.length; j++) { const i = l.controls[j]!; if (i < 0 || felt[i] && !c.strong) continue; const p = a * l.controls.length + j, q = b * l.controls.length + j, v = c.face[p]! + (c.face[q]! - c.face[p]!) * k; strength[i] = strength[i]! + (v - strength[i]!) * w; }
    }
    if (l !== arm) for (let i = 0; i < n; i++) if (!seen[i]) { for (let x = 0; x < 3; x++) pos[i * 3 + x] = pos[i * 3 + x]! * (1 - w); turn(i, 0, 0, 0, 1, w); }
  }
  function turn(i: number, x: number, y: number, z: number, u: number, w: number): void {
    const o = i * 4, s = rot[o]! * x + rot[o + 1]! * y + rot[o + 2]! * z + rot[o + 3]! * u < 0 ? -w : w, a = rot[o]! * (1 - w) + x * s, b = rot[o + 1]! * (1 - w) + y * s, c = rot[o + 2]! * (1 - w) + z * s, d = rot[o + 3]! * (1 - w) + u * s, l = Math.hypot(a, b, c, d) || 1;
    rot[o] = a / l; rot[o + 1] = b / l; rot[o + 2] = c / l; rot[o + 3] = d / l;
  }
  const cf = (i: number): CF => { const x = rot[i * 4]!, y = rot[i * 4 + 1]!, z = rot[i * 4 + 2]!, w = rot[i * 4 + 3]!; return [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!, 1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]; };
  /** Writes the pose into the bones. */
  function write(dt: number): void {
    if (!shown) return; const f = shown.figure, n = f.bones.length; pos.fill(0); rot.fill(0); for (let i = 0; i < n; i++) rot[i * 4 + 3] = 1; strength.set(mood);
    for (const l of layers) add(l);
    if (arm && what && ("move" in what || !top()?.clip?.strong)) add(arm); // the arm stays up in every movement of its own, whatever its priority, but most emotes move both; the thing stays in the hand
    const face = new Map<number, Float32Array>();
    if (f.face) for (const p of f.face.poses) { let k = 1; for (const c of p.of) k *= strength[c] ?? 0; if (Math.abs(k) < 1e-3) continue; f.face.bones.forEach((b, j) => { if (b < 0) return; let v = face.get(b); if (!v) face.set(b, v = new Float32Array(6)); for (let x = 0; x < 6; x++) v[x] = v[x]! + p.by[j * 6 + x]! * k; }); }
    const world: CF[] = [];
    for (let i = 0; i < n; i++) {
      const b = f.bones[i]!, v = face.get(i); let local = mul(mul(b.c0, v ? mul(cf(i), [v[0]!, v[1]!, v[2]!, ...angles(v[3]!, v[4]!, v[5]!).slice(3)]) : cf(i)), inv(b.c1));
      if (b.name === "Head" || b.name === "UpperTorso") local = turned(b.name, b.c0, local, world[b.up]!, dt);
      world.push(b.up < 0 ? local : mul(world[b.up]!, local)); put(shown.bones[i]!, local);
    }
  }
  /** Turns head and chest towards what they look at, as seen from the part below. */
  function turned(who: string, c0: CF, local: CF, up: CF, dt: number): CF {
    if (who === (shown!.figure.type === "R6" ? "Head" : "UpperTorso")) {
      let y = 0, p = 0; if (look) { const d = point(inv(up), ...look.to()), far = Math.hypot(d[0] - c0[0]!, d[2] - c0[2]!); y = clamp(Math.atan2(c0[0]! - d[0], c0[2]! - d[2]) * RAD, -LOOK.yaw, LOOK.yaw); p = clamp(Math.atan2(d[1] - c0[1]! - 1, far) * RAD, -LOOK.down, LOOK.up); }
      const k = dt < 0 ? 1 : 1 - Math.exp(-LOOK.ease * dt); yaw += (y - yaw) * k; pitch += (p - pitch) * k; turning = Math.abs(y - yaw) + Math.abs(p - pitch) > 0.05; if (!look && !turning) yaw = pitch = 0;
    }
    if (!yaw && !pitch) return local; const chest = shown!.figure.type === "R6" ? 0 : clamp(yaw * 0.25, -LOOK.chest, LOOK.chest), [y, p] = who === "UpperTorso" ? [chest, 0] : [yaw - chest, pitch];
    return mul(mul(mul(at(c0[0]!, c0[1]!, c0[2]!), mul(angles(0, y, 0), angles(p, 0, 0))), at(-c0[0]!, -c0[1]!, -c0[2]!)), local);
  }
  const height = () => jump ? Math.max(0, JUMP * jump.t - GRAVITY * jump.t * jump.t / 2) : 0;
  return {
    get what() { return what; }, /** which of the body's own movements it needs now */ get move(): string | null { return posing(what) ? "pose" : what && "move" in what ? what.move : null; }, get held() { return held; }, /** counts the poses that were set, not played */ get changes() { return changes; }, /** how high the figure is above its place */ get lift() { return height(); },
    /** A new figure takes over the movement of the old one. Done when its first pose is complete. */
    async take(s: Shown): Promise<void> {
      const old = shown?.figure, playing = top(), n = s.bones.length; shown = s; index = new Map(s.figure.bones.map((b, i) => [b.name, i])); controls = s.figure.face?.controls ?? []; pos = new Float32Array(n * 3); rot = new Float32Array(n * 4); strength = new Float32Array(controls.length); mood = new Float32Array(controls.length); felt = new Uint8Array(controls.length); arm = null;
      const m = s.figure.moves, feel = m["mood"]?.[0]?.[0], hold = s.figure.armed ? m["tool"]?.[0]?.[0] : undefined, mine = s;
      // the same movement goes on where it was, when the new body has the same one
      const plays = playing?.clip?.id, same = !!playing && old?.type === s.figure.type && plays !== undefined && !still && files(what).some(([id]) => id === plays);
      layers = same ? [{ ...layer(playing.clip, 1), t: playing.t }] : [];
      await Promise.all([same ? null : start(what, true).then(() => { const l = top(); if (l && held && !still && playing) l.t = Math.min(playing.t, l.clip?.long ?? 0); }),
        feel && controls.length ? get(feel).then(({ clip }) => { if (clip && shown === mine) clip.controls.forEach((c, i) => { const k = controls.indexOf(c); if (k >= 0) { mood[k] = clip.face[i]!; felt[k] = 1; } }); }) : null,
        hold ? get(hold).then(({ clip }) => { if (clip && shown === mine) { const l = layer(clip, 1); l.bones = l.bones.map((b, i) => ARM.has(clip.names[i]!) ? b : -1); arm = l; } }) : null]);
      if (shown === mine) { write(-1); changes++; changed(); }
    },
    play(p: Play): void { what = p; held = false; still = null; jump = null; void start(p); },
    hold(on: boolean): void { held = on; if (!on) { still = null; } changed(); },
    get time() { const l = top(); return l?.clip?.long ? clamp(l.t / l.clip.long, 0, 1) : 0; },
    seek(v: number): void { held = true; still = null; const l = top(); if (l?.clip) { l.t = clamp(v, 0, 1) * l.clip.long; l.w = 1; } write(-1); changes++; changed(); },
    /** null: the moment Roblox uses for its pictures. */
    freeze(at: Moment | null): Promise<void> { still = { at }; held = true; jump = null; return start(what, true); },
    async moment(id: number): Promise<Moment | null> { const m = await get(id); return m.keyframe !== undefined ? { keyframe: m.keyframe } : m.seconds !== undefined ? { seconds: m.seconds } : null; },
    jump(): void { if (jump || held) return; jump = { t: 0, fell: false }; void start({ move: "jump" }); },
    /** Looks at a point (seen from the figure) for a while, or without an end; null: stops. */
    look(to: (() => V3) | null, long = LOOK.long): void { look = to && { to, left: long }; changed(); }, get looking() { return !!look; },
    /** Goes on by `dt` seconds; not `alive`: only the turn of the head and a jump do. True while one of the two isn't done, also when the animation is paused. */
    step(dt: number, alive = true): boolean {
      const go = alive || jump ? dt : 0;
      if (!held) for (const l of [...layers]) {
        const c = l.clip; if (l.w < 1) l.w = Math.min(1, l.w + go / FADE); if (!c) continue; l.t += go; if (l.t < c.long || !c.long) continue; const last = l === top();
        if (jump && last) l.t = c.long; else if (last && files(what).length > 1) { l.t = c.long; const id = pick(files(what)); if (id === c.id || id === null) l.t = 0; else { l.t = 0; void start(what); } } else l.t %= c.long;
      }
      let under = layers.length - 1; while (under > 0 && layers[under]!.w < 1) under--; if (under > 0) layers.splice(0, under);
      if (jump && !held) { jump.t += dt; if (!jump.fell && jump.t > JUMP / GRAVITY) { jump.fell = true; void start({ move: "fall" }); } if (jump.t > 2 * JUMP / GRAVITY) { jump = null; void start(what); } }
      if (look && (look.left -= dt) <= 0) look = null;
      write(dt); return turning || !!look && look.left < Infinity || !!jump && !held;
    },
    /** Lets go of the figure. */
    stop(): void { seq++; shown = null; layers = []; },
  };
}
const put = (o: Object3D, c: CF): void => { o.matrix.fromArray(matrix(c)); o.matrixWorldNeedsUpdate = true; };
