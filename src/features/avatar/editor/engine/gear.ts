// Hard things a figure wears or holds: which solid parts an item has, what they are made of, and where they go.
import type { WAsset } from "../../look/types";
import { text, near, type Body, type Ref } from "./body";
import { CAP } from "./caps";
import type { Mode } from "./kinds";
import { at, ID, inv, mul, orient, scaled, type V3 } from "./math";
import { vec } from "./pack";
import { standard } from "./rig";
import { fileOf, kidOf, list, num, str, within, yes, type CF, type Inst } from "./rbxm";
import type { Shape } from "./shape";

/** A surface with the files it needs, before the page's names for them are known. */
export type Stuff = { map: Ref | null; mode: Mode; tone: V3; by: V3; normal: Ref | null; rough: Ref | null; metal: Ref | null; glow: { mask: Ref | null; tint: V3; power: number } | null; alpha: number; shine: number; neon: boolean; double: boolean };
export type Solid = { part: Inst; mesh: Ref | { shape: Shape }; /** mesh -> part */ fit: CF; stuff: Stuff };
/** One item in place. `bone` names a body part; `at` is the point it hangs on, on that part; `place` the part it is held by, on the same part. */
export type Worn = { id: number; bone: string; at: CF; place: CF; solids: Solid[]; /** all its parts, also those nobody sees */ all: Inst[]; root: Inst; item: Inst; /** no point of the body fits it: only its place on the head is known */ loose: boolean };

const NEON = 288, GLASS = 1568, MODES: Mode[] = ["over", "holes", "tint", "opaque"];
/** The old numbered colours that old gear uses. */
const BRICKS: Record<number, string> = { 1: "F2F3F3", 5: "D7C59A", 18: "CC8E69", 21: "C4281C", 23: "0D69AC", 24: "F5CD30", 26: "1B2A35", 28: "287F47", 37: "4B974B", 38: "A05F35", 45: "B4D2E4", 101: "DA867A", 102: "6E99CA", 104: "6B327C", 105: "E29B40", 106: "DA8541", 107: "008F9C", 119: "A4BD47", 125: "EAB892", 135: "74869D", 141: "27462D",
  151: "789082", 153: "957977", 192: "694028", 194: "A3A2A5", 199: "635F62", 208: "E5E4DF", 217: "7C5C46", 226: "FDEA8D", 1001: "F8F8F8", 1002: "CDCDCD", 1003: "111111", 1004: "FF0000", 1005: "FFAF00", 1006: "B480FF", 1007: "A34B4B", 1008: "C1BE42", 1009: "FFFF00", 1010: "0000FF", 1011: "002060", 1012: "2154B9", 1013: "04AFEC", 1014: "AA5500",
  1015: "AA00AA", 1016: "FF66CC", 1017: "FFAF00", 1018: "12EED4", 1019: "00FFFF", 1020: "00FF00", 1021: "3A7D15", 1022: "7F8E64", 1023: "8C5B9F", 1024: "AFDDFF", 1025: "FFC9C9", 1026: "B1A7FF", 1027: "9FF3E9", 1028: "CCFFCC", 1029: "FFFFCC", 1030: "FFCC99", 1031: "6225D1", 1032: "FF00BF" };
export const rgb = (hex: string): V3 => [0, 2, 4].map((i) => parseInt(hex.replace("#", "").slice(i, i + 2), 16) / 255 || 0) as V3;
const toneOf = (p: Inst): V3 => { const c = p.props.get("Color"); return Array.isArray(c) ? c.slice(0, 3) as V3 : rgb(BRICKS[num(p, "BrickColor", 194)] ?? "A3A2A5"); };
const three = (i: Inst, k: string): V3 => list(i, k, [1, 1, 1]).slice(0, 3) as V3, file = (i: Inst, k: string) => fileOf(str(i, k));

