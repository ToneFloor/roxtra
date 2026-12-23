// What a 3D view can do. The viewer itself (mount.ts) loads on the first use.
import type { Ctx } from "../../../core";
import type { RenderBody } from "./model.shared";

/** A render body (Roblox builds the model, needs a signed-in viewer) or the address or hash of a ready 3D thumbnail. */
export type ViewerSource = RenderBody | string;
/** `pan`: how far the point it turns around was moved from the middle of the model. */
export type Orbit = { yaw: number; pitch: number; zoom: number; pan: readonly [number, number, number] };
/** Fixed camera of the profile thumbnail tool. */
export type PreviewCam = { framing: "body" | "headshot"; fov: number; yaw: number; pitch: number; distanceScale: number };
export type PartInfo = { name: string; min: [number, number, number]; max: [number, number, number]; center: [number, number, number]; tris: number };
export type ViewerOpts = {
  /** A picture on a card: no buttons, no focus. */
  preview?: boolean;
  /** Turns slowly for 20 s, then stops. Default on; never with reduced motion. */
  autoRotate?: boolean;
  /** Default true: when Roblox says "too many", show a countdown and "Try again" in the box. false: `ready` rejects instead. */
  rateLimitUi?: boolean;
  /** Replaces the free view until setCamera(null). */
  camera?: PreviewCam | null;
  /** Keep the model's groups apart: parts(), setPartMatrix(), setHighlight(). */
  parts?: boolean;
  /** No buttons under the model: you draw your own. */
  bare?: boolean;
  /** Start here, so a model built again keeps the user's angle. */
  orbit?: Orbit | null;
};
export type ViewerHandle = {
  /** The first picture is drawn. Rejects with Avatar3dError. */
  readonly ready: Promise<void>;
  /** Empty until ready, and without `opts.parts`. */
  parts(): PartInfo[];
  /** 4x4, column by column, applied when that group is drawn. null: as Roblox built it. */
  setPartMatrix(name: string, m: ArrayLike<number> | null): void;
  setHighlight(name: string | null): void;
  /** A point in the model's world as [x, y, depth] in CSS px of the canvas. null behind the camera or before the first picture. */
  project(x: number, y: number, z: number): [number, number, number] | null;
  /** Where Roblox's thumbnail camera stood (the avatar faces it), if known. */
  cameraPos(): [number, number, number] | null;
  orbit(): Orbit;
  /** After every drawn picture. */
  onDraw: (() => void) | null;
  /** A press that did not turn the model, in CSS px of the canvas. */
  onTap: ((x: number, y: number) => void) | null;
  resetView(): void;
  setCamera(cam: PreviewCam | null): void;
  destroy(): void;
};
export type ViewerApi = {
  /** Draws in `box` (give it a size). Ends with `ctx`, on destroy(), or when `box` leaves the page. */
  mountViewer(ctx: Pick<Ctx, "signal">, box: HTMLElement, source: ViewerSource, opts?: ViewerOpts): ViewerHandle;
};
