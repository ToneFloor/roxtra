// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js (ranges ~34505-34560, model ~34230-34325, read ~34036-34077, write ~32527-32600).
// Camera and pose of the profile picture. Roblox keeps one setting for the headshot and one for the full body: an emote it takes the pose
// from (0 = its default) and a camera. "Not customised" is emote 0 with distance -1. The full body has no distance: always 1.
import type { PreviewCam } from "../viewer/types";
import type { Step } from "./steps";
import { isObj, posInt } from "./types";

export type ThumbKind = "headshot" | "fullBody";
export const THUMB_KINDS: readonly ThumbKind[] = ["fullBody", "headshot"];
export const THUMB_TYPE: Record<ThumbKind, 1 | 2> = { headshot: 1, fullBody: 2 };
export const THUMB_LABEL: Record<ThumbKind, string> = { fullBody: "Full body", headshot: "Headshot" };
export type Range = { min: number; max: number; step: number; default: number };
export const CAM_RANGE: { fieldOfView: Range; yaw: Range; distanceScale: Range } = {
  fieldOfView: { min: 15, max: 45, step: 0.5, default: 30 }, yaw: { min: -60, max: 60, step: 1, default: 0 }, distanceScale: { min: 0.5, max: 4, step: 0.05, default: 1 },
};
export const OFF_DISTANCE = -1, BODY_DISTANCE = 1;
export type ThumbCam = { custom: boolean; poseAssetId: number | null; fieldOfView: number; yaw: number; distanceScale: number };
export type ThumbModel = { thumbnailType: number; emoteAssetId: number; camera: { fieldOfViewDeg: number; yRotDeg: number; distanceScale: number } };
export type ThumbState = Record<ThumbKind, ThumbCam>;

/** Into the range and onto its steps; not a number: the default. */
export function clampCam(v: unknown, r: Range): number {
  const n = typeof v === "string" && v.trim() ? Number(v.replace(",", ".")) : v;
  if (typeof n !== "number" || !Number.isFinite(n)) return r.default;
  return +Math.max(r.min, Math.min(r.max, Math.round((n - r.min) / r.step) * r.step + r.min)).toFixed(4);
}
export const normalizeCam = (p: Partial<ThumbCam> | null | undefined): ThumbCam => ({
  custom: p?.custom === true, poseAssetId: posInt(p?.poseAssetId),
  fieldOfView: clampCam(p?.fieldOfView, CAM_RANGE.fieldOfView), yaw: clampCam(p?.yaw, CAM_RANGE.yaw), distanceScale: clampCam(p?.distanceScale, CAM_RANGE.distanceScale),
});
export const defaultCam = (): ThumbCam => normalizeCam(null);
export const defaultState = (): ThumbState => ({ fullBody: defaultCam(), headshot: defaultCam() });

export const defaultModel = (kind: ThumbKind): ThumbModel => ({ thumbnailType: THUMB_TYPE[kind], emoteAssetId: 0, camera: { fieldOfViewDeg: CAM_RANGE.fieldOfView.default, yRotDeg: CAM_RANGE.yaw.default, distanceScale: OFF_DISTANCE } });
export function camToModel(kind: ThumbKind, cam: ThumbCam): ThumbModel {
  const c = normalizeCam(cam);
  return !c.custom ? defaultModel(kind) : { thumbnailType: THUMB_TYPE[kind], emoteAssetId: c.poseAssetId ?? 0, camera: { fieldOfViewDeg: c.fieldOfView, yRotDeg: c.yaw, distanceScale: kind === "headshot" ? c.distanceScale : BODY_DISTANCE } };
}
const isOff = (m: ThumbModel) => m.emoteAssetId === 0 && m.camera.distanceScale === OFF_DISTANCE;
/** `prev`: keeps its distance when Roblox has none. */
export const modelToCam = (m: ThumbModel, prev: ThumbCam = defaultCam()): ThumbCam => normalizeCam({
  custom: !isOff(m), poseAssetId: m.emoteAssetId, fieldOfView: m.camera.fieldOfViewDeg, yaw: m.camera.yRotDeg, distanceScale: m.camera.distanceScale === OFF_DISTANCE ? prev.distanceScale : m.camera.distanceScale,
});

// ── read ──
export const THUMB_READ_URL = "https://avatar.roblox.com/v4/avatar?selectionTypes=4";
const isModel = (x: unknown): x is ThumbModel => isObj(x) && typeof x.emoteAssetId === "number" && isObj(x.camera)
  && [x.camera.fieldOfViewDeg, x.camera.yRotDeg, x.camera.distanceScale].every((n) => typeof n === "number");
