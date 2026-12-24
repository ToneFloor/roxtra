// The body of a look: which part comes from which item, how far each one is stretched, and where it stands when nobody moves it.
import type { Look } from "../../look/types";
import { sane } from "./caps";
import { at, clamp, ID, inv, mul, scaled, type V3 } from "./math";
import { fileOf, kidOf, list, num, str, within, type CF, type Inst } from "./rbxm";
import type { Mesh } from "./mesh";
import { MOLDS, newer } from "./mold";
import { MOOD } from "./moves";
import { JOINTS15, JOINTS6, points, R15, R6, SMILE, standard, stretch, type Standard } from "./rig";

export type Ref = number | string;
/** What the worker can ask for. Every file comes once. */
export type Files = { model(id: Ref, format?: string): Promise<Inst[]>; mesh(ref: Ref, of: number): Promise<Mesh>; /** Notes an item that can't be shown. */ lost(id: number): void; /** hears each part as soon as its item is read */ part?(p: Part): void };
export type Cage = { mesh: Ref; origin: CF };
export type Part = {
  name: string; /** the item it comes from, 0: Roblox's default */ of: number; mesh: Ref | null; /** mesh -> part, only stretch and move */ fit: CF; /** part -> figure, at rest */ cf: CF; size: V3; stretch: V3; points: Map<string, CF>;
  tex: Ref | null; skin: Inst | null; cage: Cage | null; /** the object it was read from */ from: Inst | null; /** R6 body textures under and over the clothes */ under: Ref | null; over: Ref | null; /** the picture on the front of a head of the old kind */ face: Ref | null;
};
export type Joint = { child: string; up: string; c0: CF; c1: CF };
export type Body = { type: "R6" | "R15"; parts: Map<string, Part>; joints: Joint[]; /** height of the root's middle above the floor */ hip: number; /** how far a thing on this part is stretched, by the standard it was made for */ scale(part: string, made: Standard): V3 };

const SLOTS: Record<number, string[]> = { 17: ["Head"], 79: ["Head"], 27: ["UpperTorso", "LowerTorso"], 28: ["RightUpperArm", "RightLowerArm", "RightHand"], 29: ["LeftUpperArm", "LeftLowerArm", "LeftHand"], 30: ["LeftUpperLeg", "LeftLowerLeg", "LeftFoot"], 31: ["RightUpperLeg", "RightLowerLeg", "RightFoot"] };
const SLOTS6: Record<number, string> = { 17: "Head", 79: "Head", 27: "Torso", 28: "Right Arm", 29: "Left Arm", 30: "Left Leg", 31: "Right Leg" };
/** The part number inside a CharacterMesh is not always right in old items: the item's own type counts. */
const mesh6: Record<string, string> = { Torso: "avatar/meshes/torso.mesh", "Left Arm": "avatar/meshes/leftarm.mesh", "Right Arm": "avatar/meshes/rightarm.mesh", "Left Leg": "avatar/meshes/leftleg.mesh", "Right Leg": "avatar/meshes/rightleg.mesh" };
const HEAD_MESH = "avatar/heads/head.mesh", FACE = "textures/face.png";
/** Ask for the form of a head that has a face that can move. */
const HEAD_FORM = "avatar_meshpart_head";
const own = (i: Inst, name: string, cls = "Vector3Value"): number[] | null => { const v = i.kids.find((k) => k.name === name && k.cls === cls)?.props.get("Value"); return Array.isArray(v) ? v : null; };
/** A text value beside the part, like the standard it was made for. */
export const text = (i: Inst, name: string) => { const k = i.kids.find((x) => x.name === name && x.cls === "StringValue"); return k ? str(k, "Value") : ""; };
export const near = (v: number) => (Math.abs(v) < 1e-3 ? 1e-3 : v);

