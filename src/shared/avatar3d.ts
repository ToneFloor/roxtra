// Pure logic for the 3D avatar viewer: render request body, CDN hash URLs, OBJ/MTL parsing (with smooth normals and
// vertex colours), session cache keys, and building "this item on that avatar" definitions.
// Route (docs/port/specs/avatar3d.md): POST avatar.roblox.com/v1/avatar/render with thumbnailType "3d" (needs the
// viewer's session) → imageUrl = JSON {camera, aabb, obj, mtl, textures} of CDN hashes → OBJ + MTL + PNG textures.

export type V2Avatar = {
  playerAvatarType: "R6" | "R15";
  scales?: Record<string, number>;
  bodyColor3s?: Record<string, string>;
  assets?: { id: number; assetType?: { id: number; name: string }; currentVersionId?: number; meta?: unknown }[];
};
export type Vec3 = { x: number; y: number; z: number };
export type Thumb3d = { camera?: { position: Vec3; direction: Vec3; fov: number }; aabb?: { min: Vec3; max: Vec3 }; obj: string; mtl?: string; textures?: string[] };

export type Fail = "login" | "nowebgl" | "error" | "rate";
/** Duck-typed across bundles (the viewer bundle and a content bundle each have their own class): check `kind`, not instanceof. */
export class Avatar3dError extends Error {
  constructor(public kind: Fail, msg: string = kind, public retryAfter = 0) { super(msg); }
}
export const failNote = (k: Fail, retryAfter = 0): string =>
  k === "login" ? "Log in to Roblox to see this avatar in 3D (Roblox only renders it for signed-in viewers). Item list below."
    : k === "nowebgl" ? "3D view unavailable: WebGL is off in this browser. Item list below."
    : k === "rate" ? `Roblox limits how often 3D models can be built. Try again in ${Math.max(1, Math.round(retryAfter || 30))} s. Item list below.`
    : "Couldn't build the 3D avatar right now. Item list below.";

const PARTS = ["head", "torso", "rightArm", "leftArm", "rightLeg", "leftLeg"] as const;

/** Body of POST /v1/avatar/render for a 3D thumbnail of this avatar (hex body colours from the v2 avatar API). */
export function renderBody(av: V2Avatar) {
  const c3 = av.bodyColor3s ?? {};
  const bodyColors: Record<string, string> = {};
  for (const p of PARTS) {
    const hex = c3[`${p}Color3`];
    if (hex) bodyColors[`${p}Color`] = hex.startsWith("#") ? hex : `#${hex}`;
  }
  return {
    thumbnailConfig: { thumbnailId: 3, thumbnailType: "3d", size: "420x420" },
    avatarDefinition: {
      assets: (av.assets ?? []).map((a) => {
        const o: Record<string, unknown> = { id: a.id };
        if (a.assetType) o.assetType = a.assetType;
        if (a.currentVersionId) o.currentVersionId = a.currentVersionId;
        if (a.meta) o.meta = a.meta; // raw here (cache keys); shared/avatarRender.ts sends only what the route takes (renderMeta.ts)
        return o;
      }),
      bodyColors,
      scales: av.scales ?? {},
      playerAvatarType: { playerAvatarType: av.playerAvatarType },
    },
  };
}
export type RenderBody = ReturnType<typeof renderBody>;

/**
 * Roblox CDN URL for a content hash: t{n}.rbxcdn.com where n = (31 XOR each char code) mod 8.
 * A full URL is accepted only when it is https on a *.rbxcdn.com host; anything else throws, so the viewer can never
 * be pointed at another host by a response or a caller.
 */
export function hashUrl(hash: string): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(hash) || hash.startsWith("//")) {
    let u: URL;
    try { u = new URL(hash); } catch { throw new Error("3D: bad model URL"); }
    if (u.protocol !== "https:" || !/^[a-z0-9-]+\.rbxcdn\.com$/i.test(u.hostname)) throw new Error("3D: model URL is not on the Roblox CDN");
    return u.href;
  }
  if (!/^[A-Za-z0-9_-]{4,160}$/.test(hash)) throw new Error("3D: bad model hash");
  let n = 31;
  for (let i = 0; i < hash.length; i++) n ^= hash.charCodeAt(i);
  return `https://t${n % 8}.rbxcdn.com/${hash}`;
}

