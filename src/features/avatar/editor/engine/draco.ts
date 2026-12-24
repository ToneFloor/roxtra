// Unpacks the Draco stream inside a mesh of version 7 with Google's decoder (Apache-2.0), a file of its own that loads with the first packed mesh.
import { CAP } from "./caps";
import type { Unpack } from "./mesh";

type Ptr = number;
type Attribute = { num_components(): number };
type Decoder = { DecodeBufferToMesh(b: object, m: object): { ok(): boolean; error_msg(): string }; GetAttributeByUniqueId(m: object, id: number): Attribute | null; GetTrianglesUInt32Array(m: object, size: number, to: Ptr): boolean; GetAttributeDataArrayForAllPoints(m: object, a: Attribute, kind: number, size: number, to: Ptr): boolean };
export type Draco = { Decoder: new () => Decoder; DecoderBuffer: new () => { Init(b: Int8Array, n: number): void }; Mesh: new () => { num_points(): number; num_faces(): number }; destroy(x: object): void; _malloc(n: number): Ptr; _free(p: Ptr): void; HEAPU8: Uint8Array; DT_FLOAT32: number; DT_UINT8: number };

/** The two sizes in the stream's head (google.github.io/draco/spec: faces and points, or corners and faces): the decoder takes memory for them before it reads on. All of Roblox's are version 2.2. */
function honest(b: Uint8Array): boolean {
  if (b[5] !== 2 || b[6] !== 2 || b[7] !== 1 || b[9] || b[10]) return false; let i = b[8] ? 12 : 11;
  for (let k = 0; k < 2; k++) { let v = 0, s = 1, c; do { c = b[i++] ?? 0; v += (c & 127) * s; s *= 128; } while (c & 128); if (v > CAP.triangles) return false; }
  return true;
}
export const unpacker = (D: Draco): Unpack => (b) => {
  if (!honest(b)) throw new Error("Broken mesh: Draco");
  const decoder = new D.Decoder(), buffer = new D.DecoderBuffer(), mesh = new D.Mesh();
  const read = (size: number, fill: (to: Ptr) => boolean) => { const p = D._malloc(size); try { return fill(p) ? D.HEAPU8.slice(p, p + size).buffer : null; } finally { D._free(p); } };
  try {
    buffer.Init(new Int8Array(b.buffer, b.byteOffset, b.length), b.length);
    if (!decoder.DecodeBufferToMesh(buffer, mesh).ok()) throw new Error("Broken mesh: Draco");
    const n = mesh.num_points(), faces = mesh.num_faces(); if (n > CAP.corners || faces > CAP.triangles) throw new Error("Broken mesh: too much");
    const get = (id: number, k: number, kind: number, one: number) => { const a = decoder.GetAttributeByUniqueId(mesh, id); return a && a.num_components() === k ? read(n * k * one, (to) => decoder.GetAttributeDataArrayForAllPoints(mesh, a, kind, n * k * one, to)) : null; };
    const pos = get(0, 3, D.DT_FLOAT32, 4), nor = get(1, 3, D.DT_FLOAT32, 4), uv = get(2, 2, D.DT_FLOAT32, 4), tan = get(3, 4, D.DT_UINT8, 1), col = get(4, 4, D.DT_UINT8, 1), idx = read(faces * 12, (to) => decoder.GetTrianglesUInt32Array(mesh, faces * 12, to));
    if (!pos || !idx) throw new Error("Broken mesh: Draco");
    const t = tan && new Uint8Array(tan), c = col && new Uint8Array(col);
    return { pos: new Float32Array(pos), nor: nor ? new Float32Array(nor) : new Float32Array(n * 3), uv: uv ? new Float32Array(uv) : new Float32Array(n * 2), tan: t?.some((x) => x) ? Int8Array.from(t, (x) => x - 127) : null, col: c?.some((x) => x !== 255) ? c : null, idx: new Uint32Array(idx) };
  } finally { D.destroy(mesh); D.destroy(buffer); D.destroy(decoder); }
};
