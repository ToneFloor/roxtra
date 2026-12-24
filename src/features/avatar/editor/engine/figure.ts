// A finished figure from the worker as three.js objects. What the last figures used stays on the graphics card, the rest is freed.
import { Bone, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, type Material, Matrix4, Mesh, NoColorSpace, type Object3D, RepeatWrapping, RGBAFormat, Skeleton, SkinnedMesh, Sphere, Texture, Vector3 } from "three";
import { NOBOX } from "./bake";
import type { Box, Figure, Frame, Geo, Hang, Img } from "./kinds";
import { material, shadow, type Lights } from "./material";
import { inv, matrix, mul, type V3 } from "./math";
import type { CF } from "./rbxm";

const KEEP = 3;
export type Shown = { figure: Figure; root: Group; bones: Bone[]; /** which pieces an item has */ items: Map<number, Object3D[]>; hangs: Map<number, Hang>; /** something on it glows */ shines: boolean; free(): void };

export function makeStore(lights: Lights, anisotropy: number) {
  const geos = new Map<string, BufferGeometry>(), images = new Map<string, Texture>(), recent: Set<string>[] = [], coming = new Set<string[]>(), stiff = shadow(false), soft = shadow(true);
  function geometry(g: Geo): BufferGeometry {
    const b = new BufferGeometry(), put = (name: string, a: ArrayLike<number> & { BYTES_PER_ELEMENT: number }, k: number, norm = false) => b.setAttribute(name, new BufferAttribute(a as Float32Array, k, norm));
    put("position", g.pos, 3); put("normal", g.nor, 3); put("uv", g.uv, 2); b.setIndex(new BufferAttribute(g.pos.length / 3 < 65536 ? new Uint16Array(g.idx) : g.idx, 1));
    if (g.col) put("col", g.col, 4, true); if (g.tan) put("tan4", g.tan, 4); if (g.area) put("area", new Float32Array(g.area), 1); // whole numbers as floats: else the driver compiles the program again for them
    if (g.joint && g.weight) { put("skinIndex", new Float32Array(g.joint), 4); put("skinWeight", g.weight, 4, true); }
    return b;
  }
  function texture(i: Img): Texture {
    const t = i.data ? new DataTexture(i.data, i.w, i.h, RGBAFormat) : new Texture(i.bitmap as unknown as HTMLImageElement);
    t.colorSpace = NoColorSpace; t.flipY = false; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = anisotropy; t.wrapS = t.wrapT = i.key.endsWith(" tiled") ? RepeatWrapping : ClampToEdgeWrapping; t.needsUpdate = true; t.userData["mean"] = i.mean;
    if (i.bitmap) { const b = i.bitmap; t.onUpdate = () => { b.close(); t.onUpdate = null; }; } // the card has it now
    return t;
  }
  const sweep = () => { const live = new Set([...recent, ...coming].flatMap((s) => [...s])); for (const [k, g] of geos) if (!live.has(k)) { g.dispose(); geos.delete(k); } for (const [k, t] of images) if (!live.has(k)) { t.dispose(); images.delete(k); } };
  const image = (key: string | null) => key === null ? null : images.get(key) ?? null;
  return {
    image,
    get have() { return [...geos.keys(), ...images.keys()]; },
    /** One of each material, to compile their programs early. */
    first: () => [material({ map: null, mode: "over", tone: "body", by: [1, 1, 1], normal: null, rough: null, metal: null, glow: null, alpha: 1, shine: 0, neon: false, double: false }, image, lights, new Array<Vector3>(6).fill(new Vector3()), { soft: true, col: false, tan: false }), soft],
    /** Takes in what is new, only inside `during`: anywhere else it could be freed before it is shown. Two figures made at the same time bring the same things: the second ones are thrown away. Uploading comes later, picture by picture. */
    take(f: Figure, have: string[]): Texture[] {
      if (!coming.has(have)) throw new Error("take() outside during()"); have.push(...f.geos.map((g) => g.key), ...f.images.map((i) => i.key)); for (const g of f.geos) if (!geos.has(g.key)) geos.set(g.key, geometry(g));
      return f.images.flatMap((i) => { if (images.has(i.key)) { i.bitmap?.close(); return []; } const t = texture(i); images.set(i.key, t); return [t]; });
    },
    build(f: Figure, aside = false): Shown {
      const root = new Group(), bones = f.bones.map((b) => { const x = new Bone(); x.name = b.name; x.matrixAutoUpdate = false; return x; }), tones = f.tones.map((t) => new Vector3(...t)), items = new Map<number, Object3D[]>(), made: Material[] = [], used = new Set<string>(f.sparks.flatMap((s) => "map" in s ? `${s.map} whole` : [])); if (f.back) used.add(f.back.image);
      f.bones.forEach((b, i) => { put(bones[i]!, mul(b.c0, inv(b.c1))); (b.up < 0 ? root : bones[b.up]!).add(bones[i]!); });
      const skeleton = new Skeleton(bones, f.bones.map((b) => new Matrix4().fromArray(matrix(inv(b.at)))));
      for (const p of f.pieces) {
        const g = geos.get(p.geo); if (!g) continue; used.add(p.geo); for (const k of [p.skin.map, p.skin.normal, p.skin.rough, p.skin.metal, p.skin.glow?.mask]) if (k) used.add(k);
        const m = material(p.skin, image, lights, tones, { soft: p.bone < 0, col: !!g.getAttribute("col"), tan: !!g.getAttribute("tan4") }), mesh = p.bone < 0 ? new SkinnedMesh(g, m) : new Mesh(g, m); made.push(m); mesh.customDepthMaterial = p.bone < 0 ? soft : stiff;
        if (mesh instanceof SkinnedMesh) { mesh.bind(skeleton, new Matrix4()); mesh.frustumCulled = false; mesh.boundingSphere = new Sphere(new Vector3(0, 0, 0), 1e3); }
        mesh.matrixAutoUpdate = false; mesh.userData["onHead"] = p.onHead; put(mesh, p.place); mesh.castShadow = p.skin.alpha >= 0.5; if (p.onSkin) { mesh.renderOrder = -1; m.polygonOffset = true; m.polygonOffsetUnits = -4; } (p.bone < 0 ? root : bones[p.bone]!).add(mesh);
        const own = items.get(p.id); if (own) own.push(mesh); else items.set(p.id, [mesh]);
      }
      if (!aside) { recent.push(used); while (recent.length > KEEP) recent.shift(); }
      return { figure: f, root, bones, items, hangs: new Map(f.hangs), shines: f.pieces.some((p) => p.skin.neon || !!p.skin.glow), free() {
        root.removeFromParent(); skeleton.dispose(); for (const m of made) m.dispose();
      } };
    },
    /** Runs the making of one figure: from the question to the thread, which counts on what is here, until it is shown, printed or given up. After each one goes what neither the last ones use nor the ones on their way count on. */
    async during<T>(run: (have: string[]) => Promise<T>): Promise<T> { const have = [...geos.keys(), ...images.keys()]; coming.add(have); try { return await run(have); } finally { coming.delete(have); sweep(); } },
    /** The graphics card lost everything, and a picture is nowhere else: all of them have to come again. */
    forget() { for (const t of images.values()) t.dispose(); images.clear(); },
    stop() { stiff.dispose(); soft.dispose(); for (const g of geos.values()) g.dispose(); for (const t of images.values()) t.dispose(); geos.clear(); images.clear(); },
  };
}
/** The box around all parts of a figure as it stands now, and around what can be seen of its head and what is on it, in the scene. */
export function bounds(s: Shown): { box: Box; head: Box; /** the middle of the bare head */ mid: V3; /** its height at rest, before any pose */ tall: number; /** from the middle of the head to the upper corner of the biggest box that hangs on it, on the +x side only: what hangs down or sticks out on the other side doesn't count (measured on 23 more pictures) */ reach: number } {
  const all: Box = { lo: [...NOBOX.lo], hi: [...NOBOX.hi] }, head: Box = { lo: [...NOBOX.lo], hi: [...NOBOX.hi] }, v = new Vector3(), top = s.figure.bones.findIndex((b) => b.name === "Head"), take = (b: Box) => { b.lo = [Math.min(b.lo[0], v.x), Math.min(b.lo[1], v.y), Math.min(b.lo[2], v.z)]; b.hi = [Math.max(b.hi[0], v.x), Math.max(b.hi[1], v.y), Math.max(b.hi[2], v.z)]; }; s.root.updateMatrixWorld(true);
  const still: Box = { lo: [...NOBOX.lo], hi: [...NOBOX.hi] }, corners = (f: Frame, m: Matrix4, b: Box) => { for (let c = 0; c < 8; c++) { v.set(...f.size.map((d, k) => (c >> k & 1 ? d : -d) / 2) as V3).applyMatrix4(m); take(b); } }, at = new Matrix4(), m = new Matrix4();
  let reach = 0; const own = s.figure.frames.find((f) => f.bone === top); // the head itself doesn't count
  for (const f of s.figure.frames) { at.fromArray(matrix(f.at)); corners(f, m.multiplyMatrices(s.bones[f.bone]!.matrixWorld, at), all); corners(f, m.fromArray(matrix(s.figure.bones[f.bone]!.at)).multiply(at), still);
    if (f.bone === top && f !== own) { const b: Box = { lo: [...NOBOX.lo], hi: [...NOBOX.hi] }; corners(f, at, b); reach = Math.max(reach, Math.hypot(b.hi[0], b.hi[1])); } }
  for (const o of [...s.items.values()].flat()) if (o instanceof Mesh && (o.userData["onHead"] || o.parent === s.bones[top])) {
    const p = o.geometry.getAttribute("position"); if (o instanceof SkinnedMesh) o.skeleton.update();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p as BufferAttribute, i); if (o instanceof SkinnedMesh) o.applyBoneTransform(i, v); v.applyMatrix4(o.matrixWorld); take(head); }
  }
  v.setFromMatrixPosition((s.bones[top] ?? s.root).matrixWorld); return { box: all, head: head.lo[0] < head.hi[0] ? head : all, mid: [v.x, v.y, v.z], tall: Math.max(0, still.hi[1] - still.lo[1]), reach };
}
export const put = (o: Object3D, c: CF): void => { o.matrix.fromArray(matrix(c)); o.matrixWorldNeedsUpdate = true; };
