// The helper thread: reads files, fits and paints. It has no network of its own; the page hands it every file.
import type { Fetch, Pixels } from "./files";
import { readClip } from "./clip";
import { Gone, makeFiles, Silent } from "./files";
import { movement } from "./moves";
import type { Draco } from "./draco";
import type { FromWorker, Img, ToWorker } from "./kinds";
import { makeFigure, type Kit, type Way } from "./look";
import type { V3 } from "./math";
import type { Moving } from "./link";
import type { Ref } from "./body";

type Scope = { onmessage: ((e: MessageEvent<ToWorker>) => void) | null; postMessage(m: FromWorker, move?: Transferable[]): void };
const self_ = self as unknown as Scope, MOST = 1024, /** clothes are painted from a picture of this size at most */ PAINT = 2048, waiting = new Map<number, { ok(b: Uint8Array): void; no(e: Error): void }>(); let count = 0;

const fetch_: Fetch = (ref, format) => new Promise((ok, no) => { const n = ++count; waiting.set(n, { ok, no }); self_.postMessage({ is: "need", n, ref, format }); });
const unpremultiplied: ImageBitmapOptions = { premultiplyAlpha: "none", colorSpaceConversion: "none" };
async function decode(b: Uint8Array): Promise<Pixels> {
  const p = await createImageBitmap(new Blob([b as Uint8Array<ArrayBuffer>]), unpremultiplied), k = Math.min(1, PAINT / Math.max(p.width, p.height)), w = Math.max(1, Math.round(p.width * k)), h = Math.max(1, Math.round(p.height * k)), c = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true })!; c.drawImage(p, 0, 0, w, h); p.close();
  const d = c.getImageData(0, 0, c.canvas.width, c.canvas.height); return { w: d.width, h: d.height, data: d.data };
}
const draco = async (): Promise<Draco> => ((await import(/* @vite-ignore */ new URL("./draco.js", import.meta.url).href)) as { default(o: object): Promise<Draco> }).default({});
let at = 0; /** Says which item the work belongs to, so the page knows whom to leave out when it never ends. */ const now = (id: number): void => { if (id !== at) self_.postMessage({ is: "at", id: at = id }); };
const files = makeFiles(fetch_, draco, decode, now);
/** An emote or a movement as a table, and the moment its maker chose for pictures. `of`: the item it is from. */
async function clip(ref: number, of = ref): Promise<Moving> {
  try { const f = await movement(ref, (id) => files.model(id, "", of)); if (!f) return { clip: null }; const { roots, ...when } = f; now(of); return { clip: readClip(ref, roots), ...when }; } catch (e) { if (!(e instanceof Gone)) console.warn(`Animation ${ref}:`, e); return { clip: null }; } // one that Roblox took away is nothing new
}
function mean(p: ImageBitmap): V3 {
  const c = new OffscreenCanvas(8, 8).getContext("2d", { willReadFrequently: true })!; c.imageSmoothingQuality = "high"; c.drawImage(p, 0, 0, 8, 8);
  const d = c.getImageData(0, 0, 8, 8).data, sum: V3 = [0, 0, 0]; for (let i = 0; i < d.length; i++) if (i % 4 < 3) sum[i % 4]! += d[i]! / 255 / 64; return sum;
}
async function open(ref: Ref, way: Way): Promise<Omit<Img, "key">> {
  const b = new Blob([await files.bytes(ref) as Uint8Array<ArrayBuffer>]), how: ImageBitmapOptions = { premultiplyAlpha: way === " raw" ? "none" : "premultiply", colorSpaceConversion: "none" }; let p = await createImageBitmap(b, how);
  const k = way === " whole" || way === " back" ? 1 : MOST / Math.max(p.width, p.height); if (k < 1) { const w = Math.max(1, Math.round(p.width * k)), h = Math.max(1, Math.round(p.height * k)); p.close(); p = await createImageBitmap(b, { ...how, resizeWidth: w, resizeHeight: h, resizeQuality: "high" }); }
  return { bitmap: p, w: p.width, h: p.height, ...(way === " back" ? { mean: mean(p) } : {}) };
}
/** Pictures opened early. The first figure that uses one takes it along. */
const early = new Map<string, Promise<Omit<Img, "key">>>();
const kit: Kit = { ...files, clip: async (id, of) => (await clip(id, of || id)).clip,
  soon(ref, way) { const k = `${ref}${way}`; if (early.has(k)) return; const p = open(ref, way); p.catch(() => { /* whoever uses it hears it */ }); early.set(k, p); },
  picture(ref, way) { const k = `${ref}${way}`, p = early.get(k) ?? open(ref, way); early.delete(k); return p; },
};

