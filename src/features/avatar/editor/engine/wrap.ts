// Layered clothes on a body. Every item brings an inner cage (the surface it was made on) and an outer one. The inner cage is laid on what is under it,
// point by point by their texture coordinates, the item follows, and its outer cage becomes the surface for the next item.
import type { WAsset } from "../../look/types";
import { bake, brief } from "./bake";
import type { Body, Part, Ref } from "./body";
import type { Geo } from "./kinds";
import { ID, inv, mul, point, scaled } from "./math";
import type { Mesh } from "./mesh";
import { near } from "./body";
import { CAP, sane } from "./caps";
import { bend, shade, smooth, welds, BODY, type Shade } from "./rbf";
import { fileOf, kidOf, list, num, str, within, type CF, type Inst } from "./rbxm";

export type Dressed = { pieces: { id: number; geo: Geo; part: Inst; onHead: boolean }[]; /** per body part name: its mesh as it is under the clothes, a little further in and without what nobody can see */ skin: Map<string, Mesh> };
type Kit = { model(ref: number, format?: string): Promise<Inst[]>; mesh(ref: Ref, of?: number): Promise<Mesh>; /** the item the next work is for */ now(id: number): void };
/** A surface by texture coordinates: x y z for each. */
type Skin = Map<string, number[]>;
type Item = { id: number; order: number; part: Inst; mesh: Mesh; inner: Skin; outer: Skin; fit: CF; hold: string; auto: number; files: string };
type Fit = { geo: Geo; over: Skin; bits: Uint16Array };

const FORM = "avatar_meshpart_accessory", OVERRIDE = 2, HOLES = 1, KEEP = 24, LOOKS = 3;
/** How many points hold the item. The time grows with the third power. */
const MOST = { careful: 750, quick: 350 };
/** An item doesn't touch a place where its two cages lie on each other: such points say nothing about it, and far things like a tail would be pulled by them. */
const THIN = 0.005;
/** So far a covered place steps back, so that nothing pokes through what lies on it. Measured: Roblox does the same. */
const BACK = { skin: 0.05, cloth: 0.02 };
/** Cloth up to `deep` behind a covered place pushes it back until there is `gap` between them. A corner without cloth up to `high` over it stays: it is seen through an opening. */
const DIP = { deep: 0.15, gap: 0.015, high: 0.5 };
const fits = new Map<string, Fit>(), done = new Map<string, Dressed>();
const keep = <T>(all: Map<string, T>, key: string, v: T, most = KEEP): T => { all.delete(key); all.set(key, v); if (all.size > most) all.delete(all.keys().next().value!); return v; };
const spot = (u: number, v: number) => `${Math.round(u * 2048)},${Math.round(v * 2048)}`;

function skinOf(m: Mesh, to: CF, into: Skin = new Map()): Skin {
  for (let i = 0; i < m.pos.length / 3; i++) { const k = spot(m.uv[i * 2]!, m.uv[i * 2 + 1]!); if (!into.has(k)) into.set(k, point(to, m.pos[i * 3]!, m.pos[i * 3 + 1]!, m.pos[i * 3 + 2]!)); }
  return into;
}
/** The body part an item says it hangs on. */
const holder = (part: Inst, body: Body): string => { for (const k of part.kids) if (k.cls === "Attachment") for (const p of body.parts.values()) if (p.name !== "HumanoidRootPart" && p.points.has(k.name)) return p.name; return "UpperTorso"; };
async function read(a: WAsset, body: Body, kit: Kit): Promise<Item[]> {
  const wraps = [...within(await kit.model(a.id, FORM))].filter((i) => i.cls === "WrapLayer" && i.up?.cls === "MeshPart"); if (wraps.length > CAP.layered) throw new Error("too many layers");
  return Promise.all(wraps.map(async (w) => {
    const part = w.up!, refs = [str(part, "MeshId"), str(w, "ReferenceMeshId"), str(w, "CageMeshId")].map(fileOf); if (refs.includes(null)) throw new Error("no cage");
    const [mesh, inner, outer] = await Promise.all(refs.map((r) => kit.mesh(r!, a.id))) as [Mesh, Mesh, Mesh], most = mesh.pos.length / 3 * Math.max(inner.pos.length, outer.pos.length) / 3, size = list(part, "Size", [1, 1, 1]), init = list(part, "InitialSize", size), fit = scaled(...[0, 1, 2].map((i) => size[i]! / near(init[i]!)) as [number, number, number]);
    if (most > CAP.pairs) throw new Error("too much for one item");
    const order = a.meta?.order, auto = num(w, "AutoSkin");
    return { id: a.id, order: typeof order === "number" ? order : num(w, "Order", 1), part, mesh, inner: skinOf(inner, mul(fit, list(w, "ReferenceOrigin", ID))), outer: skinOf(outer, mul(fit, list(w, "CageOrigin", ID))), fit, hold: holder(part, body), auto, files: `${refs}*${fit}*${auto}` };
  }));
}

