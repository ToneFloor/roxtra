// A finished figure from the worker as three.js objects. What the last figures used stays on the graphics card, the rest is freed.
import { Bone, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NoColorSpace, type Object3D, RepeatWrapping, RGBAFormat, type ShaderMaterial, Skeleton, SkinnedMesh, Sphere, Texture, Vector3 } from "three";
import { grow, NOBOX } from "./bake";
import type { Box, Figure, Geo, Hang, Img } from "./kinds";
import { material, type Lights } from "./material";
import { inv, matrix, mul, type V3 } from "./math";
import type { CF } from "./rbxm";

const KEEP = 3;
export type Shown = { figure: Figure; root: Group; bones: Bone[]; /** which pieces an item has */ items: Map<number, Object3D[]>; hangs: Map<number, Hang>; free(): void };

export function makeStore(lights: Lights, anisotropy: number) {
  const geos = new Map<string, BufferGeometry>(), images = new Map<string, Texture>(), recent: Set<string>[] = [];
  function geometry(g: Geo): BufferGeometry {
    const b = new BufferGeometry(), put = (name: string, a: ArrayLike<number> & { BYTES_PER_ELEMENT: number }, k: number, norm = false) => b.setAttribute(name, new BufferAttribute(a as Float32Array, k, norm));
    put("position", g.pos, 3); put("normal", g.nor, 3); put("uv", g.uv, 2); b.setIndex(new BufferAttribute(g.pos.length / 3 < 65536 ? Uint16Array.from(g.idx) : g.idx, 1));
    if (g.col) put("col", g.col, 4, true); if (g.tan) put("tan4", g.tan, 4); if (g.area) put("area", g.area, 1);
    if (g.joint && g.weight) { put("skinIndex", g.joint, 4); put("skinWeight", g.weight, 4, true); }
    return b;
  }
  function texture(i: Img): Texture {
    const t = i.data ? new DataTexture(i.data, i.w, i.h, RGBAFormat) : new Texture(i.bitmap as unknown as HTMLImageElement);
    t.colorSpace = NoColorSpace; t.flipY = false; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = anisotropy; t.wrapS = t.wrapT = i.data ? ClampToEdgeWrapping : RepeatWrapping; t.needsUpdate = true;
    if (i.bitmap) { const b = i.bitmap; t.onUpdate = () => { b.close(); t.onUpdate = null; }; } // the card has it now
    return t;
  }
  const image = (key: string | null) => key === null ? null : images.get(key) ?? null;
  return {
    get have() { return [...geos.keys(), ...images.keys()]; }, image,
    /** Takes in what is new. Uploading comes later, picture by picture. */
    take(f: Figure): Texture[] { for (const g of f.geos) geos.set(g.key, geometry(g)); const fresh = f.images.map((i) => { const t = texture(i); images.set(i.key, t); return t; }); return fresh; },
    build(f: Figure, aside = false): Shown {
      const root = new Group(), bones = f.bones.map((b) => { const x = new Bone(); x.name = b.name; x.matrixAutoUpdate = false; return x; }), tones = { value: f.tones.map((t) => new Vector3(...t)) }, items = new Map<number, Object3D[]>(), made: ShaderMaterial[] = [], used = new Set<string>();
      f.bones.forEach((b, i) => { put(bones[i]!, mul(b.c0, inv(b.c1))); (b.up < 0 ? root : bones[b.up]!).add(bones[i]!); });
      const skeleton = new Skeleton(bones, f.bones.map((b) => new Matrix4().fromArray(matrix(inv(b.at)))));
      for (const p of f.pieces) {
        const g = geos.get(p.geo); if (!g) continue; used.add(p.geo); for (const k of [p.skin.map, p.skin.normal, p.skin.rough, p.skin.metal, p.skin.glow?.mask]) if (k) used.add(k);
        const m = material(p.skin, image, lights, tones, { col: !!g.getAttribute("col"), tan: !!g.getAttribute("tan4") }), mesh = p.bone < 0 ? new SkinnedMesh(g, m) : new Mesh(g, m); made.push(m);
        if (mesh instanceof SkinnedMesh) { mesh.bind(skeleton, new Matrix4()); mesh.frustumCulled = false; mesh.boundingSphere = new Sphere(new Vector3(0, 0, 0), 1e3); }
        mesh.matrixAutoUpdate = false; mesh.userData["onHead"] = p.onHead; put(mesh, p.place); mesh.castShadow = p.skin.alpha >= 0.5; (p.bone < 0 ? root : bones[p.bone]!).add(mesh);
        const own = items.get(p.id); if (own) own.push(mesh); else items.set(p.id, [mesh]);
      }
      if (!aside) { recent.push(used); while (recent.length > KEEP) recent.shift(); }
      return { figure: f, root, bones, items, hangs: new Map(f.hangs), free() {
        root.removeFromParent(); skeleton.dispose(); for (const m of made) m.dispose();
      } };
    },
    /** Frees what none of the last figures uses. Not while a new one is being made: that one counts on what was here. */
    sweep() { const live = new Set(recent.flatMap((s) => [...s])); for (const [k, g] of geos) if (!live.has(k)) { g.dispose(); geos.delete(k); } for (const [k, t] of images) if (!live.has(k)) { t.dispose(); images.delete(k); } },
    stop() { for (const g of geos.values()) g.dispose(); for (const t of images.values()) t.dispose(); geos.clear(); images.clear(); },
  };
}
/** The box around a figure as it stands now, and around its head with what is on it, in the scene. */
export function bounds(s: Shown): { box: Box; head: Box; /** the middle of the bare head */ mid: V3 } {
  const all: Box = { lo: [...NOBOX.lo], hi: [...NOBOX.hi] }, head: Box = { lo: [...NOBOX.lo], hi: [...NOBOX.hi] }, v = new Vector3(), top = s.figure.bones.findIndex((b) => b.name === "Head"); s.root.updateMatrixWorld(true);
  for (const o of [...s.items.values()].flat()) if (o instanceof Mesh) {
    const own: Box = { lo: [...NOBOX.lo], hi: [...NOBOX.hi] }, p = o.geometry.getAttribute("position"); if (o instanceof SkinnedMesh) o.skeleton.update();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p as BufferAttribute, i); if (o instanceof SkinnedMesh) o.applyBoneTransform(i, v); v.applyMatrix4(o.matrixWorld); const a = [v.x, v.y, v.z]; for (let k = 0; k < 3; k++) { own.lo[k] = Math.min(own.lo[k]!, a[k]!); own.hi[k] = Math.max(own.hi[k]!, a[k]!); } }
    grow(all, own); if (o.userData["onHead"] || o.parent === s.bones[top]) grow(head, own);
  }
  v.setFromMatrixPosition((s.bones[top] ?? s.root).matrixWorld); return { box: all, head: head.lo[0] < head.hi[0] ? head : all, mid: [v.x, v.y, v.z] };
}
export const put = (o: Object3D, c: CF): void => { o.matrix.fromArray(matrix(c)); o.matrixWorldNeedsUpdate = true; };
