// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js (thumbnail customization: ranges and clamp `ht`/`an` ~34505-34560, enable/disable model `Gg`/`Ij`/`TW`/`Ofe` ~34230-34325, read `kj` GET /v4/avatar?selectionTypes=4 ~34036-34077, write `Zge`/`pb` PATCH /v4/avatar "UpdateThumbnailCustomizations" ~32527-32600, response schema ~31510-31605).
// Profile thumbnail camera and pose ("camera creator"): pure logic, no DOM, no network. Unit tested in test/unit/thumbcam.test.mjs.
// Roblox keeps one customization per thumbnail type (1 = headshot, 2 = full body): an emote whose pose the thumbnail uses
// (0 = Roblox's default pose) and a camera (field of view, horizontal rotation, distance). "Not customised" is emote 0 with
// distanceScale -1. Full body ignores distance: RoGold always sends 1 there, and so does this file.
// The only write is a PATCH /v4/avatar with updateTypes ["UpdateThumbnailCustomizations"] (assertAllowedStep in avatareditor.ts
// lets that PATCH through only with emote or thumbnail update types).
import type { Step } from "./avatareditor";

export type ThumbKind = "headshot" | "fullBody";
export const THUMB_KINDS: ThumbKind[] = ["fullBody", "headshot"];
export const THUMB_TYPE: Record<ThumbKind, 1 | 2> = { headshot: 1, fullBody: 2 };
export const THUMB_LABEL: Record<ThumbKind, string> = { fullBody: "Full body", headshot: "Headshot" };

export type Range = { min: number; max: number; step: number; default: number };
export const CAM_RANGE: { fieldOfView: Range; yaw: Range; distanceScale: Range } = {
  fieldOfView: { min: 15, max: 45, step: 0.5, default: 30 },
  yaw: { min: -60, max: 60, step: 1, default: 0 },
  distanceScale: { min: 0.5, max: 4, step: 0.05, default: 1 },
};
/** distanceScale that marks "no customization" (RoGold `Bg`). */
export const OFF_DISTANCE = -1;
/** distanceScale sent for full body (RoGold `Tj`): only the headshot has a distance. */
export const BODY_DISTANCE = 1;

/** One thumbnail's settings as the panel edits them. */
export type ThumbCam = { custom: boolean; poseAssetId: number | null; fieldOfView: number; yaw: number; distanceScale: number };
/** The wire shape Roblox reads and writes. */
export type ThumbModel = { thumbnailType: number; emoteAssetId: number; camera: { fieldOfViewDeg: number; yRotDeg: number; distanceScale: number } };
export type ThumbState = Record<ThumbKind, ThumbCam>;

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const snap = (v: number, r: Range) => Math.round((v - r.min) / r.step) * r.step + r.min;
/** Clamp to the range and snap to its step; anything that is not a finite number becomes the default (RoGold `an`, plus the step snap). */
export function clampCam(v: unknown, r: Range): number {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v.replace(",", ".")) : v;
  if (typeof n !== "number" || !Number.isFinite(n)) return r.default;
  return +Math.max(r.min, Math.min(r.max, snap(n, r))).toFixed(4);
}
const poseId = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null);

export const defaultCam = (): ThumbCam => ({ custom: false, poseAssetId: null, fieldOfView: CAM_RANGE.fieldOfView.default, yaw: CAM_RANGE.yaw.default, distanceScale: CAM_RANGE.distanceScale.default });
export const defaultState = (): ThumbState => ({ fullBody: defaultCam(), headshot: defaultCam() });

/** Clean any partial input into a valid ThumbCam. */
export function normalizeCam(p: Partial<ThumbCam> | null | undefined): ThumbCam {
  const x = p ?? {};
  return {
    custom: x.custom === true,
    poseAssetId: poseId(x.poseAssetId),
    fieldOfView: clampCam(x.fieldOfView, CAM_RANGE.fieldOfView),
    yaw: clampCam(x.yaw, CAM_RANGE.yaw),
    distanceScale: clampCam(x.distanceScale, CAM_RANGE.distanceScale),
  };
}