export function stuff(p: Inst, mesh?: Inst): Stuff {
  const s = kidOf(p, "SurfaceAppearance"), kind = num(p, "Material", 256), double = yes(p, "DoubleSided"), alpha = 1 - num(p, "Transparency"), base = { tone: toneOf(p), alpha, shine: num(p, "Reflectance") + (kind === GLASS ? 0.2 : 0), neon: kind === NEON, double };
  // the picture of a SpecialMesh covers all of it: Roblox doesn't let the part's colour through (seen at the edges of the Black Iron Crown)
  if (!s) return { ...base, map: mesh ? file(mesh, "TextureId") : file(p, "TextureId"), mode: mesh ? "opaque" : "over", by: mesh ? three(mesh, "VertexColor") : [1, 1, 1], normal: null, rough: null, metal: null, glow: null };
  const power = num(s, "EmissiveStrength", 1), mask = file(s, "EmissiveMask");
  return { ...base, map: file(s, "ColorMap"), mode: MODES[num(s, "AlphaMode")] ?? "over", by: three(s, "Color"), normal: file(s, "NormalMap"), rough: file(s, "RoughnessMap"), metal: file(s, "MetalnessMap"), glow: mask && power > 0 ? { mask, tint: three(s, "EmissiveTint"), power } : null };
}
/** What a part looks like, or null when there is nothing to see. */
export function solid(p: Inst): Solid | null {
  if (num(p, "Transparency") >= 1) return null;
  const size = list(p, "Size", [1, 1, 1]);
  if (p.cls === "MeshPart") { const mesh = file(p, "MeshId"), init = list(p, "InitialSize", size); return mesh === null ? null : { part: p, mesh, fit: scaled(size[0]! / near(init[0]!), size[1]! / near(init[1]!), size[2]! / near(init[2]!)), stuff: stuff(p) }; }
  const m = kidOf(p, "SpecialMesh", "BlockMesh", "CylinderMesh", "FileMesh"), by = m ? list(m, "Scale", [1, 1, 1]) : [1, 1, 1], off = m ? list(m, "Offset", [0, 0, 0]) : [0, 0, 0], kind = m?.cls === "SpecialMesh" ? num(m, "MeshType", 5) : m?.cls === "BlockMesh" ? 6 : m?.cls === "CylinderMesh" ? 14 : m ? 5 : -1;
  if (kind === 5) { const mesh = file(m!, "MeshId"); return mesh === null ? null : { part: p, mesh, fit: [...off, by[0]!, 0, 0, 0, by[1]!, 0, 0, 0, by[2]!], stuff: stuff(p, m) }; }
  if (!/^(?:Part|WedgePart|Seat|SpawnLocation|TrussPart)$/.test(p.cls)) return null; // a union's shape is Roblox's secret
  const s = size.map((v, i) => v * by[i]!), own = num(p, "Shape", 1), least = Math.min(...size), body: CF = [...off, s[0]!, 0, 0, 0, s[1]!, 0, 0, 0, s[2]!], up: CF = [...off, 0, -s[0]!, 0, s[1]!, 0, 0, 0, 0, s[2]!];
  const as: Shape = p.cls === "WedgePart" || kind === 2 ? "wedge" : kind === 3 || kind < 0 && own === 0 ? "ball" : kind === 4 || kind === 14 || kind < 0 && own === 2 ? "tube" : kind < 0 && own === 3 ? "wedge" : "box";
  return { part: p, mesh: { shape: as }, fit: kind === 14 ? up : as === "ball" && kind < 0 ? scaled(least, least, least) : body, stuff: stuff(p, m) };
}

/** An item on its point, with the user's own step, turn and size. Measured on Roblox's figures: the size counts from the point, the step stretches with
 *  the body, and the turn (Y, then X, then Z) goes around the item's own middle, along the axes of the point. */
function hung(on: CF, a: WAsset, own: CF, f: V3): CF {
  const p = vec(a.meta, "position") ?? [0, 0, 0], r = vec(a.meta, "rotation") ?? [0, 0, 0], s = (vec(a.meta, "scale") ?? [1, 1, 1]).map((v, i) => v * f[i]!) as V3;
  const [x, y, z, ...turn] = inv([own[0]! * s[0], own[1]! * s[1], own[2]! * s[2], ...own.slice(3)]) as [number, number, number, ...number[]];
  return mul(mul(mul(on, at(p[0] * f[0] + x, p[1] * f[1] + y, p[2] * f[2] + z)), orient(...r)), mul([0, 0, 0, ...turn], scaled(...s)));
}
const parts = (roots: Inst[]) => [...within(roots)].filter((i) => /Part$|^Seat$|^SpawnLocation$|Operation$/.test(i.cls));
/** The parts of an item, before anybody wears it. */
export function unpacked(roots: Inst[]): Pick<Worn, "solids" | "all" | "root" | "item"> | null {
  const item = roots.find((r) => /^(?:Accessory|Hat|Tool|HopperBin)$/.test(r.cls)) ?? roots.find((r) => r.kids.length) ?? roots[0]; if (!item) return null;
  const all = parts([item]), root = all.find((p) => p.name === "Handle") ?? all[0]; if (!root || all.length > CAP.parts) return null;
  const solids = all.map(solid).filter((s) => s !== null); return !solids.length && all.some((p) => num(p, "Transparency") < 1) ? null : { solids, all, root, item }; // it should be seen, and nothing of it can be drawn
}
export function wear(a: WAsset, roots: Inst[], body: Body): Worn | null {
  const what = unpacked(roots); if (!what) return null; const { item, root } = what, base = { id: a.id, ...what };
  if (item.cls === "Tool") { const bone = body.type === "R6" ? "Right Arm" : "RightHand", grip = body.parts.get(bone)!.points.get("RightGripAttachment") ?? ID; return { ...base, loose: false, bone, at: grip, place: mul(grip, inv(list(item, "Grip", ID))) }; }
  const own = root.kids.filter((k) => k.cls === "Attachment");
  for (const k of own) for (const p of body.parts.values()) {
    const on = p.points.get(k.name); if (!on || p.name === "HumanoidRootPart") continue;
    return { ...base, loose: false, bone: p.name, at: on, place: hung(on, a, list(k, "CFrame", ID), body.scale(p.name, standard(text(root, "AvatarPartScaleType")))) };
  }
  // hats from before there were points: they sit on top of the head
  const f = body.scale("Head", "Classic"), top = at(0, 0.5 * f[1], 0);
  return { ...base, loose: true, bone: "Head", at: top, place: hung(top, a, list(item, "AttachmentPoint", ID), f) };
}
