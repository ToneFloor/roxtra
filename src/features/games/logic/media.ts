// A game's pictures and its trailer: reading Roblox's answers and HLS lists. Pure.
import { positiveId, rec, rows, str, time } from "./read";

/** One address for everybody who needs the pictures or the trailer, so one answer serves all. */
export const mediaUrl = (universeId: number): string => `https://games.roblox.com/v2/games/${universeId}/media?fetchAllExperienceRelatedMedia=false`;

/** The first five pictures, which is what the setting's text promises. */
export const pictures = (raw: unknown): number[] => rows(raw).flatMap((row) => { const m = rec(row); return m?.assetType === "Image" ? positiveId(m.imageId) ?? [] : []; }).slice(0, 5);

/** What an ordinary upload is called. Of over 600 ordinary pictures of 240 games, made from 2013 to 2026, not one had a name outside this list
 *  (measured 2026-12-22). So the name alone separates them, whatever the year. */
const ORDINARY = /thumbnail|_image|^#+$|^(images?|icons?|decals?|untitled|screenshots?)[\s_-]*\(?\d*\)?$|\.(png|jpe?g|webp|bmp|tga|gif)$|^images?\//i;
/** ms. The two dates of a picture nobody touched lie 0 to 174 ms apart (453 pictures, same day). Further apart: it was changed later. */
const UNTOUCHED = 500;
/** A guess from a picture's details. A missed one does less harm than a wrong claim about a creator, so any doubt is a no. */
export function looksMadeByAi(raw: unknown): boolean {
  const d = rec(raw), name = str(d?.Name).trim(), made = time(d?.Created), changed = time(d?.Updated);
  return name !== "" && !ORDINARY.test(name) && made !== null && changed !== null && Math.abs(changed - made) <= UNTOUCHED;
}

export type Trailer = { readonly id: number; readonly type: "Video" | "GamePreviewVideo" };
/** The first uploaded video Roblox approved. */
export function pickTrailer(raw: unknown): Trailer | null {
  for (const row of rows(raw)) {
    const m = rec(row), id = positiveId(m?.videoId), type = m?.assetType;
    if (id && m?.approved === true && (type === "Video" || type === "GamePreviewVideo")) return { id, type };
  }
  return null;
}
/** `assetdelivery/v1/assets/batch`, asked for one file. */
export function fileOf(raw: unknown): string {
  const at = str(rec(Array.isArray(raw) ? raw[0] : null)?.location);
  if (!at) throw new Error("Unreadable answer: no place for this file");
  return at;
}

/** What to ask that same address for: without that list it gives one big file that can't be played in parts. */
export const fileBody = (assetId: number, assetType: Trailer["type"]) => [{ assetId, assetType, requestId: "0", contentRepresentationPriorityList: btoa(JSON.stringify([{ format: "hls", majorVersion: "1", fidelity: "main" }])) }];

/** The lines of an HLS list with its names filled in: its own, like {$RBX-BASE-URI}, and those from its address, like {$Signature}. */
function lines(text: string, from: string): string[] {
  const pairs = (t: string, p: RegExp) => [...t.matchAll(p)].map((m) => [m[1]!, m[2]!] as const);
  const names = new Map([...pairs(new URL(from).search, /[?&]([^&=]+)=([^&]*)/g), ...pairs(text, /^#EXT-X-DEFINE:NAME="([^"]+)",VALUE="([^"]*)"/gm)]);
  return text.split(/\r?\n/).map((l) => l.trim().replace(/\{\$([^}]+)\}/g, (all, name: string) => names.get(name) ?? all)).filter(Boolean);
}
/** The stream with the most data a second. */
export function bestStream(text: string, from: string): string | null {
  const all = lines(text, from);
  let best: string | null = null, most = -1;
  all.forEach((l, i) => {
    const rate = Number(/^#EXT-X-STREAM-INF:(?:.*,)?BANDWIDTH=(\d+)/.exec(l)?.[1] ?? -1), at = all[i + 1];
    if (rate > most && at && !at.startsWith("#")) { most = rate; best = new URL(at, from).href; }
  });
  return best;
}
/** Every file of a stream in playing order. The map file comes first: without it nothing plays. */
export const parts = (text: string, from: string): string[] =>
  lines(text, from).flatMap((l) => (l.startsWith("#") ? /^#EXT-X-MAP:(?:.*,)?URI="([^"]+)"/.exec(l)?.[1] ?? [] : l)).map((at) => new URL(at, from).href);