/** Roblox's default for a thumbnail type (what "Reset to default" sends; RoGold `Ij`). */
export function defaultModel(kind: ThumbKind): ThumbModel {
  return { thumbnailType: THUMB_TYPE[kind], emoteAssetId: 0, camera: { fieldOfViewDeg: CAM_RANGE.fieldOfView.default, yRotDeg: CAM_RANGE.yaw.default, distanceScale: OFF_DISTANCE } };
}
/** Panel settings -> wire model (RoGold `Gg`). Not custom = Roblox's default. */
export function camToModel(kind: ThumbKind, cam: ThumbCam): ThumbModel {
  const c = normalizeCam(cam);
  if (!c.custom) return defaultModel(kind);
  return {
    thumbnailType: THUMB_TYPE[kind],
    emoteAssetId: c.poseAssetId ?? 0,
    camera: { fieldOfViewDeg: c.fieldOfView, yRotDeg: c.yaw, distanceScale: kind === "headshot" ? c.distanceScale : BODY_DISTANCE },
  };
}
/** Wire model -> panel settings (RoGold `TW`). `prev` keeps the distance slider when Roblox says "not set". */
export function modelToCam(m: ThumbModel, prev: ThumbCam = defaultCam()): ThumbCam {
  const off = m.emoteAssetId === 0 && m.camera.distanceScale === OFF_DISTANCE;
  return {
    custom: !off,
    poseAssetId: poseId(m.emoteAssetId),
    fieldOfView: clampCam(m.camera.fieldOfViewDeg, CAM_RANGE.fieldOfView),
    yaw: clampCam(m.camera.yRotDeg, CAM_RANGE.yaw),
    distanceScale: m.camera.distanceScale === OFF_DISTANCE ? prev.distanceScale : clampCam(m.camera.distanceScale, CAM_RANGE.distanceScale),
  };
}

// ── read ─────────────────────────────────────────────────────────────────────
/** GET (read only). selectionTypes 4 = ThumbnailCustomizations (RoGold `va`). */
export const THUMB_READ_URL = "https://avatar.roblox.com/v4/avatar?selectionTypes=4";
const isModel = (x: unknown): x is ThumbModel =>
  isObj(x) && typeof x.emoteAssetId === "number" && isObj(x.camera)
  && typeof x.camera.fieldOfViewDeg === "number" && typeof x.camera.yRotDeg === "number" && typeof x.camera.distanceScale === "number";
/**
 * `{avatarConfigurations:{thumbnailCustomizations:[{thumbnailType, emoteAssetId, camera}]}}` -> both thumbnails' settings.
 * A type Roblox does not list is not customised. Null when the answer is not that shape (RoGold `Ofe` refuses it too).
 */
export function parseThumbState(raw: unknown): ThumbState | null {
  if (!isObj(raw)) return null;
  const cfg = raw.avatarConfigurations;
  if (cfg !== undefined && cfg !== null && !isObj(cfg)) return null;
  const rows = isObj(cfg) ? cfg.thumbnailCustomizations ?? [] : [];
  if (!Array.isArray(rows)) return null;
  const out = defaultState();
  for (const kind of THUMB_KINDS) {
    const row = rows.find((r) => isObj(r) && r.thumbnailType === THUMB_TYPE[kind]);
    if (row === undefined) continue;
    if (!isModel(row)) return null;
    out[kind] = modelToCam(row);
  }
  return out;
}

// ── write ────────────────────────────────────────────────────────────────────
export const THUMB_WRITE_URL = "https://avatar.roblox.com/v4/avatar";
/** The one request that changes the thumbnails: only the kinds given are sent, so the other thumbnail stays as it is. */
export function thumbStep(next: Partial<ThumbState>, label?: string): Step {
  const kinds = THUMB_KINDS.filter((k) => next[k]);
  if (!kinds.length) throw new Error("no thumbnail to change");
  const thumbnailCustomizationModels = kinds.map((k) => camToModel(k, next[k]!));
  return {
    label: label ?? `Set thumbnail camera and pose (${kinds.map((k) => THUMB_LABEL[k].toLowerCase()).join(", ")})`,
    method: "PATCH", url: THUMB_WRITE_URL,
    body: { updateTypes: ["UpdateThumbnailCustomizations"], avatarDefinition: { updateAvatarConfig: { thumbnailCustomizationModels } } },
  };
}
/** "Reset to default" for the given kinds. */
export function resetStep(kinds: ThumbKind[]): Step {
  const next: Partial<ThumbState> = {};
  for (const k of kinds) next[k] = defaultCam();
  return thumbStep(next, `Reset thumbnail to Roblox's default (${kinds.map((k) => THUMB_LABEL[k].toLowerCase()).join(", ")})`);
}
/** Two settings are the same on the wire (what Roblox would store). */
export const sameOnWire = (kind: ThumbKind, a: ThumbCam, b: ThumbCam): boolean => JSON.stringify(camToModel(kind, a)) === JSON.stringify(camToModel(kind, b));
/** The kinds whose draft differs from what Roblox has. */
export const changedKinds = (saved: ThumbState, draft: ThumbState): ThumbKind[] => THUMB_KINDS.filter((k) => !sameOnWire(k, saved[k], draft[k]));