/** Back-off between render polls (ms); null = give up. Roblox returns Pending while it builds the model. */
export const pollDelay = (attempt: number): number | null => (attempt >= 10 ? null : Math.min(1000 + attempt * 500, 3000));

// ── Session cache keys ───────────────────────────────────────────────────────
/** JSON with object keys sorted, so equal definitions always serialise identically. */
export function stableStringify(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v) ?? "null";
}
/** Two independent 32-bit FNV-1a passes, hex: a short key for a string (collisions are harmless here: a wrong cache hit needs both to match). */
export function fnvKey(s: string): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0xdeadbeef;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ ((c << 5) | (c >>> 3)), 0x85ebca6b) >>> 0;
    b = (b ^ (b >>> 13)) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}
/** Cache key of a render body: same avatar (any key order, any asset order) → same key; any asset, colour or scale change → different. */
export function definitionKey(body: RenderBody): string {
  const def = body.avatarDefinition;
  const assets = [...def.assets].sort((x, y) => Number(x.id) - Number(y.id));
  return fnvKey(stableStringify({ cfg: body.thumbnailConfig, def: { ...def, assets } }));
}

// ── Building "item on avatar" definitions ────────────────────────────────────
export const ASSET_NAME: Record<number, string> = {
  2: "TShirt", 8: "Hat", 11: "Shirt", 12: "Pants", 17: "Head", 18: "Face", 19: "Gear", 27: "Torso", 28: "RightArm", 29: "LeftArm",
  30: "LeftLeg", 31: "RightLeg", 41: "HairAccessory", 42: "FaceAccessory", 43: "NeckAccessory", 44: "ShoulderAccessory",
  45: "FrontAccessory", 46: "BackAccessory", 47: "WaistAccessory", 57: "EarAccessory", 58: "EyeAccessory",
  64: "TShirtAccessory", 65: "ShirtAccessory", 66: "PantsAccessory", 67: "JacketAccessory", 68: "SweaterAccessory",
  69: "ShortsAccessory", 70: "LeftShoeAccessory", 71: "RightShoeAccessory", 72: "DressSkirtAccessory", 79: "DynamicHead",
};
/** Types where wearing a second one makes no sense: the new item replaces the worn one of the same type. */
const SINGLE = new Set([2, 11, 12, 17, 18, 19, 27, 28, 29, 30, 31, 41, 64, 65, 66, 67, 68, 69, 70, 71, 72, 79]);
/** Accessory types people stack (hats, glasses, neck, shoulder...): the item is added, up to Roblox's limit. */
const STACK = new Set([8, 42, 43, 44, 45, 46, 47, 57, 58]);
/** Head types exclude each other (a classic head and a dynamic head cannot both be on). */
const HEADS = [17, 79];
export const MAX_ACCESSORIES = 10;
const ACCESSORY = new Set([8, 41, 42, 43, 44, 45, 46, 47, 57, 58]);

/** Can an item of this asset type be shown on an avatar render? (Animations, places, audio, packages and bundles cannot.) */
export const previewable = (assetTypeId: number | undefined): boolean => assetTypeId != null && (SINGLE.has(assetTypeId) || STACK.has(assetTypeId));

/** A plain grey R15 stand-in used when the item is shown "on a mannequin". */
export function mannequinAvatar(): V2Avatar {
  const grey = "A3A2A5";
  return {
    playerAvatarType: "R15",
    scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 },
    bodyColor3s: { headColor3: grey, torsoColor3: grey, rightArmColor3: grey, leftArmColor3: grey, rightLegColor3: grey, leftLegColor3: grey },
    assets: [],
  };
}

/**
 * The avatar definition for "this item on that avatar" (base = a worn avatar, or null/mannequin).
 * Single-slot types (shirt, pants, hair, layered clothing, body parts...) replace the worn item of that type; head
 * types replace each other; stackable accessories are added (the oldest of the same type goes if the limit of 10 is hit).
 * Returns null when the item cannot be rendered on an avatar. Never mutates `base`.
 */
