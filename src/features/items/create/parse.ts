// What the create.roblox.com features read from addresses, table cells and files. No page, no request.
import { posId } from "../parse.shared";

/** Roblox's row of buttons on a store page. It has two such pages, both seen in December 2026: the new one first, then the one it shows without a login. */
export const BUTTONS = '[data-testid="asset-details-header-buttons"],[data-testid="assetButtonsTestId"] > *';
/** Roblox's box for "We couldn't find the page". */
export const MISSING = '[data-testid="errorPage"]';
export const storeAsset = (path: string): number | null => posId(/^\/store\/asset\/(\d{1,20})(?:\/|$)/.exec(path)?.[1]);

/** The place, never the experience in front of it. */
export const historyPlace = (path: string): number | null => posId(/^\/dashboard\/creations\/experiences\/\d+\/places\/(\d{1,20})\/(?:[^/]+\/)*version-history(?:\/|$)/.exec(path)?.[1]);
const MONTH = /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;
/** A number, "v" or "version" before it, at most one word after it ("12 Published"). A date or "3 days ago" is not a version: a wrong one is worse than none. */
export function versionOf(cell: string): number | null {
  const [, digits = "", word = ""] = /^(?:v(?:ersion)?\s*)?(\d+|\d{1,3}(?:,\d{3})+)(?:\s+([^\s\d]+))?$/i.exec(cell.trim()) ?? [], plain = digits.replaceAll(",", "");
  return plain.length > 9 || MONTH.test(word) ? null : posId(plain);
}

export const ANIMATED_IMAGE = 95;
/** A part of one image, and how long it stays. */
export type Frame = { readonly sheet: number; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly ms: number };
// Far above what a small looping picture needs, low enough that a hostile file can't fill the memory. 20 ms: a screen shows hardly more, and faster flickers.
const FRAMES = 512, SHEETS = 8, SIDE = 2048, SHORTEST = 20, LONGEST = 10_000, USUAL = 100;
const no = (why: string): never => { throw new Error(`Not an animation we play: ${why}`); };
/** Anyone can upload such a file: one bad frame refuses all of it. Never empty. */
export function parseAnimation(text: string): Frame[] {
  type Row = Record<string, unknown> | null | undefined;
  const file = JSON.parse(text) as Row, clips = file?.["clips"], parts = file?.["frames"];
  if (!Array.isArray(clips) || !Array.isArray(parts)) return no("no lists");
  const steps = (clips[0] as Row)?.["frames"];
  if (!Array.isArray(steps) || !steps.length || steps.length > FRAMES) return no("number of frames");
  const frames = steps.map((step: Row): Frame => {
    const index = step?.["index"], part = (Number.isInteger(index) ? parts[index as number] : null) as Row, asset = part?.["asset"], rect = part?.["rect"], time = step?.["duration"];
    const sheet = typeof asset === "string" ? posId(/^rbxassetid:\/\/(\d{1,20})$/.exec(asset)?.[1]) : null;
    if (!sheet || !Array.isArray(rect) || rect.length !== 4 || !rect.every(Number.isFinite)) return no("a frame");
    const [x, y, right, bottom] = rect as [number, number, number, number], w = right - x, h = bottom - y;
    if (x < 0 || y < 0 || !(w >= 1 && w <= SIDE && h >= 1 && h <= SIDE)) return no("a size");
    return { sheet, x, y, w, h, ms: typeof time === "number" && Number.isFinite(time) ? Math.min(LONGEST, Math.max(SHORTEST, time)) : USUAL };
  });
  return new Set(frames.map((f) => f.sheet)).size > SHEETS ? no("number of images") : frames;
}
