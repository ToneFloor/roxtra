// The worker's files: asks the page for each one once, reads it, and keeps what was used last while there is room.
import type { Ref } from "./body";
import { unpacker, type Draco } from "./draco";
import { isPacked, readMesh, type Mesh } from "./mesh";
import { mold } from "./mold";
import { readModel, type CF, type Inst } from "./rbxm";

/** Four bytes per dot, colour not multiplied by alpha. */
export type Pixels = { w: number; h: number; data: Uint8ClampedArray };
/** What a model weighs in memory for each byte of its file, measured. */
const ROOM = 96 << 20, MODEL = 40;
export type Fetch = (ref: Ref, format: string) => Promise<Uint8Array>;
/** Roblox's servers refused the file or don't have it: asking again changes nothing while the editor is open. */
export class Gone extends Error {}

export function makeFiles(fetch: Fetch, draco: () => Promise<Draco>, decode: (b: Uint8Array) => Promise<Pixels>, /** hears which item the next work belongs to, 0: none */ now: (id: number) => void = () => {}) {
  const kept = new Map<string, { value: Promise<unknown>; size: number }>(); let room = ROOM, D: Promise<Draco> | null = null;
  function keep<T>(key: string, size: (v: T) => number, make: () => Promise<T>): Promise<T> {
    const have = kept.get(key); if (have) { kept.delete(key); kept.set(key, have); return have.value as Promise<T>; }
    const e = { value: make(), size: 0 }; kept.set(key, e);
    e.value.then((v) => { e.size = size(v); room -= e.size; for (const [k, o] of kept) { if (room >= 0) break; if (o !== e && o.size) { kept.delete(k); room += o.size; } } }, (x: unknown) => { if (!(x instanceof Gone)) kept.delete(key); });
    return e.value;
  }
  const bytes = (ref: Ref, format = "") => keep(`b ${ref} ${format}`, (b) => b.length, () => fetch(ref, format));
  const self = {
    bytes, now,
    model(ref: Ref, format = "", of = Number(ref) || 0): Promise<Inst[]> { let size = 0; return keep(`m ${ref} ${format}`, () => size, async () => { const b = await fetch(ref, format); size = b.length * MODEL; now(of); return readModel(b); }); },
    mesh: (ref: Ref, of = 0): Promise<Mesh> => keep(`g ${ref}`, (m) => m.pos.length * 12 + m.idx.length * 4, async () => {
      if (typeof ref === "string" && ref.startsWith("mold:")) { const [mesh, at, own, ownAt, goal, goalAt] = JSON.parse(ref.slice(5)) as [Ref, CF, Ref, CF, Ref, CF], [a, b, c] = await Promise.all([mesh, own, goal].map((r) => self.mesh(r, of))); now(of); return mold(a!, at, [b!, ownAt], [c!, goalAt]); }
      const b = await fetch(ref, "");
      if (isPacked(b)) D ??= draco().catch((e: unknown) => { D = null; throw e; }); // a failed load is tried again with the next packed mesh
      const un = isPacked(b) ? unpacker(await D!) : undefined; now(of); return readMesh(b, un);
    }),
    /** For painting. The bytes stay with the page's own copy of the picture out of it. */
    pixels: (ref: Ref): Promise<Pixels> => keep(`p ${ref}`, (p) => p.data.length, async () => decode(await bytes(ref))),
  };
  return self;
}
export type AllFiles = ReturnType<typeof makeFiles>;