/** Plain lines for the confirm dialog: what changes on one thumbnail. */
export function describeThumbChange(kind: ThumbKind, from: ThumbCam, to: ThumbCam, poseName: (id: number) => string = (id) => `emote #${id}`): string[] {
  const a = camToModel(kind, from), b = camToModel(kind, to), L = THUMB_LABEL[kind];
  if (JSON.stringify(a) === JSON.stringify(b)) return [`${L}: no change`];
  if (!normalizeCam(to).custom) return [`${L}: back to Roblox's default camera and pose`];
  const out: string[] = [];
  const pose = (id: number) => (id ? poseName(id) : "default pose");
  const wasOff = a.camera.distanceScale === OFF_DISTANCE && a.emoteAssetId === 0;
  if (wasOff) out.push(`${L}: custom camera instead of Roblox's default`);
  if (a.emoteAssetId !== b.emoteAssetId) out.push(`${L} pose: ${pose(a.emoteAssetId)} to ${pose(b.emoteAssetId)}`);
  if (a.camera.fieldOfViewDeg !== b.camera.fieldOfViewDeg) out.push(`${L} field of view: ${a.camera.fieldOfViewDeg}° to ${b.camera.fieldOfViewDeg}°`);
  if (a.camera.yRotDeg !== b.camera.yRotDeg) out.push(`${L} rotation: ${a.camera.yRotDeg}° to ${b.camera.yRotDeg}°`);
  if (kind === "headshot" && a.camera.distanceScale !== b.camera.distanceScale) out.push(`${L} distance: ${wasOff ? "default" : `${a.camera.distanceScale}x`} to ${b.camera.distanceScale}x`);
  return out;
}

/** v4 PATCH answer: `{success, validation:{invalidThumbnailCustomizations:[{ThumbnailCustomizationModel, Error}]}}`; only success === true counts. */
export function parseThumbResult(res: unknown): { ok: boolean; errors: string[] } {
  const r = isObj(res) ? res : {};
  const v = isObj(r.validation) ? r.validation : {};
  const bad = Array.isArray(v.invalidThumbnailCustomizations) ? v.invalidThumbnailCustomizations : [];
  const errors = bad.map((x) => {
    if (!isObj(x)) return "refused";
    const m = isObj(x.ThumbnailCustomizationModel) ? x.ThumbnailCustomizationModel : {};
    const kind = THUMB_KINDS.find((k) => THUMB_TYPE[k] === m.thumbnailType);
    return `${kind ? THUMB_LABEL[kind] : "Thumbnail"}: ${typeof x.Error === "string" && x.Error ? x.Error : "refused"}`;
  });
  return { ok: r.success === true && errors.length === 0, errors };
}

// ── live preview camera (ROXTRA's own 3D viewer; RoGold `og` framing: bounding sphere / sin(fov/2) x distance) ──
export type PreviewCam = { framing: "body" | "headshot"; fov: number; yaw: number; pitch: number; distanceScale: number };
/** Camera for the 3D preview of one thumbnail. Not custom = Roblox's default framing (fov 30, rotation 0). Approximate: Roblox frames on its own server. */
export function previewCamera(kind: ThumbKind, cam: ThumbCam): PreviewCam {
  const c = normalizeCam(cam);
  const custom = c.custom;
  return {
    framing: kind === "headshot" ? "headshot" : "body",
    fov: custom ? c.fieldOfView : CAM_RANGE.fieldOfView.default,
    yaw: custom ? c.yaw : CAM_RANGE.yaw.default,
    pitch: kind === "headshot" ? 0 : 10,
    distanceScale: kind === "headshot" && custom ? c.distanceScale : 1,
  };
}
