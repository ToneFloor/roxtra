// The worker's files: asks the page for each one once, reads it, and keeps what was used last while there is room.
import type { Ref } from "./body";
import { unpacker, type Draco } from "./draco";
import { isPacked, readMesh, type Mesh } from "./mesh";
import { readModel, type Inst } from "./rbxm";

/** Four bytes per dot, colour not multiplied by alpha. */
export type Pixels = { w: number; h: number; data: Uint8ClampedArray };
const ROOM = 96 << 20;
export type Fetch = (ref: Ref, format: string) => Promise<Uint8Array>;
/** Roblox's servers refused the file or don't have it: asking again changes nothing while the editor is open. */
export class Gone extends Error {}

export function makeFiles(fetch: Fetch, draco: () => Promise<Draco>, decode: (b: Uint8Array) => Promise<Pixels>) {
  const kept = new Map<string, { value: Promise<unknown>; size: number }>(); let room = ROOM, D: Promise<Draco> | null = null;
  function keep<T>(key: string, size: (v: T) => number, make: () => Promise<T>): Promise<T> {
    const have = kept.get(key); if (have) { kept.delete(key); kept.set(key, have); return have.value as Promise<T>; }
    const e = { value: make(), size: 0 }; kept.set(key, e);
    e.value.then((v) => { e.size = size(v); room -= e.size; for (const [k, o] of kept) { if (room >= 0) break; if (o !== e && o.size) { kept.delete(k); room += o.size; } } }, (x: unknown) => { if (!(x instanceof Gone)) kept.delete(key); });
    return e.value;
  }
  const bytes = (ref: Ref, format = "") => keep(`b ${ref} ${format}`, (b) => b.length, () => fetch(ref, format));
  const self = {
    bytes,
    model: (ref: Ref, format = ""): Promise<Inst[]> => keep(`m ${ref} ${format}`, () => 64 << 10, async () => readModel(await fetch(ref, format))),
    mesh: (ref: Ref): Promise<Mesh> => keep(`g ${ref}`, (m) => m.pos.length * 12 + m.idx.length * 4, async () => {
      const b = await fetch(ref, "");
      if (isPacked(b)) D ??= draco().catch((e: unknown) => { D = null; throw e; }); // a failed load is tried again with the next packed mesh
      return readMesh(b, isPacked(b) ? unpacker(await D!) : undefined);
    }),
    /** For painting. The bytes stay with the page's own copy of the picture out of it. */
    pixels: (ref: Ref): Promise<Pixels> => keep(`p ${ref}`, (p) => p.data.length, async () => decode(await bytes(ref))),
  };
  return self;
}
export type AllFiles = ReturnType<typeof makeFiles>;
