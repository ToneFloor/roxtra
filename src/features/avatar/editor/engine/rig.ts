// Roblox's two empty bodies as numbers: sizes, joints and the points things hang on. Read from Roblox's own rigs (content/avatar/characterR15DynamicHeadV2.rbxm and
// character.rbxm); the stretch for body type and proportion was measured on figures Roblox built (C, N and S: made for the Classic, Normal or Slender standard).
import { at, type V3 } from "./math";
import type { CF } from "./rbxm";

/** Size, mesh (0: a file of ours), every point by its name without "Attachment", then the outer cage and where it sits. */
type Row = [number, number, number, number, string, number?, V3?];
/** The smile of Roblox's default head. */
export const SMILE = 111092388570647;
export const R15: Record<string, Row> = {
  "HumanoidRootPart": [2, 2, 1, 0, "RootRig:0,-1,0 Root:0,0,0"],
  "LeftHand": [1, 0.3001, 1, 7430070991, "LeftWristRig:0.0005,0.125,0 LeftGrip:0,-0.15,0", 7430071100, [-0.0042, -0.0137, -0.006]],
  "RightHand": [1, 0.3001, 1, 7430070997, "RightWristRig:0,0.125,0 RightGrip:0,-0.15,0", 7430071147, [0.0042, -0.0137, -0.006]],
  "LeftLowerArm": [1, 1.0519, 1, 7430071005, "LeftElbowRig:0.0005,0.2587,0 LeftWristRig:0.0005,-0.5009,0", 7430071121, [-0.0042, -0.2588, -0.006]],
  "RightLowerArm": [1, 1.0519, 1, 7430071013, "RightElbowRig:0,0.2586,0 RightWristRig:0,-0.5009,0", 7430071157, [0.0042, -0.2588, -0.006]],
  "LeftUpperArm": [1, 1.1687, 1, 7430071044, "LeftShoulderRig:0.5,0.3943,0 LeftElbowRig:0.0005,-0.3341,0 LeftShoulder:0,0.5843,0", 7430071112, [-0.0042, 0.1335, -0.006]],
  "RightUpperArm": [1, 1.1687, 1, 7430071041, "RightShoulderRig:-0.5,0.3943,0 RightElbowRig:0,-0.3342,0 RightShoulder:0,0.5843,0", 7430071148, [0.0042, 0.1335, -0.006]],
  "LeftFoot": [1, 0.3, 1, 7430071039, "LeftAnkleRig:0,0.1019,0 LeftFoot:0.0183,-0.1535,-0.0503", 7430071146, [-0.0013, -0.0307, -0.0065]],
  "LeftLowerLeg": [1, 1.1931, 1, 7430071049, "LeftKneeRig:0,0.379,0 LeftAnkleRig:0,-0.5472,0", 7430071153, [-0.0013, -0.0856, -0.0065]],
  "UpperTorso": [2, 1.6, 1, 7430071038, "WaistRig:0,-0.8,0 NeckRig:0,0.8,0 LeftShoulderRig:-1,0.563,0 RightShoulderRig:1,0.563,0 BodyFront:0,-0.2,-0.5 BodyBack:0,-0.2,0.5 LeftCollar:-1,0.8,0 Neck:0,0.8,0 RightCollar:1,0.8,0", 7430071117, [0, -0.0229, -0.0082]],
  "LeftUpperLeg": [1, 1.2166, 0.9999, 7430071065, "LeftHipRig:0,0.4208,0 LeftKneeRig:0,-0.4011,0", 7430071131, [-0.0006, 0.0473, -0.0065]],
  "RightFoot": [1, 0.3, 1, 7430071082, "RightAnkleRig:0,0.1019,0.0001 RightFoot:-0.0183,-0.1535,-0.0503", 7430071175, [0.0013, -0.0307, -0.0065]],
  "RightLowerLeg": [1, 1.1931, 1, 7430071105, "RightKneeRig:0,0.3792,0 RightAnkleRig:0,-0.5472,0.0001", 7430071172, [0.0013, -0.0856, -0.0065]],
  "LowerTorso": [2, 0.4001, 1, 7430071109, "RootRig:0,-0.2,0 WaistRig:0,0.2,0 LeftHipRig:-0.5,-0.2,0 RightHipRig:0.5,-0.2,0 WaistBack:0,-0.2,0.5 WaistCenter:0,-0.2,0 WaistFront:0,-0.2,-0.5", 7430071134, [0, -0.0172, -0.0065]],
  "RightUpperLeg": [1, 1.2166, 0.9999, 7430071119, "RightHipRig:0,0.4208,-0.0001 RightKneeRig:0,-0.4009,0", 7430071161, [0.0006, 0.0473, -0.0065]],
  "Head": [1.1962, 1.2029, 1.1979, 138332934635504, "FaceCenter:0,-0.094,0 FaceFront:0,0,-0.6 Hair:0,0.6,0 Hat:0,0.6,0 NeckRig:0,-0.586,0", 96429593726589, [0, 0.0353, 0.0122]],
};
export const R6: Record<string, Row> = {
  "Head": [2, 1, 1, 0, "Hair:0,0.6,0 Hat:0,0.6,0 FaceFront:0,0,-0.6 FaceCenter:0,0,0"],
  "Torso": [2, 2, 1, 0, "Neck:0,1,0 BodyFront:0,0,-0.5 BodyBack:0,0,0.5 LeftCollar:-1,1,0 RightCollar:1,1,0 WaistFront:0,-1,-0.5 WaistCenter:0,-1,0 WaistBack:0,-1,0.5"],
  "Left Arm": [1, 2, 1, 0, "LeftShoulder:0,1,0 LeftGrip:0,-1,0"],
  "Right Arm": [1, 2, 1, 0, "RightShoulder:0,1,0 RightGrip:0,-1,0"],
  "Left Leg": [1, 2, 1, 0, "LeftFoot:0,-1,0"],
  "Right Leg": [1, 2, 1, 0, "RightFoot:0,-1,0"],
  "HumanoidRootPart": [2, 2, 1, 0, "Root:0,0,0"],
};
/** Points of a row. The two grips are turned so a tool's handle lies along the hand. */
export function points(row: Row): Map<string, CF> {
  return new Map(row[4].split(" ").filter(Boolean).map((p) => { const [name, xyz] = p.split(":") as [string, string], [x, y, z] = xyz.split(",").map(Number) as V3; return [`${name}Attachment`, name.endsWith("Grip") ? [x, y, z, 1, 0, 0, 0, 0, 1, 0, -1, 0] : at(x, y, z)]; }));
}
/** Child, parent, and the name of the joint: both parts have a point "<joint>RigAttachment". Parents come first. */
export const JOINTS15: [string, string, string][] = [["LowerTorso", "HumanoidRootPart", "Root"], ["UpperTorso", "LowerTorso", "Waist"], ["Head", "UpperTorso", "Neck"],
  ...["Left", "Right"].flatMap((s): [string, string, string][] => [[`${s}UpperArm`, "UpperTorso", `${s}Shoulder`], [`${s}LowerArm`, `${s}UpperArm`, `${s}Elbow`], [`${s}Hand`, `${s}LowerArm`, `${s}Wrist`], [`${s}UpperLeg`, "LowerTorso", `${s}Hip`], [`${s}LowerLeg`, `${s}UpperLeg`, `${s}Knee`], [`${s}Foot`, `${s}LowerLeg`, `${s}Ankle`]])];
