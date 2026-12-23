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
import { bend, hold, shade, smooth, twins, welds, BODY, ROUND, type Held, type Shade } from "./rbf";
import { fileOf, kidOf, list, num, str, within, type CF, type Inst } from "./rbxm";

export type Dressed = { pieces: { id: number; geo: Geo; part: Inst; onHead: boolean }[]; /** per body part name: its mesh as it is under the clothes, a little further in and without what nobody can see */ skin: Map<string, Mesh> };
type Kit = { model(ref: number, format?: string): Promise<Inst[]>; mesh(ref: Ref, of?: number): Promise<Mesh>; /** the item the next work is for */ now(id: number): void };
/** A surface by texture coordinates: x y z for each. */
type Skin = Map<string, number[]>;
type Item = { id: number; order: number; part: Inst; mesh: Mesh; inner: Skin; outer: Skin; fit: CF; hold: string; auto: number; files: string };
type Fit = { geo: Geo; over: Skin; bits: Uint16Array };

const FORM = "avatar_meshpart_accessory", OVERRIDE = 2, HOLES = 1, KEEP = 24, LOOKS = 3, HOLDS = 8;
/** How many points hold the item. The time grows with the third power. */
const MOST = { careful: 750, quick: 350 };
/** An item doesn't touch a place where its two cages lie on each other: such points say nothing about it, and far things like a tail would be pulled by them. */
const THIN = 0.005;
/** So far a covered place steps back, so that nothing pokes through what lies on it. Measured: Roblox does the same. */
const BACK = { skin: 0.05, cloth: 0.02 };
/** Cloth up to `deep` behind a covered place pushes it back until there is `gap` between them. A corner without cloth up to `high` over it stays: it is seen through an opening. */
const DIP = { deep: 0.15, gap: 0.015, high: 0.5 };
const fits = new Map<string, Fit>(), done = new Map<string, Dressed>(), holds = new Map<string, Held>();
/** What hid each corner and each test place of a body part last time: `first` says where its numbers begin in `seen`, 0: it was not asked for yet. */
const hiders = new WeakMap<Mesh, { first: Int32Array; seen: number[] }>();
const keep = <T>(all: Map<string, T>, key: string, v: T, most = KEEP): T => { all.delete(key); all.set(key, v); if (all.size > most) all.delete(all.keys().next().value!); return v; };
/** The corners of a cage without those that have the same texture coordinates as one before, and the names of theirs. */
const spots = new WeakMap<Mesh, Map<string, number>>(), spotsOf = (m: Mesh): Map<string, number> => { let all = spots.get(m); if (!all) { spots.set(m, all = new Map()); for (let i = 0; i < m.uv.length; i += 2) { const k = `${Math.round(m.uv[i]! * 2048)},${Math.round(m.uv[i + 1]! * 2048)}`; if (!all.has(k)) all.set(k, i / 2 * 3); } } return all; };

