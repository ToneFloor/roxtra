// What kind of file an asset is, and which "real" files a player usually wants from it: the template image of a shirt,
// pants or t-shirt, the image of a decal, the sound file of an audio asset (.mp3 / .ogg), or the texture and mesh of a hat.
// Pure helpers (no DOM, no network) so the item page buttons and the Creator Store page share them and unit tests cover them.

/** The right file extension for downloaded bytes, read from the first bytes (never from the item name). */
export function sniffExt(b: Uint8Array): string {
  const s = (i: number, t: string) => b.length >= i + t.length && [...t].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b.length >= 8 && b[0] === 0x89 && s(1, "PNG")) return "png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (s(0, "GIF8")) return "gif";
  if (s(0, "RIFF") && s(8, "WEBP")) return "webp";
  if (s(0, "RIFF") && s(8, "WAVE")) return "wav";
  if (s(0, "OggS")) return "ogg";
  if (s(0, "fLaC")) return "flac";
  if (s(0, "ID3") || (b.length >= 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return "mp3";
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

/** Safe file name: the item name, cleaned, plus an extension. */
export function safeName(name: string, id: number, ext: string): string {
  const base = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || `asset-${id}`;
  return `${base}.${ext}`;
}

export type FileKind = "clothing" | "decal" | "audio" | "image" | "mesh" | "video" | "textured" | "other";
/** Grouping by Roblox asset type id. "textured" = a model that may hold a TextureID / MeshId (hats, gear, heads, faces...). */
export function fileKind(typeId: number): FileKind {
  if (typeId === 2 || typeId === 11 || typeId === 12) return "clothing"; // T-Shirt, Shirt, Pants
  if (typeId === 13) return "decal";
  if (typeId === 3) return "audio";
  if (typeId === 1) return "image";
  if (typeId === 4 || typeId === 40) return "mesh"; // Mesh, MeshPart
  if (typeId === 62) return "video";
  if ([8, 17, 18, 19, 41, 42, 43, 44, 45, 46, 47, 57, 58, 64, 65, 66, 67, 68, 69, 70, 71, 72, 10, 27, 28, 29, 30, 31].includes(typeId)) return "textured";
  return "other";
}

/** Plain words for the main button of each kind. */
export function primaryLabel(k: FileKind): { label: string; title: string } {
  return k === "clothing" ? { label: "Template", title: "Save the clothing template image (.png)" }
    : k === "decal" ? { label: "Image", title: "Save the decal's image" }
    : k === "audio" ? { label: "Audio", title: "Save the sound file (.mp3 / .ogg)" }
    : k === "image" ? { label: "Image", title: "Save the image file" }
    : k === "mesh" ? { label: "Mesh", title: "Save the mesh file" }
    : k === "video" ? { label: "Video", title: "Save the video file" }
    : { label: "Download", title: "Save this item's file (.rbxm) to open in Roblox Studio" };
}

const TEXTURE_PROPS = /^(ShirtTemplate|PantsTemplate|Graphic|Texture|TextureId|TextureID|ColorMap|ColorMapContent|TextureContent)$/i;
const MESH_PROPS = /^(MeshId|MeshID|MeshContent)$/i;
export type Ref = { prop: string; id: number; path?: string };
/** Pick the template / texture and mesh ids out of a file's content references (shared/rbxm.ts contentRefs, or refsInXml).
 *  Textures that sit next to a mesh (SpecialMesh / MeshPart TextureId) come first. A TextureId on the top object with no mesh
 *  beside it is a Tool's backpack icon (gear), so it goes to `icons`, not `textures` (Bloxy Cola: 10472127 = icon, 10470600 = can). */
export function pickRefs(refs: Ref[]): { textures: number[]; meshes: number[]; icons: number[] } {
  const uniq = (xs: number[]) => [...new Set(xs)].slice(0, 6);
  const meshPaths = new Set(refs.filter((r) => MESH_PROPS.test(r.prop) && r.path !== undefined).map((r) => r.path));
  const tex = refs.filter((r) => TEXTURE_PROPS.test(r.prop));
  const isIcon = (r: Ref) => r.path !== undefined && !r.path.includes(".") && /^TextureId$/i.test(r.prop) && !meshPaths.has(r.path);
  const paired = tex.filter((r) => !isIcon(r) && r.path !== undefined && meshPaths.has(r.path));
  const rest = tex.filter((r) => !isIcon(r) && !paired.includes(r));
  const icons = uniq(tex.filter(isIcon).map((r) => r.id));
  const textures = uniq([...paired, ...rest].map((r) => r.id)).filter((id) => !icons.includes(id) || paired.some((r) => r.id === id));
  return { textures, meshes: uniq(refs.filter((r) => MESH_PROPS.test(r.prop)).map((r) => r.id)), icons };
}

/** Content refs of an XML model without the full parser: clothing and decal files are tiny XML documents. */
export function refsInXml(xml: string): Ref[] {
  const out: Ref[] = [];
  for (const m of xml.matchAll(/<(?:Content|string|url)\s+name="([A-Za-z]+)"\s*>([\s\S]{0,400}?)<\/(?:Content|string)>/g)) {
    for (const n of m[2].matchAll(/(?:rbxassetid:\/\/|[?&]id=|\/asset\/)(\d{1,20})/gi)) {
      const id = Number(n[1]);
      if (Number.isSafeInteger(id) && id > 0) out.push({ prop: m[1], id });
    }
  }
  return out;
}