export function buildItemAvatar(base: V2Avatar | null, item: { id: number; assetTypeId: number }): V2Avatar | null {
  if (!previewable(item.assetTypeId)) return null;
  const av = base ?? mannequinAvatar();
  const t = item.assetTypeId;
  const kind = (a: NonNullable<V2Avatar["assets"]>[number]) => a.assetType?.id;
  let assets = (av.assets ?? []).map((a) => ({ ...a }));
  if (assets.some((a) => a.id === item.id)) return { ...av, assets }; // already worn: nothing to change
  const entry = { id: item.id, assetType: { id: t, name: ASSET_NAME[t] ?? String(t) } };
  if (SINGLE.has(t)) {
    const clash = HEADS.includes(t) ? HEADS : [t];
    assets = assets.filter((a) => !clash.includes(kind(a) ?? -1));
  } else if (assets.filter((a) => ACCESSORY.has(kind(a) ?? -1)).length >= MAX_ACCESSORIES) {
    const i = assets.findIndex((a) => kind(a) === t);
    const drop = i >= 0 ? i : assets.findIndex((a) => ACCESSORY.has(kind(a) ?? -1));
    assets.splice(drop, 1);
  }
  assets.push(entry);
  return { ...av, assets };
}

// ── Materials ────────────────────────────────────────────────────────────────
export type Material = { kd: [number, number, number]; map?: string; d: number };
/** MTL → materials by name (Kd colour, map_Kd texture, d opacity; Tr = 1 - d). */
export function parseMtl(text: string): Map<string, Material> {
  const out = new Map<string, Material>();
  let cur: Material | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const sp = line.indexOf(" ");
    if (sp < 0) continue;
    const key = line.slice(0, sp), rest = line.slice(sp + 1).trim();
    if (key === "newmtl") { cur = { kd: [1, 1, 1], d: 1 }; out.set(rest, cur); continue; }
    if (!cur) continue;
    if (key === "Kd") { const v = rest.split(/\s+/).map(Number); if (v.length >= 3 && v.every(Number.isFinite)) cur.kd = [v[0], v[1], v[2]]; }
    else if (key === "map_Kd") cur.map = rest.split(/\s+/).pop();
    else if (key === "d") { const v = Number(rest); if (Number.isFinite(v)) cur.d = v; }
    else if (key === "Tr") { const v = Number(rest); if (Number.isFinite(v)) cur.d = 1 - v; }
  }
  return out;
}

// ── OBJ ──────────────────────────────────────────────────────────────────────
/** One draw batch: non-indexed triangles, interleaved [px,py,pz, nx,ny,nz, u,v] per vertex; optional rgb per vertex. */
export type Batch = { material: string; data: Float32Array; count: number; colors?: Float32Array; group?: string };
export type Mesh = { batches: Batch[]; min: Vec3; max: Vec3; tris: number };

/** Faces whose normals differ by more than this stay a hard edge when normals are computed (so boxes stay boxy, spheres go smooth). */
export const CREASE_DEG = 60;

/**
 * OBJ → per-material triangle batches. Polygons are fan-triangulated; negative indices and missing vt handled.
 * `v x y z [r g b [a]]`: the first three numbers are the position, the next three (Roblox writes 7 numbers) a vertex
 * colour, kept per batch only when it is not plain white. Corners without `vn` get smooth normals (area-weighted
 * average of the faces sharing the vertex position, limited to faces within CREASE_DEG of this one).
 */
/** Work caps for parseObj: a real avatar is a few tens of thousands of triangles; anything far past these is refused. */
export const OBJ_LIMITS = { chars: 64 * 1024 * 1024, verts: 1_000_000, tris: 1_000_000, weldScan: 64 } as const;
const tooBig = () => new Avatar3dError("error", "mesh too large");