/** Weights from the body for an item without its own: everything a little farther than the nearest skin has a say, so there is no hard edge between parts. */
function borrow(pos: Float64Array, skin: Geo): { joint: Uint16Array; weight: Uint8Array } {
  const n = pos.length / 3, joint = new Uint16Array(n * 4), weight = new Uint8Array(n * 4), weld = welds(skin.pos), one = weld.reduce<number[]>((l, w, i) => { if (w === i) l.push(i); return l; }, []), P = Float64Array.from(one.flatMap((i) => [...skin.pos.subarray(i * 3, i * 3 + 3)])), far = new Float64Array(one.length); if (n * one.length > CAP.pairs) throw new Error("too much for one item");
  for (let i = 0; i < n; i++) {
    let least = Infinity; for (let j = 0; j < far.length; j++) { const d = (P[j * 3]! - pos[i * 3]!) ** 2 + (P[j * 3 + 1]! - pos[i * 3 + 1]!) ** 2 + (P[j * 3 + 2]! - pos[i * 3 + 2]!) ** 2; far[j] = d; if (d < least) least = d; }
    const r = Math.sqrt(least) * 1.3 + 0.12, sum = new Map<number, number>();
    for (let j = 0; j < far.length; j++) if (far[j]! < r * r) { const w = (1 - Math.sqrt(far[j]!) / r) ** 2; for (let k = one[j]! * 4, e = k + 4; k < e; k++) if (skin.weight![k]) sum.set(skin.joint![k]!, (sum.get(skin.joint![k]!) ?? 0) + w * skin.weight![k]!); }
    const top = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), all = top.reduce((s, t) => s + t[1], 0) || 1; let left = 255;
    top.forEach(([b, w], k) => { joint[i * 4 + k] = b; left -= weight[i * 4 + k] = Math.floor(w / all * 255); }); weight[i * 4]! += left;
  }
  return { joint, weight };
}
/** Turns the drawn normals as the surface under them turned. */
function turned(m: Mesh, pos: Float64Array): { nor: Float32Array; tan: Int8Array | null } {
  const weld = welds(m.pos), was = smooth(m.pos, m.idx, weld), now = smooth(pos, m.idx, weld), nor = new Float32Array(m.nor.length), tan = m.tan && new Int8Array(m.tan);
  for (let i = 0; i < nor.length; i += 3) {
    const a = was[i]!, b = was[i + 1]!, c = was[i + 2]!, d = now[i]!, e = now[i + 1]!, f = now[i + 2]!, x = b * f - c * e, y = c * d - a * f, z = a * e - b * d, k = 1 / Math.max(0.05, 1 + a * d + b * e + c * f);
    const turn = (from: ArrayLike<number>, to: Float32Array | Int8Array, at: number, o: number) => { const p = from[at]!, q = from[at + 1]!, r = from[at + 2]!, s = y * r - z * q, t = z * p - x * r, u = x * q - y * p; to[o] = p + s + (y * u - z * t) * k; to[o + 1] = q + t + (z * s - x * u) * k; to[o + 2] = r + u + (x * t - y * s) * k; };
    turn(m.nor, nor, i, i); if (tan) turn(m.tan!, tan, i / 3 * 4, i / 3 * 4);
  }
  return { nor, tan };
}