function plain(name: string, type: "R6" | "R15"): Part & { made: Standard } {
  const row = (type === "R15" ? R15 : R6)[name]!, size: V3 = [row[0], row[1], row[2]];
  return { name, of: 0, mesh: row[3] || (name === "Head" ? HEAD_MESH : mesh6[name] ?? null), fit: ID, cf: ID, size, stretch: [1, 1, 1], points: points(row), tex: name === "Head" && type === "R15" ? SMILE : null, skin: null, cage: row[5] ? { mesh: row[5], origin: at(...row[6]!) } : null, from: null, under: null, over: null, face: null, made: "Classic" };
}
/** A MeshPart as it is before any stretch. */
function meshPart(i: Inst, name: string, of: number, base: Part): Part & { made: Standard } {
  const size = own(i, "OriginalSize") ?? list(i, "Size", [1, 1, 1]), init = list(i, "InitialSize", size), wrap = kidOf(i, "WrapTarget"), cage = wrap ? fileOf(str(wrap, "CageMeshId")) : null, pts = new Map<string, CF>();
  for (const k of i.kids) if (k.cls === "Attachment") { const cf = list(k, "CFrame", ID), p = own(k, "OriginalPosition"); pts.set(k.name, p ? [...p, ...cf.slice(3)] : cf); }
  for (const [k, v] of base.points) if (!pts.has(k)) pts.set(k, v);
  return { ...base, of, mesh: num(i, "Transparency") < 1 ? fileOf(str(i, "MeshId")) : null, fit: scaled(size[0]! / near(init[0]!), size[1]! / near(init[1]!), size[2]! / near(init[2]!)), size: size.slice(0, 3) as V3, points: pts, tex: fileOf(str(i, "TextureId")), skin: kidOf(i, "SurfaceAppearance") ?? null,
    cage: cage && wrap ? { mesh: cage, origin: list(wrap, "CageOrigin", ID) } : null, from: i, name, made: standard(text(i, "AvatarPartScaleType")) };
}
/** A head that can move in the shape of a classic one. The new surface is a file like any other: its name says how to make it. `to`: the classic head, null: the same head in another size; `mood`: the worn one, for the light on newer heads. */
function molded(p: Part, shape: string, late: boolean, to: Part & { made: Standard } | null, mood: number): Part & { made?: Standard } {
  const [, [wide], , , [neck = -0.5, behind = 0] = [], tops = [], olderTops = tops] = MOLDS[shape]!, [hat = 0.6, eyes = 0, ahead = -0.6, back = 0] = late ? tops : olderTops, top = at(0, hat, back);
  const points = new Map([...p.points, ["NeckRigAttachment", at(0, neck, behind)], ["HatAttachment", top], ["HairAttachment", top], ["FaceFrontAttachment", at(0, eyes, ahead)], ["FaceCenterAttachment", at(0, eyes, 0)]]);
  const size = to ? to.size : p.size.map((v) => v * wide) as V3, bigger = scaled(size[0] / near(p.size[0]), size[1] / near(p.size[1]), size[2] / near(p.size[2])), cage = to?.cage ?? (p.cage && { ...p.cage, origin: mul(bigger, p.cage.origin) }); // not every classic head has a shell for hair
  return { ...p, points, size, cage, ...(to ? { made: to.made, mesh: p.mesh && `mold:${JSON.stringify([p.mesh, p.fit, HEAD_MESH, to.mesh, to.fit, shape, late && mood])}` } : { fit: mul(bigger, p.fit) }) };
}
/** Heads of the older kind: a SpecialMesh on the plain head part. */
function oldHead(i: Inst, of: number, base: Part): Part & { made: Standard } {
  const s = list(i, "Scale", [1, 1, 1]), o = list(i, "Offset", [0, 0, 0]), type = num(i, "MeshType", 5), id = fileOf(str(i, "MeshId")), pts = new Map(base.points);
  for (const k of i.kids) if (k.cls === "Attachment") pts.set(k.name, list(k, "CFrame", ID)); else if (k.cls === "Vector3Value" && k.name.endsWith("Attachment")) { const v = k.props.get("Value"); if (Array.isArray(v)) pts.set(k.name, at(v[0]!, v[1]!, v[2]!)); }
  const file = type === 5 && id !== null; // else a head shape Roblox draws itself (MeshType 0 is the classic head)
  const f = s.map((v) => file ? v : v / 1.25); // the usual scale of Roblox's own head is 1.25, and our file has that size already
  return { ...base, of, points: pts, mesh: file ? id : HEAD_MESH, fit: [...o, f[0]!, 0, 0, 0, f[1]!, 0, 0, 0, f[2]!], tex: file ? fileOf(str(i, "TextureId")) : null, from: i, made: standard(text(i, "AvatarPartScaleType")) };
}

