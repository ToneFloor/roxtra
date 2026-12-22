// What the create.roblox.com features read from addresses, table cells and files. No page, no request.
import { posId } from "../parse.shared";

/** Roblox's box for "We couldn't find the page". */
export const MISSING = '[data-testid="errorPage"]';
export const storeAsset = (path: string): number | null => posId(/^\/store\/asset\/(\d{1,20})(?:\/|$)/.exec(path)?.[1]);
/** The place of a version history page. */
export const historyPlace = (path: string): number | null => posId(/^\/dashboard\/creations\/experiences\/\d+\/places\/(\d{1,20})\/(?:.+\/)?version-history(?:\/|$)/.exec(path)?.[1]);
/** The number in a history row's first cell: "12", "v12", "Version 1,234". Anything else after it than a word is not a version. */
export const versionOf = (cell: string): number | null => posId(/^\s*(?:v(?:ersion)?\s*)?(\d{1,3}(?:,\d{3})+|\d{1,9})(?=\s|$)/i.exec(cell)?.[1]?.replaceAll(",", ""));

export const ANIMATED_IMAGE = 95;
export type Frame = { readonly sheet: number; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly ms: number };
const MAX_FRAMES = 512, MAX_SHEETS = 8, MAX_SIDE = 2048;
/** The first clip in an animated image's file: { clips: [{ frames: [{ index, duration }] }], frames: [{ asset, rect: [x, y, right, bottom] }] }.
 *  Anyone can upload one, so every number is checked. Throws when it is something else. */
export function parseAnimation(text: string): Frame[] {
  const o = JSON.parse(text) as { clips?: { frames?: { index?: unknown; duration?: unknown }[] }[]; frames?: { asset?: unknown; rect?: unknown }[] } | null, clip = o?.clips?.[0]?.frames, all = o?.frames;
  const bad = () => new Error("not an animated image");
  if (!Array.isArray(clip) || !Array.isArray(all) || !clip.length || clip.length > MAX_FRAMES) throw bad();
  const out = clip.map((c): Frame => {
    const f = all[Number(c?.index)], sheet = posId(/^rbxassetid:\/\/(\d{1,20})$/.exec(String(f?.asset ?? ""))?.[1]), [x, y, right, bottom] = (Array.isArray(f?.rect) && f.rect.length === 4 ? f.rect : []) as unknown[];
    if (![x, y, right, bottom].every((n) => Number.isFinite(n)) || !sheet) throw bad();
    const box = { x: x as number, y: y as number, w: (right as number) - (x as number), h: (bottom as number) - (y as number) }, ms = Number(c.duration);
    if (box.x < 0 || box.y < 0 || !(box.w >= 1 && box.h >= 1 && box.w <= MAX_SIDE && box.h <= MAX_SIDE)) throw bad();
    return { sheet, ...box, ms: Number.isFinite(ms) ? Math.min(10_000, Math.max(20, ms)) : 100 };
  });
  if (new Set(out.map((f) => f.sheet)).size > MAX_SHEETS) throw bad();
  return out;
}