/** Child, parent, place on the parent, place on the child: the Motor6D numbers every R6 character has. */
const LIE = [-1, 0, 0, 0, 0, 1, 0, 1, 0], R = [0, 0, 1, 0, 1, 0, -1, 0, 0], L = [0, 0, -1, 0, 1, 0, 1, 0, 0];
export const JOINTS6: [string, string, CF, CF][] = [["Torso", "HumanoidRootPart", [0, 0, 0, ...LIE], [0, 0, 0, ...LIE]], ["Head", "Torso", [0, 1, 0, ...LIE], [0, -0.5, 0, ...LIE]], ["Right Arm", "Torso", [1, 0.5, 0, ...R], [-0.5, 0.5, 0, ...R]], ["Left Arm", "Torso", [-1, 0.5, 0, ...L], [0.5, 0.5, 0, ...L]],
  ["Right Leg", "Torso", [1, -1, 0, ...R], [0.5, 1, 0, ...R]], ["Left Leg", "Torso", [-1, -1, 0, ...L], [-0.5, 1, 0, ...L]]];

export type Standard = "Classic" | "Normal" | "Slender";
export const standard = (v: string): Standard => v === "ProportionsNormal" ? "Normal" : v === "ProportionsSlender" ? "Slender" : "Classic";
const kind = (part: string) => part.replace(/^(?:Left|Right)/, "");
const C_TO_N: Record<string, V3> = { Head: [0.942, 0.942, 0.942], UpperTorso: [1.033, 1.309, 1.14], LowerTorso: [1.033, 1.309, 1.14], UpperArm: [1.129, 1.342, 1.132], LowerArm: [1.129, 1.342, 1.132], Hand: [1.066, 1.174, 1.231], UpperLeg: [1.023, 1.506, 1.023], LowerLeg: [1.023, 1.506, 1.023], Foot: [1.079, 1.267, 1.129] };
const N_TO_C: Record<string, V3> = { Head: [1.6, 1.6, 1.6], UpperTorso: [1.014, 0.814, 0.924], LowerTorso: [1.014, 0.814, 0.924], UpperArm: [1.121, 0.681, 0.968], LowerArm: [1.121, 0.681, 0.968], Hand: [1.39, 0.967, 1.201], UpperLeg: [0.978, 0.814, 1.056], LowerLeg: [0.978, 0.814, 1.056], Foot: [1.404, 0.953, 0.931] };
const S_TO_N: Record<string, V3> = { Head: [1.051, 1, 1.051], UpperTorso: [1.141, 1.087, 1.125], LowerTorso: [1.048, 1.303, 1.125], UpperArm: [1.125, 1.111, 1.125], LowerArm: [1.125, 1.111, 1.125], Hand: [1.125, 1, 1.125], UpperLeg: [1.048, 1.075, 1.125], LowerLeg: [1.048, 1.158, 1.125], Foot: [1.048, 1.119, 1.125] };
/** How much a part made for `made` is stretched at this body type and proportion, before height, width and depth. */
export function stretch(part: string, made: Standard, bodyType: number, proportion: number): V3 {
  const k = kind(part), cn = C_TO_N[k], nc = N_TO_C[k], sn = S_TO_N[k]; if (!cn || !nc || !sn) return [1, 1, 1];
  return [0, 1, 2].map((i) => {
    const toN = made === "Normal" ? 1 : made === "Classic" ? cn[i]! : sn[i]!, toC = made === "Classic" ? 1 : made === "Normal" ? nc[i]! : sn[i]! * nc[i]!, toS = made === "Slender" ? 1 : toN / sn[i]!;
    return (1 - bodyType) * toC + bodyType * ((1 - proportion) * toN + proportion * toS);
  }) as V3;
}
/** Which of the six body colours a part has. */
export const area = (part: string): "head" | "torso" | "leftArm" | "rightArm" | "leftLeg" | "rightLeg" => part === "Head" ? "head" : /Torso/.test(part) ? "torso" : `${part.startsWith("Left") ? "left" : "right"}${/Arm|Hand/.test(part) ? "Arm" : "Leg"}`;
