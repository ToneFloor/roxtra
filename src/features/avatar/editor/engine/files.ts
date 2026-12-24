// The worker's files: asks the page for each one once, reads it, and keeps what was used last while there is room.
import type { Ref } from "./body";
import { readClip } from "./clip";
import { unpacker, type Draco } from "./draco";
import { control } from "./face";
import { isPacked, readMesh, type Mesh } from "./mesh";
import { mold } from "./mold";
import { movement } from "./moves";
import { readModel, type CF, type Inst } from "./rbxm";

/** Four bytes per dot, colour not multiplied by alpha. */
export type Pixels = { w: number; h: number; data: Uint8ClampedArray };
/** What a model weighs in memory for each byte of its file, measured. */
const ROOM = 96 << 20, MODEL = 40, /** So long a file that didn't come counts as lost before it is asked for again: a dragged slider would wait for it every time. */ AGAIN = 5000;
export type Fetch = (ref: Ref, format: string) => Promise<Uint8Array>;
/** Roblox's servers refused the file or don't have it: asking again changes nothing while the editor is open. */
export class Gone extends Error {}
/** They gave no answer: the file may still come. */
export class Silent extends Error {}

export function makeFiles(fetch: Fetch, draco: () => Promise<Draco>, decode: (b: Uint8Array) => Promise<Pixels>, /** hears which item the next work belongs to, 0: none */ now: (id: number) => void = () => {}) {
  const kept = new Map<string, { value: Promise<unknown>; size: number; until: number }>(); let room = ROOM, D: Promise<Draco> | null = null;
  function keep<T>(key: string, size: (v: T) => number, make: () => Promise<T>): Promise<T> {
    const have = kept.get(key); if (have && performance.now() < have.until) { kept.delete(key); kept.set(key, have); return have.value as Promise<T>; }
    const e = { value: make(), size: 0, until: Infinity }; kept.set(key, e);
    e.value.then((v) => { e.size = size(v); room -= e.size; for (const [k, o] of kept) { if (room >= 0) break; if (o !== e && o.size) { kept.delete(k); room += o.size; } } }, (x: unknown) => { if (!(x instanceof Gone)) e.until = performance.now() + AGAIN; });
    return e.value;
  }
  const bytes = (ref: Ref, format = "") => keep(`b ${ref} ${format}`, (b) => b.length, () => fetch(ref, format));
  const self = {
    bytes, now,
    /** Somebody asks again: what counts as lost doesn't any more. */
    retry(): void { for (const [k, e] of kept) if (e.until < Infinity) kept.delete(k); },
    model(ref: Ref, format = "", of = Number(ref) || 0): Promise<Inst[]> { let size = 0; return keep(`m ${ref} ${format}`, () => size, async () => { const b = await fetch(ref, format); size = b.length * MODEL; now(of); return readModel(b); }); },
    mesh: (ref: Ref, of = 0): Promise<Mesh> => keep(`g ${ref}`, (m) => m.pos.length * 12 + m.idx.length * 4, async () => {
      if (typeof ref === "string" && ref.startsWith("mold:")) { const [mesh, at, plain, goal, goalAt, shape, mood] = JSON.parse(ref.slice(5)) as [Ref, CF, Ref, Ref, CF, string, number | false], feel = mood ? movement(mood, (r) => self.model(r)).then((f) => f && readClip(mood, f.roots)).catch(() => null) : null;
        const [a, b, c] = await Promise.all([mesh, plain, goal].map((r) => self.mesh(r, of))), clip = await feel, pull = new Map(clip?.controls.map((n, i) => [n, clip.face[i]!])); now(of); return mold(a!, at, b!, c!, goalAt, shape, (n) => pull.get(control(n)) ?? 0); }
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
/** The files of one figure: each is asked for once, whatever became of it, and stays at hand until the figure is done. A figure that is `over` hears nothing any more, so all its work ends there. `missed` hears why one didn't come. */
export function forOne<K extends AllFiles>(files: K, over: () => boolean, missed: (why: unknown) => void): K {
  const all = new Map<string, Promise<unknown>>(), one = <T>(key: string, get: () => Promise<T>): Promise<T> => { let p = all.get(key) as Promise<T> | undefined; if (!p) { all.set(key, p = get().finally(() => over() ? new Promise(() => {}) : undefined)); p.catch(missed); } return p; };
  return { ...files, model: (r, form = "", of) => one(`m ${r} ${form}`, () => files.model(r, form, of)), mesh: (r, of) => one(`g ${r}`, () => files.mesh(r, of)), pixels: (r) => one(`p ${r}`, () => files.pixels(r)) };
}