/** `byGroup`: also split batches by OBJ group (`g` / `o` lines); each batch then carries its `group` name (the avatar editor moves one accessory part). */
export function parseObj(text: string, crease = CREASE_DEG, byGroup = false): Mesh {
  if (text.length > OBJ_LIMITS.chars) throw tooBig();
  const v: number[] = [], vcol: number[] = [], vt: number[] = [], vn: number[] = [];
  let grp = "", mat = "";
  const keyOf = () => (byGroup ? grp + "\u0001" + mat : mat);
  const names: string[] = [keyOf()];
  const gid = new Map<string, number>([[names[0], 0]]);
  let cur = 0;
  const pickKey = () => { const name = keyOf(); let g = gid.get(name); if (g === undefined) { g = names.length; names.push(name); gid.set(name, g); } cur = g; };
  const T: number[] = []; // per triangle: p0,t0,n0, p1,t1,n1, p2,t2,n2 (resolved, 0-based, -1 = none)
  const TG: number[] = []; // per triangle: group
  const min = { x: Infinity, y: Infinity, z: Infinity }, max = { x: -Infinity, y: -Infinity, z: -Infinity };
  const idx = (s: string | undefined, len: number) => {
    if (!s) return -1;
    const n = parseInt(s, 10);
    return Number.isNaN(n) ? -1 : n < 0 ? len + n : n - 1;
  };
  let colMax = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === "#") continue;
    const parts = line.split(/\s+/);
    const k = parts[0];
    if (k === "v") {
      if (v.length >= OBJ_LIMITS.verts * 3) throw tooBig();
      v.push(+parts[1], +parts[2], +parts[3]);
      if (parts.length >= 7) {
        const r = +parts[4], g = +parts[5], b = +parts[6];
        if ([r, g, b].every(Number.isFinite)) { vcol.push(r, g, b); colMax = Math.max(colMax, r, g, b); } else vcol.push(1, 1, 1);
      } else vcol.push(1, 1, 1);
    }
    else if (k === "vt") { if (vt.length >= OBJ_LIMITS.verts * 2) throw tooBig(); vt.push(+parts[1], +(parts[2] ?? 0)); }
    else if (k === "vn") { if (vn.length >= OBJ_LIMITS.verts * 3) throw tooBig(); vn.push(+parts[1], +parts[2], +parts[3]); }
    else if (k === "usemtl") { mat = parts.slice(1).join(" "); pickKey(); }
    else if (byGroup && (k === "g" || k === "o")) { grp = parts.slice(1).join(" "); pickKey(); }
    else if (k === "f" && parts.length >= 4) {
      if (TG.length + parts.length - 3 > OBJ_LIMITS.tris) throw tooBig(); // a polygon of n corners is n-2 triangles
      const corners = parts.slice(1).map((c) => {
        const [a, b, n] = c.split("/");
        return [idx(a, v.length / 3), idx(b, vt.length / 2), idx(n, vn.length / 3)];
      });
      for (let i = 1; i + 1 < corners.length; i++) {
        const tri = [corners[0], corners[i], corners[i + 1]];
        if (tri.some((c) => c[0] < 0 || c[0] * 3 + 2 >= v.length)) continue;
        for (const c of tri) T.push(c[0], c[1], c[2]);
        TG.push(cur);
      }
    }
  }
  const nT = TG.length;
  // vertex colours may be written 0-255
  const cscale = colMax > 1.5 ? 1 / 255 : 1;
  // unit face normals + area-weighted ones
  const FN = new Float32Array(nT * 3), FA = new Float32Array(nT * 3);
  let needNormals = false;
  const degenerate = new Set<number>();
  for (let t = 0; t < nT; t++) {
    const p = [T[t * 9], T[t * 9 + 3], T[t * 9 + 6]];
    const ux = v[p[1] * 3] - v[p[0] * 3], uy = v[p[1] * 3 + 1] - v[p[0] * 3 + 1], uz = v[p[1] * 3 + 2] - v[p[0] * 3 + 2];
    const wx = v[p[2] * 3] - v[p[0] * 3], wy = v[p[2] * 3 + 1] - v[p[0] * 3 + 1], wz = v[p[2] * 3 + 2] - v[p[0] * 3 + 2];
    const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx;
    const fl = Math.hypot(fx, fy, fz);
    FA[t * 3] = fx; FA[t * 3 + 1] = fy; FA[t * 3 + 2] = fz;
    if (fl > 1e-12) { FN[t * 3] = fx / fl; FN[t * 3 + 1] = fy / fl; FN[t * 3 + 2] = fz / fl; } else { FN[t * 3 + 1] = 1; degenerate.add(t); } // zero-area (e.g. a sphere's pole): invisible, but give it a sane normal below
    for (let c = 0; c < 3; c++) {
      const n = T[t * 9 + c * 3 + 2];
      if (!(n >= 0 && n * 3 + 2 < vn.length && Math.hypot(vn[n * 3], vn[n * 3 + 1], vn[n * 3 + 2]) > 1e-6)) needNormals = true;
    }
  }
  // weld positions (same place, different index) so seams between faces that share a corner are smooth too
  let weldOf: Int32Array | null = null, byWeld: Map<number, number[]> | null = null;
  if (needNormals) {
    const nV = v.length / 3;
    weldOf = new Int32Array(nV);
    const keys = new Map<string, number>();
    for (let i = 0; i < nV; i++) {
      const key = `${Math.round(v[i * 3] * 1e4)},${Math.round(v[i * 3 + 1] * 1e4)},${Math.round(v[i * 3 + 2] * 1e4)}`;
      let w = keys.get(key);
      if (w === undefined) { w = keys.size; keys.set(key, w); }
      weldOf[i] = w;
    }
    byWeld = new Map();
    for (let t = 0; t < nT; t++) for (let c = 0; c < 3; c++) {
      const w = weldOf[T[t * 9 + c * 3]];
      const l = byWeld.get(w); if (l) { if (l[l.length - 1] !== t) l.push(t); } else byWeld.set(w, [t]);
    }
  }
  const cosC = Math.cos((crease * Math.PI) / 180);
  // A point shared by very many triangles (a fan, a hostile file) would make the per-corner crease scan below quadratic.
  // Past OBJ_LIMITS.weldScan neighbours, every corner at that point takes the whole point's area-weighted normal instead,
  // summed once and kept in this Map, so the work stays linear in the triangle count.
  const wholeSum = new Map<number, [number, number, number]>();
  const sumOf = (w: number): [number, number, number] => {
    let s = wholeSum.get(w);
    if (!s) {
      let sx = 0, sy = 0, sz = 0;
      for (const u of byWeld!.get(w)!) { if (degenerate.has(u)) continue; sx += FA[u * 3]; sy += FA[u * 3 + 1]; sz += FA[u * 3 + 2]; }
      wholeSum.set(w, (s = [sx, sy, sz]));
    }
    return s;
  };
  const smooth = (t: number, c: number): [number, number, number] => {
    const w = weldOf![T[t * 9 + c * 3]];
    let sx = 0, sy = 0, sz = 0;
    const fx = FN[t * 3], fy = FN[t * 3 + 1], fz = FN[t * 3 + 2];
    const flat = degenerate.has(t); // a zero-area triangle has no direction of its own: take every neighbour
    const around = byWeld!.get(w)!;
    if (around.length > OBJ_LIMITS.weldScan) {
      [sx, sy, sz] = sumOf(w);
      const l = Math.hypot(sx, sy, sz);
      return l > 1e-12 ? [sx / l, sy / l, sz / l] : [fx, fy, fz];
    }
    for (const u of around) {
      if (degenerate.has(u)) continue;
      if (!flat && fx * FN[u * 3] + fy * FN[u * 3 + 1] + fz * FN[u * 3 + 2] < cosC) continue;
      sx += FA[u * 3]; sy += FA[u * 3 + 1]; sz += FA[u * 3 + 2];
    }
    const l = Math.hypot(sx, sy, sz);
    return l > 1e-12 ? [sx / l, sy / l, sz / l] : [fx, fy, fz];
  };
  const per: number[][] = names.map(() => []);
  const perC: number[][] = names.map(() => []);
  const colored: boolean[] = names.map(() => false);
  for (let t = 0; t < nT; t++) {
    const g = TG[t], arr = per[g], carr = perC[g];
    for (let c = 0; c < 3; c++) {
      const p = T[t * 9 + c * 3], ti = T[t * 9 + c * 3 + 1], n = T[t * 9 + c * 3 + 2];
      const x = v[p * 3], y = v[p * 3 + 1], z = v[p * 3 + 2];
      if (x < min.x) min.x = x; if (y < min.y) min.y = y; if (z < min.z) min.z = z;
      if (x > max.x) max.x = x; if (y > max.y) max.y = y; if (z > max.z) max.z = z;
      const hasN = n >= 0 && n * 3 + 2 < vn.length && Math.hypot(vn[n * 3], vn[n * 3 + 1], vn[n * 3 + 2]) > 1e-6;
      const hasT = ti >= 0 && ti * 2 + 1 < vt.length;
      const N: [number, number, number] = hasN ? [vn[n * 3], vn[n * 3 + 1], vn[n * 3 + 2]] : smooth(t, c);
      arr.push(x, y, z, N[0], N[1], N[2], hasT ? vt[ti * 2] : 0, hasT ? vt[ti * 2 + 1] : 0);
      const r = vcol[p * 3] * cscale, gg = vcol[p * 3 + 1] * cscale, b = vcol[p * 3 + 2] * cscale;
      carr.push(r, gg, b);
      if (r < 0.995 || gg < 0.995 || b < 0.995) colored[g] = true;
    }
  }
  const batches: Batch[] = [];
  names.forEach((key, g) => {
    if (!per[g].length) return;
    const cut = byGroup ? key.indexOf("\u0001") : -1, material = cut < 0 ? key : key.slice(cut + 1);
    batches.push({ material, data: new Float32Array(per[g]), count: per[g].length / 8, ...(colored[g] ? { colors: new Float32Array(perC[g]) } : {}), ...(cut >= 0 ? { group: key.slice(0, cut) } : {}) });
  });
  return { batches, min, max, tris: nT };
}