function skinOf(m: Mesh, to: CF, into: Skin = new Map()): Skin { for (const [k, i] of spotsOf(m)) if (!into.has(k)) into.set(k, point(to, m.pos[i]!, m.pos[i + 1]!, m.pos[i + 2]!)); return into; }
/** The body part an item says it hangs on. */
const holder = (part: Inst, body: Body): string => { for (const k of part.kids) if (k.cls === "Attachment") for (const p of body.parts.values()) if (p.name !== "HumanoidRootPart" && p.points.has(k.name)) return p.name; return "UpperTorso"; };
export const layersOf = (roots: Inst[]): Inst[] => [...within(roots)].filter((i) => i.cls === "WrapLayer" && i.up?.cls === "MeshPart").slice(0, CAP.layered + 1);
/** The surface of a layer, its inner cage and its outer one. */
export const shapesOf = (w: Inst): (Ref | null)[] => [str(w.up!, "MeshId"), str(w, "ReferenceMeshId"), str(w, "CageMeshId")].map(fileOf);
async function read(a: WAsset, body: Body, kit: Kit): Promise<Item[]> {
  const wraps = layersOf(await kit.model(a.id, FORM)); if (wraps.length > CAP.layered) throw new Error("too many layers");
  return Promise.all(wraps.map(async (w) => {
    const part = w.up!, refs = shapesOf(w); if (refs.includes(null)) throw new Error("no cage");
    const [mesh, inner, outer] = await Promise.all(refs.map((r) => kit.mesh(r!, a.id))) as [Mesh, Mesh, Mesh], most = mesh.pos.length / 3 * Math.max(inner.pos.length, outer.pos.length) / 3, size = list(part, "Size", [1, 1, 1]), init = list(part, "InitialSize", size), fit = scaled(...[0, 1, 2].map((i) => size[i]! / near(init[i]!)) as [number, number, number]);
    if (most > CAP.pairs) throw new Error("too much for one item");
    const order = a.meta?.order, auto = num(w, "AutoSkin");
    return { id: a.id, order: typeof order === "number" ? order : num(w, "Order", 1), part, mesh, inner: skinOf(inner, mul(fit, list(w, "ReferenceOrigin", ID))), outer: skinOf(outer, mul(fit, list(w, "CageOrigin", ID))), fit, hold: holder(part, body), auto, files: `${refs}*${fit}*${auto}` };
  }));
}

/** Weights from the body for an item without its own: everything a little farther than the nearest skin has a say, so there is no hard edge between parts. */
function borrow(pos: Float64Array, skin: Geo): { joint: Uint16Array; weight: Uint8Array } {
  const n = pos.length / 3, joint = new Uint16Array(n * 4), weight = new Uint8Array(n * 4), S = skin.pos, one = [...welds(S).entries()].flatMap(([i, w]) => w === i ? i : []).sort((a, b) => S[a * 3 + 1]! - S[b * 3 + 1]!), m = one.length, P = Float64Array.from(one.flatMap((i) => [S[i * 3]!, S[i * 3 + 1]!, S[i * 3 + 2]!])); if (n * m > CAP.pairs) throw new Error("too much for one item");
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3]!, y = pos[i * 3 + 1]!, z = pos[i * 3 + 2]!, far = (j: number) => (P[j * 3]! - x) ** 2 + (P[j * 3 + 1]! - y) ** 2 + (P[j * 3 + 2]! - z) ** 2; let from = 0, to = m; while (from < to) { const h = (from + to) >> 1; if (P[h * 3 + 1]! < y) from = h + 1; else to = h; }
    // the skin's points are sorted by their height: only those near enough in it are looked at
    let least = Infinity; for (let j = from; j < m && (P[j * 3 + 1]! - y) ** 2 < least; j++) least = Math.min(least, far(j)); for (let j = from - 1; j >= 0 && (P[j * 3 + 1]! - y) ** 2 < least; j--) least = Math.min(least, far(j));
    const r = Math.sqrt(least) * 1.3 + 0.12, sum = new Map<number, number>(); while (from > 0 && y - P[from * 3 - 2]! < r) from--;
    for (let j = from; j < m && P[j * 3 + 1]! - y < r; j++) { const d = far(j); if (d < r * r) { const w = (1 - Math.sqrt(d) / r) ** 2; for (let k = one[j]! * 4, e = k + 4; k < e; k++) if (skin.weight![k]) sum.set(skin.joint![k]!, (sum.get(skin.joint![k]!) ?? 0) + w * skin.weight![k]!); } }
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
  const many = exact ? MOST.careful : MOST.quick, same = `${it.files} ${many}`, was = holds.get(same), held = was?.from.length === from.length && was.from.every((v, i) => v === from[i]) ? was : hold(from, many); if (!held) throw new Error("cages don't match");
  const move = bend(keep(holds, same, held, HOLDS), to);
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
/** Test places on a triangle, the finer the larger it is: its corners, then every mix in n-ths, about one each 0.08 studs. Skin that pokes out in between must be found.
 *  Four numbers each: how much of each corner, and the side it lies on (0 ab, 1 bc, 2 ca, else -1). */
