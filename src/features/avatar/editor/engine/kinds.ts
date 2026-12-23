// What the worker hands to the page: a finished figure as plain data. Three.js is on the page's side only.
import type { Look } from "../../look/types";
import type { Ref } from "./body";
import type { V3 } from "./math";
import type { Clip } from "./clip";
import type { Moves } from "./moves";
import type { CF } from "./rbxm";
import type { Spark } from "./sparks";

/** A joint: its place under its parent is c0 · movement · c1⁻¹. The first bone is the root, parents come before children. */
export type Bone = { name: string; up: number; c0: CF; c1: CF; /** in the figure at rest */ at: CF };
/** Points and triangles. The page keeps them by key. `area`: which of the six body colours a point has. */
export type Geo = { key: string; pos: Float32Array; nor: Float32Array; uv: Float32Array; idx: Uint32Array; tan?: Float32Array; col?: Uint8Array; area?: Uint8Array; joint?: Uint16Array; weight?: Uint8Array };
/** A picture: from a file, or painted by us. Colours are multiplied by alpha, unless the key says "raw". One that says "tiled" goes on past its edge. */
export type Img = { key: string; bitmap?: ImageBitmap; w: number; h: number; data?: Uint8Array; /** the background's mean colour */ mean?: V3 };
/** What a see-through dot of the picture means: the part's colour, a hole, nothing, or "take the part's colour here". */
export type Mode = "over" | "holes" | "opaque" | "tint";
export type Glow = { mask: string | null; tint: V3; power: number };
export type Surface = { map: string | null; mode: Mode; /** sRGB, or the six colours of the body */ tone: V3 | "body"; /** multiplies the picture */ by: V3; normal: string | null; rough: string | null; metal: string | null; glow: Glow | null; alpha: number; shine: number; neon: boolean; double: boolean };
/** One thing to draw: bent by the bones (`bone` -1), or hanging stiff on one. */
export type Piece = { id: number; geo: string; bone: number; place: CF; skin: Surface; /** part of the headshot's frame */ onHead?: boolean; /** a picture lying on another piece: drawn right after what is solid */ onSkin?: boolean };
/** Where a worn item hangs: the body's point on a bone, and the item's mean size. */
export type Hang = { bone: number; at: CF; long: number };
export type Box = { lo: V3; hi: V3 };
/** One of Roblox's parts, with the size it has there: its camera looks at the box around all of them, not at what is drawn. */
export type Frame = { bone: number; at: CF; size: V3 };
/** What a face control does: moves (x y z) and turns (degrees) of the face bones, 6 numbers for each. `of`: the controls whose strengths are multiplied. */
export type Face = { bones: number[]; controls: string[]; poses: { of: number[]; by: Float32Array }[] };
export type Figure = {
  type: "R6" | "R15"; bones: Bone[]; geos: Geo[]; images: Img[]; pieces: Piece[]; hangs: [number, Hang][]; /** sRGB, six of them */ tones: V3[]; hip: number; moves: Moves; face: Face | null; /** the face keeps its mood and doesn't move */ calm: boolean; /** holds something in the right hand */ armed: boolean;
  frames: Frame[]; /** items that could not be shown, in the order they are worn */ lost: number[]; /** some of its files got no answer, so more of it can still come */ short: boolean;
  /** the movements it starts with, unless the page has them */ clips: Clip[]; /** what the items give off */ sparks: Spark[]; /** the background item: its picture, and the colour around it unless that is the picture's own */ back: { image: string; tint: V3 | null } | null;
};

export type ToWorker = { do: "make"; seq: number; /** a small picture: other looks don't end it */ aside: boolean; look: Look; bg: number | null; exact: boolean; have: string[]; /** whose avatar it is, 0: nobody's */ who: number; /** the movement it will start with */ move: string | null } | { do: "ping" } | { /** lost files are asked for again at once */ do: "retry" } | { do: "clip"; n: number; ref: number } | { do: "file"; n: number; bytes: ArrayBuffer | null; gone: boolean };
export type FromWorker = { /** the answer to "ping" */ is: "here" } | { /** the item it works on from now on, 0: none */ is: "at"; id: number } | { is: "need"; n: number; ref: Ref; format: string } | { is: "figure"; seq: number; figure: Figure } | { /** a newer look was quicker */ is: "dropped"; seq: number } | { is: "clip"; n: number; clip: Clip | null; keyframe?: number; seconds?: number } | { is: "failed"; seq: number };