/** A look on its way. `step` 0: it waits for files, 1: its long work may begin, 2: it is done. */
type Run = { seq: number; aside: boolean; step: number; over: boolean };
/** The oldest first. While a slider is dragged at most three are here: the oldest, so something is shown, the newest, and the next one. */
const runs: Run[] = []; let gave = 0;
const leave = (r: Run): void => { runs.splice(runs.indexOf(r), 1); if (runs.length) return; for (const p of early.values()) void p.then((i) => i.bitmap?.close(), () => { /* nobody wanted it */ }); early.clear(); };
const drop = (r: Run): void => { r.over = true; leave(r); self_.postMessage({ is: "dropped", seq: r.seq }); };

self_.onmessage = async ({ data: m }) => {
  if (m.do === "ping") { self_.postMessage({ is: "here" }); return; }
  if (m.do === "retry") { files.retry(); return; }
  if (m.do === "file") { const w = waiting.get(m.n); waiting.delete(m.n); if (m.bytes) w?.ok(new Uint8Array(m.bytes)); else w?.no(m.gone ? new Gone("no such file") : new Silent("no answer")); return; }
  if (m.do === "clip") { const at = await clip(m.ref); self_.postMessage({ is: "clip", n: m.n, ...at }, at.clip ? [at.clip.table.buffer, at.clip.face.buffer] : []); return; }
  const r: Run = { seq: m.seq, aside: m.aside, step: 0, over: false }, others = () => m.aside ? [] : runs.filter((x) => !x.aside && x !== r); runs.push(r);
  /** First hears the looks that came while the thread was busy. Of those that got as far as this one only the newest goes on; but after three that gave way in a row before their long work the next one does it, or a slow computer would show nothing during a drag. */
  const meet = async (step: number): Promise<void> => {
    r.step = step; for (let turns = step === 1 ? 2 : 1; turns; turns--) await new Promise((ok) => { setTimeout(ok); }); // the second one: a newer look that has all its files gets this far in it
    if (!r.over && others().some((x) => x.seq > r.seq && x.step >= step) && (step !== 1 || ++gave < 4)) drop(r); if (r.over) await new Promise(() => {}); if (step === 1) gave = 0;
  };
  await meet(0); others().slice(1).forEach(drop);
  try {
    const figure = await makeFigure(m.look, m.bg, kit, new Set(m.have), m.exact, m.who, { over: () => r.over, begin: () => meet(1) }, m.move);
    await meet(2); for (const x of others()) if (x.seq < r.seq) drop(x); leave(r);
    // what was made for this figure moves over; what comes from a file stays here for the next one
    const move: Transferable[] = [...figure.images.flatMap((i) => i.bitmap ?? i.data?.buffer ?? []), ...figure.clips.flatMap((c) => [c.table.buffer, c.face.buffer])]; for (const g of figure.geos) if (g.joint) move.push(g.pos.buffer, g.nor.buffer, g.uv.buffer, g.idx.buffer, g.joint.buffer, g.weight!.buffer, ...(g.area ? [g.area.buffer] : []), ...(g.tan ? [g.tan.buffer] : []));
    self_.postMessage({ is: "figure", seq: m.seq, figure }, move);
  } catch (e) { if (r.over) return; leave(r); console.error(e); self_.postMessage({ is: "failed", seq: m.seq }); }
};