function fitOn(it: Item, under: Skin, skin: () => Geo, names: Map<string, number>, bit: Map<number, number>, key: string, exact: boolean): Fit {
  const at = new Map<string, number[]>(); // corners of the cage at one place, with the middle of their goals
  for (const [k, p] of it.inner) {
    const goal = under.get(k), q = it.outer.get(k); if (!goal || !q || Math.hypot(q[0]! - p[0]!, q[1]! - p[1]!, q[2]! - p[2]!) < THIN) continue;
    const place = p.map((v) => Math.round(v * 2000)).join(), row = at.get(place) ?? [...p, 0, 0, 0, 0, 0, 0, 0]; for (let c = 0; c < 3; c++) { row[3 + c]! += goal[c]!; row[6 + c]! += q[c]!; } row[9]!++; at.set(place, row);
  }
  const n = at.size * 3, from = new Float64Array(n * 2), to = new Float64Array(n * 2); let o = 0; // the outer cage holds too: it stays as far from the inner one as it was
  for (const r of at.values()) for (let c = 0; c < 3; c++, o++) { from[o] = r[c]!; to[o] = r[3 + c]! / r[9]!; from[n + o] = r[6 + c]! / r[9]!; to[n + o] = to[o]! + from[n + o]! - from[o]!; }
  const move = bend(from, to, exact ? MOST.careful : MOST.quick); if (!move) throw new Error("cages don't match");
  const m = it.mesh, flat = new Float64Array(m.pos.length); for (let i = 0; i < flat.length; i += 3) flat.set(point(it.fit, m.pos[i]!, m.pos[i + 1]!, m.pos[i + 2]!), i);
  const pos = move(flat); if (!pos.every((v) => Math.abs(v) <= CAP.far)) throw new Error("no fit");
  const own = it.auto !== OVERRIDE && m.weight?.some(Boolean) ? null : borrow(pos, skin());
  const geo = bake(key, [{ mesh: { ...m, pos: Float32Array.from(pos), ...turned(m, pos) }, to: ID, bone: names.get(it.hold) ?? 0, uv: [0, 0, 1, 1], area: 0 }], names); if (own) Object.assign(geo, own);
  const over = new Map(under), lone: string[] = [];
  for (const [k, q] of it.outer) { const goal = under.get(k), p = it.inner.get(k); if (!goal || !p) lone.push(k); else over.set(k, goal.map((v, c) => v + q[c]! - p[c]!)); }
  const rest = move(Float64Array.from(lone.flatMap((k) => it.outer.get(k)!))); lone.forEach((k, i) => over.set(k, [...rest.subarray(i * 3, i * 3 + 3)]));
  for (const p of over.values()) if (!sane(...p)) throw new Error("no fit");
  const bits = new Uint16Array(m.idx.length / 3); for (let i = 0; i < m.idx.length; i++) for (let k = geo.idx[i]! * 4, e = k + 4; k < e; k++) if (geo.weight![k]! > 25) bits[i / 3 | 0]! |= bit.get(geo.joint![k]!) ?? 0;
  return { geo, over, bits };
}
/** Test places on a triangle besides its corners: every mix in n-ths, about one each 0.08 studs. Skin that pokes out in between must be found. */
const CORNERS = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], INSIDE = [2, 3, 4, 5, 6].map((n) => [[1 / 3, 1 / 3, 1 / 3], ...[...Array(n + 1).keys()].flatMap((a) => Array.from({ length: n + 1 - a }, (_, b) => [a / n, b / n, (n - a - b) / n]))].filter((w) => !w.includes(1)));
/** How finely a triangle is tested: the place in INSIDE. */
const fineness = (pos: ArrayLike<number>, a: number, b: number, c: number): number => { const side = (i: number, j: number) => Math.hypot(pos[i * 3]! - pos[j * 3]!, pos[i * 3 + 1]! - pos[j * 3 + 1]!, pos[i * 3 + 2]! - pos[j * 3 + 2]!); return Math.min(4, Math.max(0, Math.ceil(Math.max(side(a, b), side(b, c), side(c, a)) / 0.08) - 2)); };
/** Covered places of a surface step back by `back`, as much as the three points of its cage around them are covered, and farther where the cloth on it still dips in. */
function press(pos: Float32Array, idx: Uint32Array, bits: (triangle: number) => number, cage: Skin, above: { it: Item }[], on: Shade, back: number): Float32Array {
  const at = new Map<string, number[]>(); for (const [k, p] of cage) at.set(p.map((v) => Math.round(v * 500)).join(), [...p, above.some(({ it }) => { const a = it.inner.get(k), b = it.outer.get(k); return a && b && Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!) > THIN; }) ? 1 : 0]);
  const C = Float64Array.from([...at.values()].flat()), out = pos.slice(), weld = welds(pos), nor = smooth(pos, idx, weld), deep = new Float64Array(weld.length), free = new Uint8Array(weld.length), who = new Uint16Array(weld.length), up = on.up(DIP.deep, DIP.gap), over = on.up(DIP.deep, DIP.high);
  for (let i = 0; i < idx.length; i++) who[weld[idx[i]!]!]! |= bits(i / 3 | 0);
  for (let i = 0; i < weld.length; i++) if (weld[i] === i) {
    const x = pos[i * 3]!, y = pos[i * 3 + 1]!, z = pos[i * 3 + 2]!; let d1 = Infinity, d2 = Infinity, d3 = Infinity, a = 0, b = 0, c = 0;
    for (let j = 0; j < C.length; j += 4) { const d = (C[j]! - x) ** 2 + (C[j + 1]! - y) ** 2 + (C[j + 2]! - z) ** 2; if (d >= d3) continue; const v = C[j + 3]!; if (d < d1) { d3 = d2; c = b; d2 = d1; b = a; d1 = d; a = v; } else if (d < d2) { d3 = d2; c = b; d2 = d; b = v; } else { d3 = d; c = v; } }
    const p = 1 / (d1 + 1e-6), q = 1 / (d2 + 1e-6), r = 1 / (d3 + 1e-6), share = d3 < Infinity ? (a * p + b * q + c * r) / (p + q + r) : 0; if (over(x, y, z, nor[i * 3]!, nor[i * 3 + 1]!, nor[i * 3 + 2]!, who[i]!) === Infinity) free[i] = 1; else deep[i] = back * share;
  }
  for (let t = 0; t < idx.length; t += 3) {
    const a = weld[idx[t]!]!, b = weld[idx[t + 1]!]!, c = weld[idx[t + 2]!]!; if (free[a] && free[b] && free[c]) continue;
    for (const w of [CORNERS, INSIDE[fineness(pos, a, b, c)]!].flat()) {
      const mix = (v: ArrayLike<number>, k: number) => v[a * 3 + k]! * w[0]! + v[b * 3 + k]! * w[1]! + v[c * 3 + k]! * w[2]!, x = mix(nor, 0), y = mix(nor, 1), z = mix(nor, 2), l = Math.hypot(x, y, z) || 1, need = DIP.deep + DIP.gap - up(mix(pos, 0), mix(pos, 1), mix(pos, 2), x / l, y / l, z / l, bits(t / 3));
      if (need > 0) [a, b, c].forEach((i, k) => { if (w[k]! > 0.2 && !free[i] && need > deep[i]!) deep[i] = need; });
    }
  }
  for (let i = 0; i < weld.length; i++) for (let k = 0; k < 3; k++) out[i * 3 + k]! -= nor[i * 3 + k]! * deep[weld[i]!]!;
  return out;
}
/** The body without the triangles nobody can see: cloth over the corners, the edges and the middle, whatever side one looks from. `rest`: its places in the figure's space. */
function hide(parts: Part[], meshes: Map<string, Mesh>, rest: Map<string, Float32Array>, around: (p: Part) => number, on: Shade): Map<string, Mesh> {
  const out = new Map<string, Mesh>(), late: (() => void)[] = [], under = on.over;
  parts.forEach((p) => {
    const m = meshes.get(p.name), pos = rest.get(p.name); if (!m || !pos) return; const bits = around(p);
    const weld = welds(pos), nor = smooth(pos, m.idx, weld), known = new Int8Array(weld.length), gone = new Uint8Array(m.idx.length / 3);
    const corner = (i: number): boolean => { const w = weld[i]!; if (!known[w]) known[w] = under(pos[w * 3]!, pos[w * 3 + 1]!, pos[w * 3 + 2]!, nor[w * 3]!, nor[w * 3 + 1]!, nor[w * 3 + 2]!, bits) ? 1 : -1; return known[w] === 1; };
    for (let t = 0; t < gone.length; t++) {
      const [a, b, c] = [m.idx[t * 3]!, m.idx[t * 3 + 1]!, m.idx[t * 3 + 2]!]; if (!corner(a) || !corner(b) || !corner(c)) continue;
      const inside = (p: number, q: number, r: number) => { const mix = (v: ArrayLike<number>, k: number) => v[a * 3 + k]! * p + v[b * 3 + k]! * q + v[c * 3 + k]! * r, x = mix(nor, 0), y = mix(nor, 1), z = mix(nor, 2), l = Math.hypot(x, y, z) || 1; return under(mix(pos, 0), mix(pos, 1), mix(pos, 2), x / l, y / l, z / l, bits); };
      if (INSIDE[fineness(pos, a, b, c)]!.every((w) => inside(w[0]!, w[1]!, w[2]!))) gone[t] = 1;
    }
    const done = () => { out.set(p.name, { ...m, pos: placed(pos, inv(mul(p.cf, p.fit))), idx: m.idx.filter((_, i) => !gone[i / 3 | 0]) }); };
    // what is left of an arm in a sleeve are often the ends inside its neighbours. They would come out when the arm moves, so the whole part goes, as at Roblox
    if (p.name === "Head" || !gone.includes(1)) done(); else late.push(() => { let open = 0; weld.forEach((w, i) => { if (w === i && known[w] !== 1 && !on.above(pos[w * 3]!, pos[w * 3 + 1]!, pos[w * 3 + 2]!, nor[w * 3]!, nor[w * 3 + 1]!, nor[w * 3 + 2]!, bits | BODY)) open++; }); if (open < weld.length * 0.01) gone.fill(1); done(); });
  });
  if (late.length) for (const p of parts) { const m = meshes.get(p.name), pos = rest.get(p.name); if (m && pos) on.add({ pos, idx: m.idx, bits: new Uint32Array(m.idx.length / 3).fill(BODY), clear: false }); }
  for (const f of late) f();
  return out;
}
const placed = (p: Float32Array, to: CF): Float32Array => { const out = new Float32Array(p.length); for (let i = 0; i < p.length; i += 3) out.set(point(to, p[i]!, p[i + 1]!, p[i + 2]!), i); return out; };
/** Cloth one can look through hides nothing. */
const dense = (part: Inst): boolean => { const s = kidOf(part, "SurfaceAppearance"); return num(part, "Transparency") <= 0 && !(s && num(s, "AlphaMode") === HOLES); };

