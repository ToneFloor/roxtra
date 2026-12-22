// The pictures and videos at the top of a game page, and the parts of a trailer. Pure.
// Derived from RoValra (GPL-3.0) src/content/features/games/thumbnails/gametrailers.js, about/thumbnailAiDisclosure.js and core/utils/videoStreamer.js @4c2206d,
// https://github.com/NotValra/RoValra. Modified for Roxtra.
import { positiveId, rec, rows, str, time } from "./read";

export const mediaUrl = (universeId: number): string => `https://games.roblox.com/v2/games/${universeId}/media?fetchAllExperienceRelatedMedia=false`;

/** The pictures Roblox lists, five at most. */
export const pictures = (raw: unknown): number[] => rows(raw).flatMap((x) => { const r = rec(x); return r?.assetType === "Image" ? positiveId(r.imageId) ?? [] : []; }).slice(0, 5);
const UPLOADED = /Personalized Thumbnail|Asset Thumbnail|_Image/; // what the usual ways of uploading call it
/** RoValra's guess: an unusual name, made since Roblox's tool exists, and never touched after that second. */
export function looksMadeByAi(raw: unknown): boolean {
  const r = rec(raw), name = str(r?.Name), made = time(r?.Created), changed = time(r?.Updated);
  return !!name && !UPLOADED.test(name) && made !== null && changed !== null && made >= Date.UTC(2026, 0, 1) && changed - made <= 1000;
}

// ── trailer ──
export type Trailer = { readonly id: number; readonly type: "Video" | "GamePreviewVideo" };
/** The first approved video that was uploaded to Roblox. One on YouTube has no id here. */
export function pickTrailer(raw: unknown): Trailer | null {
  for (const x of rows(raw)) {
    const r = rec(x), id = positiveId(r?.videoId), type = r?.assetType;
    if (r?.approved === true && id && (type === "Video" || type === "GamePreviewVideo")) return { id, type };
  }
  return null;
}
/** Where the video is. core's download() refuses every host that is not Roblox's. */
export const fileOf = (raw: unknown): string => {
  const at = str(rec(Array.isArray(raw) ? raw[0] : null)?.location);
  if (!at) throw new Error("Unreadable answer: no location");
  return at;
};
const lines = (text: string) => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
/** The best stream of a list of streams. */
export function bestStream(text: string, from: string): string | null {
  const base = /NAME="RBX-BASE-URI",\s*VALUE="(.*?)"/.exec(text)?.[1] ?? "";
  let best = -1, path = "", next = -1;
  for (const l of lines(text)) {
    if (l.startsWith("#EXT-X-STREAM-INF")) next = Number(/[:,]BANDWIDTH=(\d+)/.exec(l)?.[1] ?? 0);
    else if (!l.startsWith("#")) { if (next > best) { best = next; path = l; } next = -1; }
  }
  return path ? new URL(path.replace("{$RBX-BASE-URI}", base), from).href : null;
}
/** The files of one stream, in order. */
export const parts = (text: string, from: string): string[] => lines(text).flatMap((l) => {
  const path = l.startsWith("#") ? /^#EXT-X-MAP:.*?URI="(.*?)"/.exec(l)?.[1] : l;
  return path ? [new URL(path, from).href] : [];
});
