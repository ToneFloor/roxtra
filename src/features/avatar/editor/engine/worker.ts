// The helper thread: reads files, fits and paints. It has no network of its own; the page hands it every file.
import type { Fetch, Pixels } from "./files";
import { readClip, type Clip } from "./clip";
import { Gone, makeFiles } from "./files";
import { movement } from "./moves";
import type { Draco } from "./draco";
import type { FromWorker, ToWorker } from "./kinds";
import { makeFigure } from "./look";

type Scope = { onmessage: ((e: MessageEvent<ToWorker>) => void) | null; postMessage(m: FromWorker, move?: Transferable[]): void };
const self_ = self as unknown as Scope, MOST = 1024, /** clothes are painted from a picture of this size at most */ PAINT = 2048, waiting = new Map<number, { ok(b: Uint8Array): void; no(e: Error): void }>(); let count = 0, newest = 0;

const fetch_: Fetch = (ref, format) => new Promise((ok, no) => { const n = ++count; waiting.set(n, { ok, no }); self_.postMessage({ is: "need", n, ref, format }); });
const unpremultiplied: ImageBitmapOptions = { premultiplyAlpha: "none", colorSpaceConversion: "none" };
async function decode(b: Uint8Array): Promise<Pixels> {
  const p = await createImageBitmap(new Blob([b as Uint8Array<ArrayBuffer>]), unpremultiplied), k = Math.min(1, PAINT / Math.max(p.width, p.height)), w = Math.max(1, Math.round(p.width * k)), h = Math.max(1, Math.round(p.height * k)), c = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true })!; c.drawImage(p, 0, 0, w, h); p.close();
  const d = c.getImageData(0, 0, c.canvas.width, c.canvas.height); return { w: d.width, h: d.height, data: d.data };
}
const draco = async (): Promise<Draco> => ((await import(/* @vite-ignore */ new URL("./draco.js", import.meta.url).href)) as { default(o: object): Promise<Draco> }).default({});
let at = 0; /** Says which item the work belongs to, so the page knows whom to leave out when it never ends. */ const now = (id: number): void => { if (id !== at) self_.postMessage({ is: "at", id: at = id }); };
const files = makeFiles(fetch_, draco, decode, now);
const kit = { ...files, async picture(ref: number | string, raw: boolean) {
  const b = new Blob([await files.bytes(ref) as Uint8Array<ArrayBuffer>]), how: ImageBitmapOptions = { premultiplyAlpha: raw ? "none" : "premultiply", colorSpaceConversion: "none" }; let p = await createImageBitmap(b, how);
  const k = MOST / Math.max(p.width, p.height); if (k < 1) { const w = Math.max(1, Math.round(p.width * k)), h = Math.max(1, Math.round(p.height * k)); p.close(); p = await createImageBitmap(b, { ...how, resizeWidth: w, resizeHeight: h, resizeQuality: "high" }); }
  return { bitmap: p, w: p.width, h: p.height };
} };

self_.onmessage = async ({ data: m }) => {
  if (m.do === "ping") { self_.postMessage({ is: "here" }); return; }
  if (m.do === "file") { const w = waiting.get(m.n); waiting.delete(m.n); if (m.bytes) w?.ok(new Uint8Array(m.bytes)); else w?.no(m.gone ? new Gone("no such file") : new Error("no answer")); return; }
  if (m.do === "clip") {
    let clip: Clip | null = null, at = {}; try { const f = await movement(m.ref, (id) => files.model(id, "", m.ref)); if (f) { const { roots, ...when } = f; clip = readClip(m.ref, roots); at = when; } } catch (e) { if (!(e instanceof Gone)) console.warn(`Animation ${m.ref}:`, e); } // one that Roblox took away is nothing new
    self_.postMessage({ is: "clip", n: m.n, clip, ...at }, clip ? [clip.table.buffer, clip.face.buffer] : []); return;
  }
  if (!m.aside) newest = m.seq; const late = () => !m.aside && m.seq !== newest;
  try {
    const figure = await makeFigure(m.look, m.bg, kit, new Set(m.have), m.exact, m.who); if (late()) return;
    // what was made for this figure moves over; what comes from a file stays here for the next one
    const move: Transferable[] = figure.images.flatMap((i) => i.bitmap ?? i.data?.buffer ?? []); for (const g of figure.geos) if (g.joint) move.push(g.pos.buffer, g.nor.buffer, g.uv.buffer, g.idx.buffer, g.joint.buffer, g.weight!.buffer, ...(g.area ? [g.area.buffer] : []), ...(g.tan ? [g.tan.buffer] : []));
    self_.postMessage({ is: "figure", seq: m.seq, figure }, move);
  } catch (e) { console.error(e); if (!late()) self_.postMessage({ is: "failed", seq: m.seq, why: "body" }); }
};
