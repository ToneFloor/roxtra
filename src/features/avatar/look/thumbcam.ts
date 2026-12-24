// Camera and pose of the two pictures Roblox keeps of you: its settings into what the controls show, and back into the request. No network.
import type { PreviewCam } from "../viewer/types";
import type { Step } from "./steps";
import { isObj, posInt } from "./types";

export type ThumbKind = "headshot" | "fullBody";
/** `custom`: your own camera and pose instead of Roblox's. */
export type ThumbCam = { custom: boolean; poseAssetId: number | null; fieldOfView: number; yaw: number; distanceScale: number };
export type ThumbState = Record<ThumbKind, ThumbCam>;
export type ThumbModel = { thumbnailType: number; emoteAssetId: number; camera: { fieldOfViewDeg: number; yRotDeg: number; distanceScale: number } };
/** `usual`: what Roblox takes when nobody chose. `low` to `high`: what it accepts. */
type Range = { usual: number; low: number; high: number; step: number };

export const THUMB_KINDS: readonly ThumbKind[] = ["headshot", "fullBody"];
export const THUMB_LABEL: Record<ThumbKind, string> = { fullBody: "Full body", headshot: "Headshot" };
/** The steps are what saved pictures can hold: a coarser one would alter them on the next save. */
export const CAM_RANGE = {
  fieldOfView: { usual: 30, low: 15, high: 45, step: 0.5 },
  yaw: { usual: 0, low: -60, high: 60, step: 1 },
  distanceScale: { usual: 1, low: 0.5, high: 4, step: 0.01 },
} as const satisfies Record<string, Range>;
/** Distances Roblox knows: below 0 is its own camera, and the full body always has 1. */
export const OFF_DISTANCE = -1, BODY_DISTANCE = 1;
export const THUMB_READ_URL = "https://avatar.roblox.com/v4/avatar?selectionTypes=4";
const TYPE: Record<ThumbKind, number> = { headshot: 1, fullBody: 2 };
const kindOf = (type: unknown) => THUMB_KINDS.find((k) => TYPE[k] === type);

/** A number or a typed text, comma or point. Anything else gives the default. */
export function clampCam(value: unknown, range: Range): number {
  const n = typeof value === "number" ? value : typeof value === "string" && /^\s*[-+]?(\d+[.,]?\d*|[.,]\d+)\s*$/.test(value) ? Number(value.replace(",", ".")) : NaN;
  if (!Number.isFinite(n)) return range.usual;
  const { low, high, step } = range, inside = Math.min(high, Math.max(low, n));
  return Number((low + Math.round((inside - low) / step) * step).toFixed(2));
}
type CamNumber = keyof typeof CAM_RANGE;
/** Whatever a new number in CAM_RANGE is called, it goes through its range here. */
export function normalizeCam(from: Partial<ThumbCam> | null | undefined): ThumbCam {
  const given = from ?? {}, numbers = {} as Record<CamNumber, number>;
  for (const [key, range] of Object.entries(CAM_RANGE) as [CamNumber, Range][]) numbers[key] = clampCam(given[key], range);
  return { ...numbers, poseAssetId: posInt(given.poseAssetId), custom: given.custom === true };
}
export const defaultCam = (): ThumbCam => normalizeCam({});
export const defaultState = () => Object.fromEntries(THUMB_KINDS.map((kind) => [kind, defaultCam()])) as ThumbState;
/** What counts: under a switched-off "own camera" the other values mean nothing. */
const inUse = (c: ThumbCam): ThumbCam => normalizeCam(c.custom === true ? c : null);

/** The one place that writes Roblox's row. */
const row = (kind: ThumbKind, { poseAssetId, fieldOfView, yaw }: ThumbCam, distanceScale: number): ThumbModel =>
  ({ thumbnailType: TYPE[kind], emoteAssetId: poseAssetId ?? 0, camera: { fieldOfViewDeg: fieldOfView, yRotDeg: yaw, distanceScale } });
