// Fetch an asset's file (model, clothing template...) the way Roblox's own tools do: assetdelivery answers with a
// short-lived CDN link (rbxcdn.com), then the bytes come from that link. Read-only GETs; the session cookie decides
// access (newer assets need you to be logged in). Used by the item page Download / Content / Explorer buttons.
import { ApiError, rbx } from "./api";
import { LIMITS } from "./rbxm";

export class AssetFileError extends Error {
  constructor(public why: "login" | "denied" | "missing" | "too-big" | "network", msg: string) { super(msg); }
}

/** Plain words for the UI. */
export function assetFileMessage(e: unknown): string {
  const why = e instanceof AssetFileError ? e.why : "network";
  return why === "login" ? "Log in to Roblox to open this file."
    : why === "denied" ? "Roblox doesn't share this file with your account."
    : why === "missing" ? "Roblox has no file for this item."
    : why === "too-big" ? "This file is too large to open here."
    : "Couldn't reach Roblox. Try again in a moment.";
}

export async function fetchAssetBytes(id: number, version?: number): Promise<Uint8Array> {
  let meta: { locations?: { location?: string }[] };
  try {
    meta = await rbx(`https://assetdelivery.roblox.com/v2/assetId/${id}${version ? `/version/${version}` : ""}`, { ttl: 60_000, retry429: false });
  } catch (e) {
    const st = e instanceof ApiError ? e.status : 0;
    throw new AssetFileError(st === 401 ? "login" : st === 403 ? "denied" : st === 404 ? "missing" : "network", String(e));
  }
  // older files come from *.rbxcdn.com, newer ones from contentdelivery.roblox.com (live-checked 2026-12-15)
  const loc = meta?.locations?.map((l) => l?.location ?? "").find((u) => /^https:\/\/[a-z0-9-]+\.(rbxcdn|roblox)\.com\//i.test(u));
  if (!loc) throw new AssetFileError("missing", "no CDN location");
  const res = await fetch(loc, { credentials: "omit" }).catch(() => null);
  if (!res?.ok) throw new AssetFileError("network", `CDN ${res?.status ?? "error"}`);
  if (Number(res.headers.get("content-length") ?? 0) > LIMITS.bytes) throw new AssetFileError("too-big", "too large");
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length > LIMITS.bytes) throw new AssetFileError("too-big", "too large");
  return buf;
}

/** Save bytes as a file through a temporary blob link (no download permission needed). */
export function saveBytes(bytes: Uint8Array, name: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/octet-stream" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.style.display = "none";
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** XML model files start with "<roblox " (binary ones with "<roblox!"). */
export const isXmlModel = (b: Uint8Array) => b.length > 8 && b[0] === 0x3c && b[7] !== 0x21;