/** Initial orbit (yaw, pitch, distance) around the box centre, from Roblox's suggested thumbnail camera if present. */
export function initialOrbit(mesh: Pick<Mesh, "min" | "max">, cam?: Thumb3d["camera"]) {
  const c = { x: (mesh.min.x + mesh.max.x) / 2, y: (mesh.min.y + mesh.max.y) / 2, z: (mesh.min.z + mesh.max.z) / 2 };
  const size = Math.max(mesh.max.x - mesh.min.x, mesh.max.y - mesh.min.y, mesh.max.z - mesh.min.z) || 1;
  const fit = size * 2.4; // whole box in a 30° vertical field of view with a margin
  if (cam && Number.isFinite(cam.position?.x)) {
    const dx = cam.position.x - c.x, dy = cam.position.y - c.y, dz = cam.position.z - c.z;
    const flat = Math.hypot(dx, dz);
    if (flat > 1e-6) return { center: c, yaw: Math.atan2(dx, dz), pitch: Math.max(-0.5, Math.min(0.5, Math.atan2(dy, flat))), dist: fit, size };
  }
  return { center: c, yaw: 0, pitch: 0.1, dist: fit, size };
}

/**
 * Camera distance that keeps the whole box in view for this aspect ratio (width / height): the tall box limits a wide
 * view, the wide one a narrow phone-sized view. `margin` is extra room around the box (1.15 = 15 %).
 */
export function fitDistance(min: Vec3, max: Vec3, fovY: number, aspect: number, margin = 1.18): number {
  const ex = max.x - min.x, ey = max.y - min.y, ez = max.z - min.z;
  const t = Math.tan(fovY / 2), a = Math.max(aspect, 0.2);
  const half = Math.max(ez, ex) / 2; // depth in front of the centre (the box turns, so the wider of x/z)
  const needY = (ey / 2) * margin / t + half;
  const needX = (Math.max(ex, ez) / 2) * margin / (t * a) + half;
  return Math.max(needY, needX, 1e-3);
}

/** One-line note for a failed 3D build, for panels that are not the banned-profile page (no "item list below"). */
export function plainNote(kind: Fail, retryAfter = 0): string {
  return kind === "login" ? "Log in to Roblox to see 3D models (Roblox only builds them for signed-in viewers)."
    : kind === "nowebgl" ? "3D view unavailable: WebGL is off in this browser."
    : kind === "rate" ? `Roblox limits how often 3D models can be built. Try again in ${Math.max(1, Math.round(retryAfter || 30))} s.`
    : "Couldn't build the 3D model right now. Try again in a moment.";
}