/** The smallest and largest Roblox allows (avatar-rules; the depth goes half as far as the width). What is no number counts as the normal size. */
const SIZES = { height: [0.9, 1.05, 1], width: [0.7, 1, 1], depth: [0.85, 1, 1], head: [0.95, 1, 1], bodyType: [0, 1, 0], proportion: [0, 1, 0] } as const;
const sized = (s: Look["scales"], k: keyof typeof SIZES): number => { const [lo, hi, normal] = SIZES[k], v = Number(s?.[k]); return s && Number.isFinite(v) ? clamp(v, lo, hi) : normal; };
/** A part that is there to be seen, but has no surface or stands nowhere, is no part. */
const usable = (p: Part): boolean => (p.mesh !== null || num(p.from!, "Transparency") >= 1) && sane(...p.size) && [...p.points.values()].every((c) => sane(...c)) && p.fit.every(Number.isFinite);

export async function makeBody(look: Look, files: Files): Promise<Body> {
  const type = look.type === "R6" ? "R6" : "R15", s = type === "R15" ? look.scales : null, k = { h: sized(s, "height"), w: sized(s, "width"), d: sized(s, "depth"), head: sized(s, "head"), body: sized(s, "bodyType"), prop: sized(s, "proportion") };
  const parts = new Map<string, Part & { made?: Standard }>(Object.keys(type === "R15" ? R15 : R6).map((n) => [n, plain(n, type)])), put = (p: Part & { made?: Standard }) => { parts.set(p.name, p); files.part?.(p); };
  const flat = look.assets.filter((a) => a.assetType.id === 18).at(-1), faces = flat && files.model(flat.id); faces?.catch(() => { /* named below */ });
  await Promise.all(look.assets.map(async (a) => {
    const t = a.assetType.id, names = type === "R15" ? SLOTS[t] : SLOTS6[t] ? [SLOTS6[t]] : undefined; if (!names) return;
    const wish = names[0] === "Head" && a.meta?.["headShape"], shape = typeof wish === "string" && Object.hasOwn(MOLDS, wish) ? wish : "", id = shape ? MOLDS[shape]![0] : 0, form = id ? files.model(id, HEAD_FORM) : null; form?.catch(() => { /* named below */ });
    let roots: Inst[]; try { roots = await files.model(a.id, names[0] === "Head" ? HEAD_FORM : undefined); } catch { files.lost(a.id); return; }
    const folder = (n: string) => roots.find((r) => r.name === n)?.kids;
    if (names[0] === "Head") {
      const all = [...within(roots)], part = all.find((i) => i.cls === "MeshPart"), old = all.find((i) => i.cls === "SpecialMesh");
      const own = part ? meshPart(part, "Head", a.id, parts.get("Head")!) : old && !(num(old, "MeshType", 5) === 5 && str(old, "MeshId") && fileOf(str(old, "MeshId")) === null) ? oldHead(old, a.id, parts.get("Head")!) : null; if (!own || !usable(own)) { files.lost(a.id); return; } put(own); if (!shape || !part) return;
      try { const [mesh, roots] = await Promise.all([own.mesh === null ? null : files.mesh(own.mesh, a.id), form]), i = roots && [...within(roots)].find((x) => x.cls === "MeshPart" && x.props.has("MeshId")); if ((i || !form) && (!mesh || mesh.facs)) put(molded(own, shape, newer(mesh), i ? meshPart(i, "Head", id, plain("Head", type)) : null, look.assets.find((x) => x.assetType.id === 78)?.id ?? MOOD)); } catch { files.lost(a.id); } // its own shape stays
    } else if (type === "R6") {
      const m = [...within(folder("R6") ?? roots)].find((i) => i.cls === "CharacterMesh"); if (!m) { if (![...within(roots)].some((i) => i.cls === "MeshPart" && SLOTS[t]!.includes(i.name))) files.lost(a.id); return; } // a body only made for R15: Roblox shows the plain part
      const id = num(m, "MeshId"), p = parts.get(names[0]!)!; put({ ...p, of: a.id, ...(id > 0 ? { mesh: id } : {}), under: num(m, "BaseTextureId") || null, over: num(m, "OverlayTextureId") || null });
    } else {
      const kids = folder("R15ArtistIntent") ?? folder("R15Fixed") ?? [...within(roots)];
      const found = names.flatMap((name) => { const p = kids.find((i) => i.cls === "MeshPart" && i.name === name); return p ? [meshPart(p, name, a.id, parts.get(name)!)] : []; }), good = found.filter(usable); if (!good.length || good.length < found.length) files.lost(a.id); good.forEach(put);
    }
  }));
  // a flat face shows on heads of the old kind only: a head that can move has its own
  const head = parts.get("Head")!; let face: Ref | null = null;
  if (flat) try { const d = [...within(await faces!)].find((i) => i.cls === "Decal"); face = d ? fileOf(str(d, "Texture")) : null; if (face === null) files.lost(flat.id); } catch { files.lost(flat.id); }
  if (face !== null && !head.of) { head.mesh = HEAD_MESH; head.tex = null; }
  if (head.from?.cls === "SpecialMesh" || head.mesh === HEAD_MESH) head.face = face ?? (head.tex === null || head.mesh === HEAD_MESH ? FACE : null); // a head with its own picture has its face on it
  const scale = (part: string, made: Standard): V3 => { if (type === "R6") return [1, 1, 1]; const m = stretch(part, made, k.body, k.prop); return part === "Head" ? [m[0] * k.head, m[1] * k.head, m[2] * k.head] : [m[0] * k.w, m[1] * k.h, m[2] * k.d]; };
  if (type === "R15") for (const p of parts.values()) if (p.name !== "HumanoidRootPart") {
    const f = scale(p.name, p.made ?? "Classic");
    p.stretch = f; p.size = [p.size[0] * f[0], p.size[1] * f[1], p.size[2] * f[2]]; p.fit = mul(scaled(...f), p.fit);
    p.points = new Map([...p.points].map(([n, c]) => [n, [c[0]! * f[0], c[1]! * f[1], c[2]! * f[2], ...c.slice(3)]]));
  }
  const joints: Joint[] = type === "R6" ? JOINTS6.map(([child, up, c0, c1]) => ({ child, up, c0, c1 }))
    : JOINTS15.map(([child, up, name]) => { const n = `${name}RigAttachment`; return { child, up, c0: parts.get(up)!.points.get(n) ?? ID, c1: parts.get(child)!.points.get(n) ?? ID }; });
  for (const j of joints) { const p = parts.get(j.child)!; p.cf = mul(mul(parts.get(j.up)!.cf, j.c0), inv(j.c1)); }
  let low = 0; for (const p of parts.values()) if (/Foot|Leg/.test(p.name)) low = Math.min(low, p.cf[1]! - p.size[1] / 2);
  return { type, parts, joints, hip: -low, scale };
}
