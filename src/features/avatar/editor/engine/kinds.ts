// What the worker hands to the page: a finished figure as plain data. Three.js is on the page's side only.
import type { Look } from "../../look/types";
import type { Ref } from "./body";
import type { V3 } from "./math";
import type { Clip } from "./clip";
import type { Moves } from "./moves";
import type { CF } from "./rbxm";

/** A joint: its place under its parent is c0 · movement · c1⁻¹. The first bone is the root, parents come before children. */
export type Bone = { name: string; up: number; c0: CF; c1: CF; /** in the figure at rest */ at: CF };
/** Points and triangles. The page keeps them by key. `area`: which of the six body colours a point has. */
export type Geo = { key: string; pos: Float32Array; nor: Float32Array; uv: Float32Array; idx: Uint32Array; tan?: Float32Array; col?: Uint8Array; area?: Uint8Array; joint?: Uint16Array; weight?: Uint8Array };
/** A picture: from a file, or painted by us. Colours are multiplied by alpha, unless the key ends with "raw". */
export type Img = { key: string; bitmap?: ImageBitmap; w: number; h: number; data?: Uint8Array };
/** What a see-through dot of the picture means: the part's colour, a hole, nothing, or "take the part's colour here". */
export type Mode = "over" | "holes" | "opaque" | "tint";
export type Glow = { mask: string | null; tint: V3; power: number };
export type Surface = { map: string | null; mode: Mode; /** sRGB, or the six colours of the body */ tone: V3 | "body"; /** multiplies the picture */ by: V3; normal: string | null; rough: string | null; metal: string | null; glow: Glow | null; alpha: number; shine: number; neon: boolean; double: boolean };
/** One thing to draw: bent by the bones (`bone` -1), or hanging stiff on one. */
export type Piece = { id: number; geo: string; bone: number; place: CF; skin: Surface; /** part of the headshot's frame */ onHead?: boolean };
/** Where a worn item hangs: the body's point on a bone, and the item's mean size. */
export type Hang = { bone: number; at: CF; long: number };
export type Box = { lo: V3; hi: V3 };
/** What a face control does: moves (x y z) and turns (degrees) of the face bones, 6 numbers for each. `of`: the controls whose strengths are multiplied. */
export type Face = { bones: number[]; controls: string[]; poses: { of: number[]; by: Float32Array }[] };
export type Figure = {
  type: "R6" | "R15"; bones: Bone[]; geos: Geo[]; images: Img[]; pieces: Piece[]; hangs: [number, Hang][]; /** sRGB, six of them */ tones: V3[]; hip: number; moves: Moves; face: Face | null; /** the face keeps its mood and doesn't move */ calm: boolean; /** holds something in the right hand */ armed: boolean;
  /** around everything at rest, floor at 0, and around the head with what is on it */ box: Box; head: Box; /** items that could not be shown, in the order they are worn */ lost: number[];
};

export type ToWorker = { do: "make"; seq: number; /** a small picture: another figure doesn't end it */ aside: boolean; look: Look; exact: boolean; have: string[] } | { do: "clip"; n: number; ref: number } | { do: "file"; n: number; bytes: ArrayBuffer | null; gone: boolean };
export type FromWorker = { is: "need"; n: number; ref: Ref; format: string } | { is: "figure"; seq: number; figure: Figure } | { is: "clip"; n: number; clip: Clip | null; keyframe?: number; seconds?: number } | { is: "failed"; seq: number; why: "body" | "item" };
