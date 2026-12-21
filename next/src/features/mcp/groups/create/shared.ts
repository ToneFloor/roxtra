// What the create tools share: Roblox's numbers for things, files in a form, and fees.
import type { Fetch } from "../../worker/roblox";
import type { StagedFile } from "../../worker/files";
import { priceGuard } from "../../worker/spend";
import { type Failure, isObj, type Obj, posInt } from "../../worker/value";
import { single } from "../args";
import { fileOf, idOf, type Req, sent, wrong } from "../kit";

export const IC = "https://itemconfiguration.roblox.com/v1", AP = "https://apis.roblox.com";
export const DAY = 86_400_000;
/** itemconfiguration's AssetType. */
export const ASSET_TYPE: Readonly<Record<string, number>> = {
  Image: 1, Tshirt: 2, Audio: 3, Mesh: 4, Hat: 8, Model: 10, Shirt: 11, Pants: 12, Decal: 13, Face: 18, Animation: 24, Plugin: 38, MeshPart: 40,
  HairAccessory: 41, FaceAccessory: 42, NeckAccessory: 43, ShoulderAccessory: 44, FrontAccessory: 45, BackAccessory: 46, WaistAccessory: 47,
  EmoteAnimation: 61, Video: 62, TshirtAccessory: 64, ShirtAccessory: 65, PantsAccessory: 66, JacketAccessory: 67, SweaterAccessory: 68,
  ShortsAccessory: 69, LeftShoeAccessory: 70, RightShoeAccessory: 71, DressSkirtAccessory: 72, EyebrowAccessory: 76, EyelashAccessory: 77,
};
export const typeId = (v: unknown): number | null => typeof v === "string" && Object.hasOwn(ASSET_TYPE, v) ? ASSET_TYPE[v]! : null;
export const maybeGroup = (p: Obj): number | undefined => p.groupId === undefined ? undefined : idOf(p, "groupId");
/** A file as a form field, with its hash for the dry run. */
export const field = (x: StagedFile): [Blob, string, string] => [x.blob, x.name, x.sha256];
export const needFile = (p: Obj, what = "file is required."): StagedFile => fileOf(p) ?? wrong(what);
/** The exact request, unsent. A file shows its name, size and hash. */
export function shown(r: Req, extra: Obj = {}): Obj {
  const fields = r.form && Object.fromEntries(Object.entries(r.form).filter(([, v]) => v !== undefined)
    .map(([k, v]) => [k, Array.isArray(v) && v[0] instanceof Blob ? { file: v[1] as string, size: v[0].size, ...(v[2] ? { sha256: v[2] as string } : {}) } : v]));
  return { dryRun: true, method: r.method, url: r.url, ...(r.body === undefined ? {} : { body: r.body }), ...(fields ? { fields } : {}), ...extra };
}
/** One write that costs nothing. */
export const write = async (p: Obj, f: Fetch, r: Req, extra?: Obj): Promise<unknown> => p.dryRun === true ? shown(r, extra) : sent(r, p, f);
/** A quote needs a readable live price. */
export const unreadable = (live: unknown, what: string): Failure | null => priceGuard(live, undefined, what, true);
/** For optional parts of a report: the data, or why it is missing. */
export const orError = (r: { ok: true; data: unknown } | Failure): unknown => r.ok ? r.data : { error: r.error, code: r.code };

/** An item or a bundle, as itemconfiguration counts them. */
export type Target = { id: number; type: 0 | 1 };
export function target(p: Obj): Target {
  single(p, "assetId", "bundleId");
  return p.bundleId !== undefined ? { id: idOf(p, "bundleId"), type: 1 } : { id: posInt(p.assetId) ?? wrong("assetId (or bundleId) is required."), type: 0 };
}
export const say = (t: Target): string => `"${t.type ? "bundleId" : "assetId"}":${t.id}`;
export const first = (v: unknown): Obj | null => { const x: unknown = isObj(v) && Array.isArray(v.data) ? v.data[0] : null; return isObj(x) ? x : null; };