/** null: unreadable, so nothing can be changed. A picture Roblox does not list is not customised. */
export function parseThumbState(raw: unknown): ThumbState | null {
  if (!isObj(raw)) return null;
  const cfg = raw.avatarConfigurations ?? {}, rows = isObj(cfg) ? cfg.thumbnailCustomizations ?? [] : null;
  if (!Array.isArray(rows)) return null;
  const out = defaultState();
  for (const kind of THUMB_KINDS) {
    const row: unknown = rows.find((r) => isObj(r) && r.thumbnailType === THUMB_TYPE[kind]);
    if (row === undefined) continue;
    if (!isModel(row)) return null;
    out[kind] = modelToCam(row);
  }
  return out;
}

// ── write ──
const labels = (kinds: readonly ThumbKind[]) => kinds.map((k) => THUMB_LABEL[k].toLowerCase()).join(", ");
/** Only the pictures given are sent; the other one stays as it is. */
export function thumbStep(next: Partial<ThumbState>, label?: string): Step {
  const kinds = THUMB_KINDS.filter((k) => next[k]);
  if (!kinds.length) throw new Error("no thumbnail to change");
  const thumbnailCustomizationModels = kinds.map((k) => camToModel(k, next[k] ?? defaultCam()));
  return { label: label ?? `Set thumbnail camera and pose (${labels(kinds)})`, method: "PATCH", url: "https://avatar.roblox.com/v4/avatar", body: { updateTypes: ["UpdateThumbnailCustomizations"], avatarDefinition: { updateAvatarConfig: { thumbnailCustomizationModels } } } };
}
export const resetStep = (kinds: readonly ThumbKind[]): Step => thumbStep(Object.fromEntries(kinds.map((k) => [k, defaultCam()])), `Reset thumbnail to Roblox's default (${labels(kinds)})`);
export const sameOnWire = (kind: ThumbKind, a: ThumbCam, b: ThumbCam): boolean => JSON.stringify(camToModel(kind, a)) === JSON.stringify(camToModel(kind, b));
export const changedKinds = (saved: ThumbState, draft: ThumbState): ThumbKind[] => THUMB_KINDS.filter((k) => !sameOnWire(k, saved[k], draft[k]));
export function describeThumbChange(kind: ThumbKind, from: ThumbCam, to: ThumbCam, poseName: (id: number) => string = (id) => `emote #${id}`): string[] {
  const a = camToModel(kind, from), b = camToModel(kind, to), L = THUMB_LABEL[kind], wasOff = isOff(a), pose = (id: number) => (id ? poseName(id) : "default pose"), out: string[] = [];
  if (sameOnWire(kind, from, to)) return [`${L}: no change`];
  if (!normalizeCam(to).custom) return [`${L}: back to Roblox's default camera and pose`];
  if (wasOff) out.push(`${L}: custom camera instead of Roblox's default`);
  if (a.emoteAssetId !== b.emoteAssetId) out.push(`${L} pose: ${pose(a.emoteAssetId)} to ${pose(b.emoteAssetId)}`);
  if (a.camera.fieldOfViewDeg !== b.camera.fieldOfViewDeg) out.push(`${L} field of view: ${a.camera.fieldOfViewDeg}° to ${b.camera.fieldOfViewDeg}°`);
  if (a.camera.yRotDeg !== b.camera.yRotDeg) out.push(`${L} rotation: ${a.camera.yRotDeg}° to ${b.camera.yRotDeg}°`);
  if (kind === "headshot" && a.camera.distanceScale !== b.camera.distanceScale) out.push(`${L} distance: ${wasOff ? "default" : `${a.camera.distanceScale}x`} to ${b.camera.distanceScale}x`);
  return out;
}
/** Only `success: true` counts. */
export function parseThumbResult(res: unknown): { ok: boolean; errors: string[] } {
  const r = isObj(res) ? res : {}, v = isObj(r.validation) ? r.validation.invalidThumbnailCustomizations : null;
  const errors = (Array.isArray(v) ? v as unknown[] : []).map((x) => {
    if (!isObj(x)) return "refused";
    const type = isObj(x.ThumbnailCustomizationModel) ? x.ThumbnailCustomizationModel.thumbnailType : 0, kind = THUMB_KINDS.find((k) => THUMB_TYPE[k] === type);
    return `${kind ? THUMB_LABEL[kind] : "Thumbnail"}: ${typeof x.Error === "string" && x.Error ? x.Error : "refused"}`;
  });
  return { ok: r.success === true && !errors.length, errors };
}
/** For the 3D view. Close to what Roblox makes, not the same: it frames on its own servers. */
export function previewCamera(kind: ThumbKind, cam: ThumbCam): PreviewCam {
  const c = normalizeCam(cam.custom ? cam : null), head = kind === "headshot";
  return { framing: head ? "headshot" : "body", fov: c.fieldOfView, yaw: c.yaw, pitch: head ? 0 : 10, distanceScale: head ? c.distanceScale : 1 };
}