const TESTS = [2, 3, 4, 5, 6].map((n) => { const all = [...Array(n + 1).keys()].flatMap((a) => Array.from({ length: n + 1 - a }, (_, b) => [a, b, n - a - b])), corner = (w: number[]) => w.includes(n); return Float64Array.from([...all.filter(corner).reverse(), ...n % 3 ? [[n / 3, n / 3, n / 3]] : [], ...all.filter((w) => !corner(w))].flatMap((w) => [...w.map((v) => v / n), corner(w) ? -1 : [1, 2, 0][w.indexOf(0)] ?? -1])); }), MOST_TESTS = TESTS.at(-1)!.length;
const fineness = (pos: ArrayLike<number>, a: number, b: number, c: number): number => { const side = (i: number, j: number) => { const x = pos[i * 3]! - pos[j * 3]!, y = pos[i * 3 + 1]! - pos[j * 3 + 1]!, z = pos[i * 3 + 2]! - pos[j * 3 + 2]!; return x * x + y * y + z * z; }; return Math.min(4, Math.max(0, Math.ceil(Math.sqrt(Math.max(side(a, b), side(b, c), side(c, a))) / 0.08) - 2)); };
/** The test place whose numbers begin at `w`, and the normal there. */
const AT = new Float64Array(6);
function place(pos: ArrayLike<number>, nor: Float64Array, a: number, b: number, c: number, T: Float64Array, w: number): void {
  const p = T[w]!, q = T[w + 1]!, r = T[w + 2]!; for (let k = 0; k < 3; k++) { AT[k] = pos[a * 3 + k]! * p + pos[b * 3 + k]! * q + pos[c * 3 + k]! * r; AT[3 + k] = nor[a * 3 + k]! * p + nor[b * 3 + k]! * q + nor[c * 3 + k]! * r; }
  const l = Math.sqrt(AT[3]! * AT[3]! + AT[4]! * AT[4]! + AT[5]! * AT[5]!) || 1; AT[3]! /= l; AT[4]! /= l; AT[5]! /= l;
}
/** The points of a cage from the lowest up, four numbers each: the place, and 1 where one of the items above covers it. */
function covered(cage: Skin, above: { it: Item }[]): Float64Array {
  const at = new Map<number, number[]>(), step = (v: number) => Math.round(v * 500) + 2 ** 16; // farther than 131 studs is no body
  for (const [k, [x, y, z]] of cage as Map<string, [number, number, number]>) at.set((step(x) * 2 ** 17 + step(y)) * 2 ** 17 + step(z), [x, y, z, above.some(({ it }) => { const a = it.inner.get(k), b = it.outer.get(k); return a && b && Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!) > THIN; }) ? 1 : 0]);
  return Float64Array.from([...at.values()].sort((a, b) => a[1]! - b[1]!).flat());
}
/** How much the three points of the cage nearest to a place are covered. Only heights near enough are looked at, going up and down from the place. */
function share(C: Float64Array, x: number, y: number, z: number): number {
  let lo = 0, hi = C.length / 4, d1 = Infinity, d2 = Infinity, d3 = Infinity, a = 0, b = 0, c = 0; if (hi < 3) return 0; while (lo < hi) { const m = (lo + hi) >> 1; if (C[m * 4 + 1]! < y) lo = m + 1; else hi = m; }
  for (let down = lo - 1, up = lo, n = C.length / 4; ;) {
    const e = down < 0 ? Infinity : y - C[down * 4 + 1]!, f = up === n ? Infinity : C[up * 4 + 1]! - y, near = Math.min(e, f); if (near * near >= d3) break; const j = (e < f ? down-- : up++) * 4;
    const d = (C[j]! - x) ** 2 + (C[j + 1]! - y) ** 2 + (C[j + 2]! - z) ** 2; if (d >= d3) continue; const v = C[j + 3]!; if (d < d1) { d3 = d2; c = b; d2 = d1; b = a; d1 = d; a = v; } else if (d < d2) { d3 = d2; c = b; d2 = d; b = v; } else { d3 = d; c = v; }
  }
  const p = 1 / (d1 + 1e-6), q = 1 / (d2 + 1e-6), r = 1 / (d3 + 1e-6); return (a * p + b * q + c * r) / (p + q + r);
}
/** Covered places of a surface step back by `back`, as much as the points of its cage around them are covered, and farther where the cloth on it still dips in. */
function press(pos: Float32Array, idx: Uint32Array, weld: Uint32Array, bits: (triangle: number) => number, cage: Float64Array, on: Shade, back: number): Float32Array {
  const out = pos.slice(), nor = smooth(pos, idx, weld), deep = new Float64Array(weld.length), who = new Uint16Array(weld.length), up = on.up(DIP.deep, DIP.gap), over = on.up(DIP.deep, DIP.high), most = DIP.deep + DIP.gap, twin = twins(idx, weld), fine = new Uint8Array(twin.length / 3);
  for (let i = 0; i < idx.length; i++) who[weld[idx[i]!]!]! |= bits(i / 3 | 0);
  for (let i = 0; i < weld.length; i++) if (weld[i] === i) { const x = pos[i * 3]!, y = pos[i * 3 + 1]!, z = pos[i * 3 + 2]!; deep[i] = over(x, y, z, nor[i * 3]!, nor[i * 3 + 1]!, nor[i * 3 + 2]!, who[i]!) === Infinity ? Infinity : back * share(cage, x, y, z); }
  const asked = new Uint16Array(weld.length); // a corner is part of many triangles, a side of two: the same question once
  for (let t = 0; t < idx.length; t += 3) {
    const a = weld[idx[t]!]!, b = weld[idx[t + 1]!]!, c = weld[idx[t + 2]!]!, own = bits(t / 3); if (deep[a] === Infinity && deep[b] === Infinity && deep[c] === Infinity) continue;
    const n = fine[t / 3] = fineness(pos, a, b, c), T = TESTS[n]!;
    for (let w = 0; w < T.length; w += 4) {
      const p = T[w]! > 0.2 && deep[a]! < most, q = T[w + 1]! > 0.2 && deep[b]! < most, r = T[w + 2]! > 0.2 && deep[c]! < most; if (!p && !q && !r) continue; // nothing left to push back
      const side = T[w + 3]!, other = side < 0 ? -1 : twin[t + side]!; if (w < 12 ? asked[w === 0 ? a : w === 4 ? b : c] === own : other >= 0 && fine[other] === n && bits(other) === own) continue;
      place(pos, nor, a, b, c, T, w); const need = most - up(AT[0]!, AT[1]!, AT[2]!, AT[3]!, AT[4]!, AT[5]!, own); if (p && need > deep[a]!) deep[a] = need; if (q && need > deep[b]!) deep[b] = need; if (r && need > deep[c]!) deep[c] = need;
    }
    asked[a] = asked[b] = asked[c] = own;
  }
  for (let i = 0; i < weld.length; i++) { const d = deep[weld[i]!]!; if (d < Infinity) for (let k = 0; k < 3; k++) out[i * 3 + k]! -= nor[i * 3 + k]! * d; }
  return out;
}
/** The body without the triangles nobody can see: cloth over the corners, the edges and the middle, whatever side one looks from. `rest`: its places in the figure's space. */
function hide(parts: Part[], meshes: Map<string, Mesh>, rest: Map<string, Float32Array>, around: (p: Part) => number, on: Shade): Map<string, Mesh> {
  const out = new Map<string, Mesh>(), late: (() => void)[] = [], under = on.over;
  parts.forEach((p) => {
    const m = meshes.get(p.name), pos = rest.get(p.name); if (!m || !pos) return; const bits = around(p);
    const weld = welds(m.pos), nor = smooth(pos, m.idx, weld), twin = twins(m.idx, weld), fine = new Uint8Array(twin.length / 3), known = new Int8Array(weld.length), gone = new Uint8Array(m.idx.length / 3), memory = hiders.get(m) ?? { first: new Int32Array(weld.length + gone.length * MOST_TESTS / 4), seen: [] }, { first, seen } = memory; hiders.set(m, memory);
    const over = (id: number, x: number, y: number, z: number, nx: number, ny: number, nz: number) => { if (!first[id]) { first[id] = seen.length + 1; for (let i = 0; i < ROUND; i++) seen.push(-1); } return under(x, y, z, nx, ny, nz, bits, seen, first[id]! - 1); };
    const corner = (i: number): boolean => { const w = weld[i]!; if (!known[w]) known[w] = over(w, pos[w * 3]!, pos[w * 3 + 1]!, pos[w * 3 + 2]!, nor[w * 3]!, nor[w * 3 + 1]!, nor[w * 3 + 2]!) ? 1 : -1; return known[w] === 1; };
    for (let t = 0; t < gone.length; t++) {
      const a = m.idx[t * 3]!, b = m.idx[t * 3 + 1]!, c = m.idx[t * 3 + 2]!; if (!corner(a) || !corner(b) || !corner(c)) continue;
      const n: number = fine[t] = fineness(pos, a, b, c), T: Float64Array = TESTS[n]!; let w = 12;
      for (; w < T.length; w += 4) { const side = T[w + 3]!, other = side < 0 ? -1 : twin[t * 3 + side]!; if (other >= 0 && gone[other] && fine[other] === n) continue; place(pos, nor, a, b, c, T, w); if (!over(weld.length + (t * MOST_TESTS + w) / 4, AT[0]!, AT[1]!, AT[2]!, AT[3]!, AT[4]!, AT[5]!)) break; }
      if (w === T.length) gone[t] = 1;
    }
    const done = () => { const idx = new Uint32Array(m.idx.length); let n = 0; for (let i = 0; i < idx.length; i++) if (!gone[i / 3 | 0]) idx[n++] = m.idx[i]!; out.set(p.name, { ...m, pos: placed(pos, inv(mul(p.cf, p.fit))), idx: idx.slice(0, n) }); };
    // what is left of an arm in a sleeve are often the ends inside its neighbours. They would come out when the arm moves, so the whole part goes, as at Roblox.
    // The torso only when nothing of it can be seen: in a collar or an open jacket it is a few points
    if (p.name === "Head" || !gone.includes(1)) done(); else late.push(() => { let open = 0; weld.forEach((w, i) => { if (w === i && known[w] !== 1 && !on.above(pos[w * 3]!, pos[w * 3 + 1]!, pos[w * 3 + 2]!, nor[w * 3]!, nor[w * 3 + 1]!, nor[w * 3 + 2]!, bits | BODY)) open++; }); if (open < (p.name.endsWith("Torso") ? 1 : weld.length * 0.01)) gone.fill(1); done(); });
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
    const { it, f } = on[i]!; kit.now(it.id); const geo = i === on.length - 1 ? f.geo : { ...f.geo, key: `${f.geo.key} under ${id}`, pos: press(f.geo.pos, f.geo.idx, welds(it.mesh.pos), (t) => f.bits[t]!, covered(f.over, on.slice(i + 1)), sh, BACK.cloth) };
    out.pieces.unshift({ id: it.id, part: it.part, onHead: it.hold === "Head", geo }); sh.add({ pos: geo.pos, idx: geo.idx, bits: f.bits, clear: !dense(it.part) });
  }
  kit.now(0); const around = (p: Part) => { const own = (n: string) => 1 << parts.findIndex((q) => q.name === n); return body.joints.reduce((b, j) => j.child === p.name ? b | own(j.up) : j.up === p.name ? b | own(j.child) : b, own(p.name)); };
  const cage = covered(bare, on), rest = new Map(have.map((p) => { const m = meshes.get(p.name)!, bits = around(p); return [p.name, press(placed(m.pos, mul(p.cf, p.fit)), m.idx, welds(m.pos), () => bits, cage, sh, BACK.skin)]; }));
  out.skin = hide(parts, meshes, rest, around, sh);
  return keep(done, key, out, LOOKS);
}
