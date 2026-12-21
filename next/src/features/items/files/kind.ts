// What kind of file an asset is, which files people want out of it, and safe file names. Pure.

/** The extension the bytes ask for, never the item's name. */
export function sniffExt(b: Uint8Array): string {
  const s = (i: number, t: string) => b.length >= i + t.length && [...t].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b[0] === 0x89 && s(1, "PNG") && b.length >= 8) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (s(0, "GIF8")) return "gif";
  if (s(0, "RIFF")) { if (s(8, "WEBP")) return "webp"; if (s(8, "WAVE")) return "wav"; }
  if (s(0, "OggS")) return "ogg";
  if (s(0, "fLaC")) return "flac";
  if (s(0, "ID3") || (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0)) return "mp3";
  if (s(4, "ftyp")) return "mp4";
  if (s(0, "\x1aE\xdf\xa3")) return "webm";
  if (s(0, "version ")) return "mesh";
  if (s(0, "\xabKTX")) return "ktx";
  if (s(0, "DDS ")) return "dds";
  if (s(0, "<roblox!")) return "rbxm";
  if (s(0, "<roblox")) return "rbxmx";
  if (s(0, "glTF")) return "glb";
  return "bin";
}
/** Text models start with "<roblox ", binary ones with "<roblox!". */
export const isXmlModel = (b: Uint8Array): boolean => b.length > 8 && b[0] === 0x3c && b[7] !== 0x21;

export function safeName(name: string, id: number, ext: string): string {
  // no path, no control characters, and nothing that turns the shown name around ("exe.cod" tricks)
  return `${name.replace(/[\\/:*?"<>|\u0000-\u001f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60).replace(/^\.+/, "") || `asset-${id}`}.${ext}`;
}
export const fileName = (name: string, id: number, xml: boolean): string => safeName(name, id, xml ? "rbxmx" : "rbxm");

export type FileKind = "clothing" | "decal" | "audio" | "image" | "mesh" | "video" | "textured" | "other";
/** By Roblox's asset type number. "textured": a model that can hold a texture and a mesh (hats, gear, heads, faces). */
const KINDS: readonly [FileKind, readonly number[]][] = [
  ["clothing", [2, 11, 12]], ["decal", [13]], ["audio", [3]], ["image", [1]], ["mesh", [4, 40]], ["video", [62]],
  ["textured", [8, 10, 17, 18, 19, 27, 28, 29, 30, 31, 41, 42, 43, 44, 45, 46, 47, 57, 58, 64, 65, 66, 67, 68, 69, 70, 71, 72]],
];
export const fileKind = (typeId: number): FileKind => KINDS.find(([, ids]) => ids.includes(typeId))?.[0] ?? "other";
/** The words on the main button. */
export function primaryLabel(k: FileKind): { label: string; title: string } {
  switch (k) {
    case "clothing": return { label: "Template", title: "Save the clothing template image (.png)" };
    case "decal": return { label: "Image", title: "Save the decal's image" };
    case "audio": return { label: "Audio", title: "Save the sound file (.mp3 / .ogg)" };
    case "image": return { label: "Image", title: "Save the image file" };
    case "mesh": return { label: "Mesh", title: "Save the mesh file" };
    case "video": return { label: "Video", title: "Save the video file" };
    default: return { label: "Download", title: "Save this item's file (.rbxm) to open in Roblox Studio" };
  }
}
/** Images, audio, meshes, places, badges, passes, videos, fonts: not a file for Studio. */
const NOT_MODEL = new Set([1, 3, 4, 9, 16, 21, 34, 39, 40, 62, 63, 73, 74, 75, 76, 77, 78, 79]);
export const isModelType = (typeId: number): boolean => Number.isSafeInteger(typeId) && typeId > 0 && !NOT_MODEL.has(typeId);

const TEXTURE = /^(ShirtTemplate|PantsTemplate|Graphic|Texture|TextureId|ColorMap|ColorMapContent|TextureContent)$/i, MESH = /^(MeshId|MeshContent)$/i;
export type Ref = { prop: string; id: number; path?: string };
/** Textures next to a mesh come first. A TextureId on the top object with no mesh beside it is a gear's backpack icon. */
export function pickRefs(refs: readonly Ref[]): { textures: number[]; meshes: number[]; icons: number[] } {
  const ids = (list: readonly Ref[]) => [...new Set(list.map((r) => r.id))].slice(0, 6);
  const meshes = refs.filter((r) => MESH.test(r.prop)), at = new Set(meshes.map((r) => r.path)), textures = refs.filter((r) => TEXTURE.test(r.prop));
  const paired = (r: Ref) => r.path !== undefined && at.has(r.path), isIcon = (r: Ref) => r.path !== undefined && !r.path.includes(".") && /^TextureId$/i.test(r.prop) && !paired(r);
  const beside = textures.filter(paired), icons = ids(textures.filter(isIcon));
  return { meshes: ids(meshes), icons, textures: ids([...beside, ...textures.filter((r) => !paired(r) && !isIcon(r))]).filter((id) => !icons.includes(id) || beside.some((r) => r.id === id)) };
}
