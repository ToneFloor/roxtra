// ROXTRA profile style: a tiny code a player puts in their public Roblox About text, e.g. `[rx1 b=2lkm9fs c=c8161d f=line]`.
// Other ROXTRA users see a banner (a Roblox image/decal, resolved ONLY through Roblox's thumbnails API to *.rbxcdn.com)
// and an accent line. No server, nothing written to the account: the owner copies the code and pastes it themselves.
// Pure and DOM-free (unit tested in test/unit/profilestyle.test.mjs). Threat model: docs/port/SECURITY-REVIEW.md "Profile style".
//
// Format v1 (strict):  "[rx1" ( " " key "=" value )+ "]"   at most MAX_CODE characters
//   key/value tokens are [a-z0-9] only (case-insensitive), so no quote, angle bracket, colon, slash or URL can get in.
//   b = banner asset id in base 36 (fewer digit runs for Roblox's text filter to hash out), 1..MAX_ASSET_ID
//   c = accent colour, exactly 6 hex digits (no "#", which the filter and hashtags dislike)
//   f = frame: line | ring | none
//   Unknown keys are ignored (forward compatible). A malformed token, a bad known value or a repeated key = the whole code is ignored.
//   At least one of b / c must be present. Only the first "[rx1 ...]" in the text counts.

export type Frame = "line" | "ring" | "none";
export const FRAMES: readonly Frame[] = ["line", "ring", "none"];
export type ProfileStyle = { banner: number | null; color: string | null; frame: Frame };

export const MAX_CODE = 64;
/** Roblox asset ids are ~1.4e11 today; leave plenty of room but stay far below 2^53. */
export const MAX_ASSET_ID = 1e13;
const TOKEN = /^([a-z])=([a-z0-9]{1,16})$/;
const HEX6 = /^[0-9a-f]{6}$/i;
const B36 = /^[0-9a-z]{1,9}$/;          // 36^9 > 1e13
/** Finds a candidate code. The body may only hold [a-z0-9 =] so a "]" or "[" inside ends/rejects it. */
const FIND = /\[rx1((?: [a-z0-9=]+)+) ?\]/i;
const ANY = /\[rx1(?: [a-z0-9=]+)+ ?\]/gi;

export const isHex6 = (s: unknown): s is string => typeof s === "string" && HEX6.test(s);

export function parseBase36Id(s: string): number | null {
  if (!B36.test(s)) return null;
  const n = parseInt(s, 36);
  return Number.isSafeInteger(n) && n >= 1 && n <= MAX_ASSET_ID ? n : null;
}

export const validAssetId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 1 && n <= MAX_ASSET_ID;

/** Parse the first v1 code in `text` (a profile description). null = no code or anything malformed. */
export function parseStyle(text: unknown): ProfileStyle | null {
  if (typeof text !== "string" || text.length > 10_000) return null;
  const m = FIND.exec(text);
  if (!m || m[0].length > MAX_CODE) return null;
  const seen = new Set<string>();
  let banner: number | null = null, color: string | null = null, frame: Frame = "line";
  for (const tok of m[1].trim().split(" ")) {
    const t = TOKEN.exec(tok.toLowerCase());
    if (!t) return null;
    const [, k, v] = t;
    if (seen.has(k)) return null;
    seen.add(k);
    if (k === "b") { banner = parseBase36Id(v); if (banner == null) return null; }
    else if (k === "c") { if (!HEX6.test(v)) return null; color = v; }
    else if (k === "f") { if (!(FRAMES as readonly string[]).includes(v)) return null; frame = v as Frame; }
    // other single-letter keys: reserved for later versions of v1, ignored
  }
  if (banner == null && color == null) return null;
  return { banner, color, frame };
}

/** The code for a style, or "" when there is nothing to encode. Output always re-parses to the same style. */
export function formatStyle(s: { banner?: number | null; color?: string | null; frame?: Frame }): string {
  const parts: string[] = [];
  if (s.banner != null) { if (!validAssetId(s.banner)) return ""; parts.push(`b=${s.banner.toString(36)}`); }
  if (s.color != null && s.color !== "") { const c = s.color.replace(/^#/, ""); if (!HEX6.test(c)) return ""; parts.push(`c=${c.toLowerCase()}`); }
  if (!parts.length) return "";
  if (s.frame && s.frame !== "line") { if (!FRAMES.includes(s.frame)) return ""; parts.push(`f=${s.frame}`); }
  return `[rx1 ${parts.join(" ")}]`;
}

/** Remove every v1 code (and the blank line it leaves) from a piece of About text, for display to ROXTRA users. */
export function stripStyle(text: string): string {
  if (!/\[rx1/i.test(text)) return text;
  return text.replace(ANY, "").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").replace(/\s+$/, "");
}

export const hasCode = (text: string): boolean => { ANY.lastIndex = 0; return ANY.test(text); };

/** Asset id from what the owner pastes: digits, rbxassetid://N, or a roblox.com / create.roblox.com link to an asset. */
export function assetIdFrom(input: unknown): number | null {
  if (typeof input !== "string") return null;
  const s = input.trim();
  if (!s || s.length > 300) return null;
  let m: RegExpMatchArray | null = /^(\d{1,14})$/.exec(s) ?? /^rbxassetid:\/\/(\d{1,14})$/i.exec(s);
  if (!m) {
    let u: URL;
    try { u = new URL(s); } catch { return null; }
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!/^(?:[a-z0-9-]+\.)*roblox\.com$/i.test(u.hostname)) return null;
    m = /\/(?:library|catalog|asset|marketplace\/asset|store\/asset|dashboard\/creations\/store)\/(\d{1,14})(?:\/|$)/i.exec(u.pathname)
      ?? (u.searchParams.get("id") ?? "").match(/^(\d{1,14})$/);
    if (!m) return null;
  }
  const n = Number(m[1]);
  return validAssetId(n) ? n : null;
}

/** Only https URLs on Roblox's own CDN (`*.rbxcdn.com`, no port, no credentials) are ever shown. Returns the normalised URL or null. */
export function safeCdnUrl(u: unknown): string | null {
  if (typeof u !== "string" || u.length > 600) return null;
  let url: URL;
  try { url = new URL(u); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (!/^(?:[a-z0-9-]+\.)+rbxcdn\.com$/.test(url.hostname)) return null;
  // the href goes into <img src> only; still refuse anything that could break out of a quoted CSS/attribute context
  if (/["'()\\\s<>]/.test(url.href)) return null;
  return url.href;
}

/** Thumbnails API row for one asset -> safe CDN URL, "pending" (retry later) or null (blocked, missing, wrong host). */
export function pickThumb(resp: unknown, id: number): string | "pending" | null {
  const data = resp && typeof resp === "object" ? (resp as { data?: unknown }).data : null;
  if (!Array.isArray(data)) return null;
  const row = data.find((d) => d && typeof d === "object" && (d as { targetId?: unknown }).targetId === id) as { state?: unknown; imageUrl?: unknown } | undefined;
  if (!row) return null;
  if (row.state === "Pending") return "pending";
  if (row.state !== "Completed") return null;   // Blocked (moderated), Error, InReview, ...
  return safeCdnUrl(row.imageUrl);
}

export const THUMB_SIZE = "768x432";
export const thumbUrl = (id: number): string =>
  `https://thumbnails.roblox.com/v1/assets?assetIds=${id}&returnPolicy=PlaceHolder&size=${THUMB_SIZE}&format=Png&isCircular=false`;
