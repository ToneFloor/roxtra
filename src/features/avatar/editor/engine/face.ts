// Bones that are not body parts (face, fingers, spine), and what the 50 face controls do to them. Runs in the worker.
import { sane } from "./caps";
import type { Bone, Face } from "./kinds";
import { ID, inv, mul, point } from "./math";
import type { Mesh } from "./mesh";
import type { Part } from "./body";
import type { CF } from "./rbxm";

/** The short names in mesh files and the names in animations ("Roblox FileMesh format", devforum.roblox.com/t/326114). */
const MIDDLE = "COR:Corrugator CR:ChinRaiser CRUL:ChinRaiserUpperLip ELD:EyesLookDown ELL:EyesLookLeft ELR:EyesLookRight ELU:EyesLookUp FN:Funneler FP:FlatPucker JD:JawDrop JL:JawLeft JR:JawRight LLS:LowerLipSuck LP:LipPresser LPT:LipsTogether ML:MouthLeft MR:MouthRight PK:Pucker TD:TongueDown TO:TongueOut TU:TongueUp ULS:UpperLipSuck";
const SIDES = "BL:BrowLowerer CHP:CheekPuff CHR:CheekRaiser DM:Dimpler EC:EyeClosed EULR:EyeUpperLidRaiser IBR:InnerBrowRaiser LCD:LipCornerDown LCP:LipCornerPuller LLD:LowerLipDepressor LS:LipStretcher NW:NoseWrinkler OBR:OuterBrowRaiser ULR:UpperLipRaiser";
const NAMES = new Map<string, string>([...MIDDLE.split(" ").map((p) => { const [a, b] = p.split(":") as [string, string]; return [`c_${a}`, b] as const; }), ...SIDES.split(" ").flatMap((p) => { const [a, b] = p.split(":") as [string, string]; return [[`l_${a}`, `Left${b}`] as const, [`r_${a}`, `Right${b}`] as const]; })]);

/** What an animation calls a control of a mesh. */
export const control = (c: string): string => NAMES.get(c) ?? c;

/** Where a point of the mesh that is no real point but a joint stands in the figure: moved with the stretch, turned as it was. */
const joint = (p: Part, at: CF): CF => mul(p.cf, [...point(p.fit, at[0]!, at[1]!, at[2]!), ...at.slice(3)]);
/** Adds the bones of a part's mesh that hang on a known one. */
export function extraBones(p: Part, m: Mesh, names: Map<string, number>, bones: Bone[]): void {
  for (const b of m.bones) {
    if (names.has(b.name)) continue; const up = m.bones[b.up] ? names.get(m.bones[b.up]!.name) : undefined; if (up === undefined) continue;
    const at = joint(p, b.at); if (!sane(...at)) continue; names.set(b.name, bones.length); bones.push({ name: b.name, up, c0: mul(inv(bones[up]!.at), at), c1: ID, at });
  }
}
export function faceOf(p: Part, m: Mesh, names: Map<string, number>): Face | null {
  const f = m.facs; if (!f) return null; const k = Math.cbrt(Math.abs(p.fit[3]! * p.fit[7]! * p.fit[11]!));
  return { bones: f.bones.map((b) => names.get(b) ?? -1), controls: f.controls.map(control), poses: f.poses.map((x) => ({ of: x.of, by: k === 1 ? x.by : x.by.map((v, i) => i % 6 < 3 ? v * k : v) })) };
}