export async function dress(assets: WAsset[], body: Body, kit: Kit, names: Map<string, number>, lost: (id: number) => void, exact: boolean): Promise<Dressed> {
  const out: Dressed = { pieces: [], skin: new Map() }; if (body.type === "R6") return out;
  const items = (await Promise.all(assets.map((a) => read(a, body, kit).catch(() => { lost(a.id); return []; })))).flat().sort((a, b) => a.order - b.order); for (const it of items.splice(CAP.layers)) lost(it.id); if (!items.length) return out;
  const parts = [...body.parts.values()].filter((p) => p.name !== "HumanoidRootPart"), meshes = new Map<string, Mesh>(), caged = new Set<string>(), bare: Skin = new Map();
  await Promise.all(parts.map(async (p) => {
    if (p.mesh !== null) await kit.mesh(p.mesh, p.of).then((m) => meshes.set(p.name, m), () => { /* the body names it */ });
    if (p.cage) await kit.mesh(p.cage.mesh, p.of).then((m) => { skinOf(m, mul(mul(p.cf, scaled(...p.stretch)), p.cage!.origin), bare); caged.add(p.name); }, () => { /* the points around it take over */ });
  }));
  const round = (c: CF) => c.map((v) => v.toFixed(4)).join(), bit = new Map(parts.map((p, i) => [names.get(p.name) ?? -1, 1 << i])), have = parts.filter((p) => meshes.has(p.name));
  let key = `${exact} ${[...names]} ${parts.map((p) => `${p.mesh}*${round(p.fit)}@${round(p.cf)}#${caged.has(p.name) && p.cage!.mesh}${meshes.has(p.name)}`)}`, whole: Geo | undefined, skin = bare; const on: { it: Item; f: Fit }[] = [];
  const all = () => whole ??= bake("", have.map((p) => ({ mesh: meshes.get(p.name)!, to: mul(p.cf, p.fit), bone: names.get(p.name) ?? 0, uv: [0, 0, 1, 1], area: 0 })), names);
  for (const it of items) try {
    kit.now(it.id);
    const mine = `wrap ${it.id} ${brief(`${it.files} on ${key}`)}`, f = keep(fits, mine, fits.get(mine) ?? fitOn(it, skin, all, names, bit, mine, exact));
    key = mine; skin = f.over; on.push({ it, f });
  } catch { lost(it.id); }
  const known = done.get(key); if (known || !on.length) return known ? keep(done, key, known, LOOKS) : out;
  const sh = shade(), id = brief(key); // from the outside in: each layer makes room for what lies on it
  for (let i = on.length - 1; i >= 0; i--) {
    const { it, f } = on[i]!; kit.now(it.id); const geo = i === on.length - 1 ? f.geo : { ...f.geo, key: `${f.geo.key} under ${id}`, pos: press(f.geo.pos, f.geo.idx, (t) => f.bits[t]!, f.over, on.slice(i + 1), sh, BACK.cloth) };
    out.pieces.unshift({ id: it.id, part: it.part, onHead: it.hold === "Head", geo }); sh.add({ pos: geo.pos, idx: geo.idx, bits: f.bits, clear: !dense(it.part) });
  }
  kit.now(0); const around = (p: Part) => { const own = (n: string) => 1 << parts.findIndex((q) => q.name === n); return body.joints.reduce((b, j) => j.child === p.name ? b | own(j.up) : j.up === p.name ? b | own(j.child) : b, own(p.name)); };
  const rest = new Map(have.map((p) => { const m = meshes.get(p.name)!, bits = around(p); return [p.name, press(placed(m.pos, mul(p.cf, p.fit)), m.idx, () => bits, bare, on, sh, BACK.skin)]; }));
  out.skin = hide(parts, meshes, rest, around, sh);
  return keep(done, key, out, LOOKS);
}
