// Local files for uploads: type, size and image-dimension checks against Roblox's limits, and a sha256.
// Limits: creator-docs cloud/guides/usage-assets.md (20 MB per call; video up to 3.75 GB; images under 8000x8000)
// and avatar/classic-clothing.md (shirt and pants templates 585x559; t-shirts square).
import { createHash } from "node:crypto";
import { closeSync, createReadStream, openSync, readSync, statSync } from "node:fs";
import { basename, extname, resolve } from "node:path";

export class FileError extends Error { constructor(code, message) { super(message); this.code = code; } }

const MB = 1024 * 1024;
const IMG = { exts: ["png", "jpg", "jpeg", "bmp", "tga"], max: 20 * MB, maxDim: 7999 };
export const KINDS = {
  Image: IMG, Decal: IMG,
  Shirt: { ...IMG, exact: [585, 559] }, Pants: { ...IMG, exact: [585, 559] }, Tshirt: { ...IMG, square: true },
  Audio: { exts: ["mp3", "ogg", "wav", "flac"], max: 20 * MB },
  Model: { exts: ["fbx", "gltf", "glb", "rbxm", "rbxmx"], max: 20 * MB },
  Animation: { exts: ["rbxm", "rbxmx"], max: 20 * MB },
  Mesh: { exts: null, max: 20 * MB },
  Video: { exts: ["mp4", "mov"], max: 3.75 * 1024 * MB },
};
/** Cookie uploads ride the browser bridge in chunks; Roblox takes at most 20 MB per upload call there. */
export const BRIDGE_MAX = 20 * MB;
const MIME = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", bmp: "image/bmp", tga: "image/tga",
  mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav", flac: "audio/flac",
  fbx: "model/fbx", gltf: "model/gltf+json", glb: "model/gltf-binary", rbxm: "model/x-rbxm", rbxmx: "model/x-rbxm",
  mp4: "video/mp4", mov: "video/mov", rbxl: "application/octet-stream", rbxlx: "application/xml",
};

const TGA_TYPES = [1, 2, 3, 9, 10, 11];
/** Width and height of a PNG, JPEG, BMP or TGA header, or null. */
export function imageSize(b, ext) {
  if (ext === "png") {
    if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47 || b.toString("latin1", 12, 16) !== "IHDR") return null;
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  }
  if (ext === "jpg" || ext === "jpeg") {
    if (b[0] !== 0xff || b[1] !== 0xd8) return null;
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
      i += 2 + b.readUInt16BE(i + 2);
    }
    return null;
  }
  if (ext === "bmp") return b.length >= 26 && b.toString("latin1", 0, 2) === "BM" ? { width: b.readInt32LE(18), height: Math.abs(b.readInt32LE(22)) } : null;
  if (ext === "tga") return b.length >= 18 && TGA_TYPES.includes(b[2]) ? { width: b.readUInt16LE(12), height: b.readUInt16LE(14) } : null;
  return null;
}

/** Checks a local file for an upload of `kind` (a KINDS key, or a spec {exts, max, maxDim?, exact?, square?}).
 *  Returns {path, name, ext, mime, size, sha256, width?, height?, warnings}. Throws FileError (code bad_file or file_too_large). */
export async function inspectFile(path, kind = "Image") {
  const spec = typeof kind === "string" ? KINDS[kind] : kind;
  if (!spec) throw new FileError("bad_file", `Unknown file kind ${kind}.`);
  if (typeof path !== "string" || !path) throw new FileError("bad_file", "file must be a local path.");
  const full = resolve(path), ext = extname(full).slice(1).toLowerCase();
  let st; try { st = statSync(full); } catch { throw new FileError("bad_file", `No file at ${full}.`); }
  if (!st.isFile()) throw new FileError("bad_file", `${full} is not a file.`);
  if (!st.size) throw new FileError("bad_file", `${full} is empty.`);
  if (st.size > spec.max) throw new FileError("file_too_large", `${basename(full)} is ${(st.size / MB).toFixed(1)} MB; Roblox takes at most ${(spec.max / MB).toFixed(spec.max % MB ? 2 : 0)} MB for ${typeof kind === "string" ? kind : "this upload"}.`);
  if (spec.exts && !spec.exts.includes(ext)) throw new FileError("bad_file", `${typeof kind === "string" ? kind : "This upload"} takes ${spec.exts.join(", ")} files, not .${ext || "(none)"}.`);
  const out = { path: full, name: basename(full), ext, mime: MIME[ext] ?? "application/octet-stream", size: st.size, warnings: [] };
  if (IMG.exts.includes(ext)) {
    const head = Buffer.alloc(Math.min(st.size, 256 * 1024)), fd = openSync(full, "r");
    try { readSync(fd, head, 0, head.length, 0); } finally { closeSync(fd); }
    const dim = imageSize(head, ext);
    if (!(dim?.width > 0 && dim.height > 0)) throw new FileError("bad_file", `${out.name} is not a readable ${ext.toUpperCase()} image.`);
    Object.assign(out, dim);
    if (spec.maxDim && (dim.width > spec.maxDim || dim.height > spec.maxDim)) throw new FileError("bad_file", `${out.name} is ${dim.width}x${dim.height}; Roblox needs images smaller than 8000x8000.`);
    if (spec.exact && (dim.width !== spec.exact[0] || dim.height !== spec.exact[1])) throw new FileError("bad_file", `${out.name} is ${dim.width}x${dim.height}; ${kind} templates must be ${spec.exact[0]}x${spec.exact[1]}.`);
    if (spec.square && dim.width !== dim.height) out.warnings.push(`${kind} images are square (such as 512x512); this one is ${dim.width}x${dim.height}.`);
  }
  out.sha256 = await new Promise((ok, fail) => {
    const h = createHash("sha256");
    createReadStream(full).on("data", (c) => h.update(c)).on("error", () => fail(new FileError("bad_file", `Could not read ${full}.`))).on("end", () => ok(h.digest("hex")));
  });
  return out;
}