export const defaultModel = (kind: ThumbKind): ThumbModel => row(kind, defaultCam(), OFF_DISTANCE);
export function camToModel(kind: ThumbKind, cam: ThumbCam): ThumbModel {
  const used = inUse(cam), distance = kind === "headshot" ? used.distanceScale : BODY_DISTANCE;
  return row(kind, used, used.custom ? distance : OFF_DISTANCE);
}
/** A pose with Roblox's own camera has no form of its own here: it shows as custom with the default camera. */
export function modelToCam({ emoteAssetId, camera }: ThumbModel, previous?: ThumbCam): ThumbCam {
  const own = camera.distanceScale >= 0;
  return normalizeCam({ custom: own || emoteAssetId !== 0, poseAssetId: emoteAssetId, ...(own
    ? { fieldOfView: camera.fieldOfViewDeg, yaw: camera.yRotDeg, distanceScale: camera.distanceScale } : { distanceScale: previous?.distanceScale }) });
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
function readModel(r: Record<string, unknown>): ThumbModel | null {
  const { thumbnailType, emoteAssetId, camera } = r;
  if (!finite(thumbnailType) || (emoteAssetId !== 0 && !posInt(emoteAssetId)) || !isObj(camera)) return null;
  const { fieldOfViewDeg, yRotDeg, distanceScale } = camera;
  return finite(fieldOfViewDeg) && finite(yRotDeg) && finite(distanceScale) ? { thumbnailType, emoteAssetId: emoteAssetId as number, camera: { fieldOfViewDeg, yRotDeg, distanceScale } } : null;
}
/** null: something of ours in it can't be read, so nothing may be saved over it. */
export function parseThumbState(raw: unknown): ThumbState | null {
  if (!isObj(raw)) return null;
  const config = raw.avatarConfigurations ?? {}, state = defaultState();
  if (!isObj(config)) return null;
  const rows = config.thumbnailCustomizations ?? [];
  if (!Array.isArray(rows)) return null;
  for (const r of rows as unknown[]) {
    if (!isObj(r) || !finite(r.thumbnailType)) return null; // it could be one of ours
    const kind = kindOf(r.thumbnailType);
    if (!kind) continue;
    const model = readModel(r);
    if (!model) return null;
    state[kind] = modelToCam(model);
  }
  return state;
}

/** Only the kinds given are sent. The others keep what they have. */
export function thumbStep(next: Partial<ThumbState>, label = "Save profile picture settings"): Step {
  const models = THUMB_KINDS.flatMap((k) => { const cam = next[k]; return cam ? [camToModel(k, cam)] : []; });
  if (!models.length) throw new Error("No profile picture to change");
  return { label, method: "PATCH", url: "https://avatar.roblox.com/v4/avatar", body: { updateTypes: ["UpdateThumbnailCustomizations"], avatarDefinition: { updateAvatarConfig: { thumbnailCustomizationModels: models } } } };
}
export function resetStep(kinds: readonly ThumbKind[]): Step {
  const untouched = defaultState(), back: Partial<ThumbState> = {};
  for (const kind of kinds) back[kind] = untouched[kind];
  return thumbStep(back, "Let Roblox frame your pictures again");
}

export function sameOnWire(kind: ThumbKind, a: ThumbCam, b: ThumbCam): boolean {
  const one = camToModel(kind, a), other = camToModel(kind, b), fields = Object.keys(one.camera) as (keyof ThumbModel["camera"])[];
  return one.emoteAssetId === other.emoteAssetId && fields.every((f) => one.camera[f] === other.camera[f]);
}
export function changedKinds(saved: ThumbState, draft: ThumbState): ThumbKind[] {
  const differs = (kind: ThumbKind) => !sameOnWire(kind, draft[kind], saved[kind]);
  return THUMB_KINDS.filter(differs);
}

const byNumber = (id: number) => `#${id}`;
/** One line for each thing that changes, old before new. */
export function describeThumbChange(kind: ThumbKind, from: ThumbCam, to: ThumbCam, nameOfPose: (id: number) => string = byNumber): string[] {
  const name = THUMB_LABEL[kind], a = inUse(from), b = inUse(to);
  if (sameOnWire(kind, a, b)) return [b.custom ? `${name}: no change` : `${name}: no change, it stays at Roblox's default`];
  if (!b.custom) return [`${name}: back to Roblox's default`];
  const pose = (id: number | null) => (id ? nameOfPose(id) : "none"), line = (what: string, old: string, now: string) => (old === now ? [] : [`${name}: ${what} ${old} → ${now}`]);
  return [
    ...(a.custom ? [] : [`${name}: your own camera and pose instead of Roblox's default`]),
    ...(a.poseAssetId === b.poseAssetId ? [] : [`${name}: pose ${pose(a.poseAssetId)} → ${pose(b.poseAssetId)}`]),
    ...line("field of view", `${a.fieldOfView}°`, `${b.fieldOfView}°`), ...line("rotation", `${a.yaw}°`, `${b.yaw}°`),
    ...(kind === "headshot" ? line("distance", `${a.distanceScale}×`, `${b.distanceScale}×`) : []),
  ];
}

/** A 200 can be a no. */
export function parseThumbResult(answer: unknown): { ok: boolean; errors: string[] } {
  if (!isObj(answer)) return { ok: false, errors: [] };
  const validation = answer.validation ?? {}, refused = isObj(validation) ? validation.invalidThumbnailCustomizations ?? [] : null;
  if (!Array.isArray(refused)) return { ok: false, errors: [] };
  const errors: string[] = [];
  for (const r of refused as unknown[]) {
    const { ThumbnailCustomizationModel: model, Error: why } = isObj(r) ? r : {}, kind = isObj(model) ? kindOf(model.thumbnailType) : undefined;
    errors.push(`${kind ? THUMB_LABEL[kind] : "Picture"}: ${typeof why === "string" && why.trim() || "refused"}`);
  }
  const ok = answer.success === true && refused.length === 0;
  return { ok, errors };
}

/** The whole body is seen from a little above, so that it stands on its feet. */
const WHOLE_BODY = { framing: "body", pitch: 6, distanceScale: BODY_DISTANCE } as const, FACE = { framing: "headshot", pitch: 0 } as const;
/** Close to Roblox's picture, never equal: Roblox frames it on its own servers. */
export function previewCamera(kind: ThumbKind, cam: ThumbCam): PreviewCam {
  const { fieldOfView: fov, yaw, distanceScale } = inUse(cam);
  return kind === "fullBody" ? { ...WHOLE_BODY, fov, yaw } : { ...FACE, fov, yaw, distanceScale };
}
