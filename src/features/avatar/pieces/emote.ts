// Plays an emote on a grey body: the frames of Roblox's own animated thumbnail, drawn on a small canvas. For cards and item pages.
import { isDrawing } from "../../../core/again";
import { FPS, prepare, renderer, stride, type Clip } from "../look/emoteclip";
import { hashUrl } from "../viewer/model.shared";

const cache = new Map<number, Clip>(), /** as long as the 3D view turns by itself */ REST_MS = 20_000;
type Json = Record<string, unknown> | null;
async function read(url: string, signal: AbortSignal, limit: number): Promise<Json> {
  signal = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
  const res = await fetch(url, { signal, credentials: "omit", redirect: "error" });
  if (res.status === 429 || res.status >= 500) throw res;
  if (!res.ok || !res.body) return null;
  const reader = res.body.getReader(), decoder = new TextDecoder();
  let text = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) return JSON.parse(text + decoder.decode()) as Json;
    limit -= value.byteLength;
    if (limit < 0) { await reader.cancel(); return null; }
    text += decoder.decode(value, { stream: true });
  }
}

async function load(id: number, signal: AbortSignal): Promise<Clip | null> {
  const cached = cache.get(id);
  if (cached) return cached;
  const meta = await read(`https://thumbnails.roblox.com/v1/asset-thumbnail-animated?assetId=${id}`, signal, 8192);
  if (!signal.aborted && isDrawing(meta?.["state"])) throw new Error("Not drawn yet");
  if (signal.aborted || meta?.["targetId"] !== id || meta["state"] !== "Completed" || typeof meta["imageUrl"] !== "string") return null;
  const data = await read(hashUrl(meta["imageUrl"]), signal, 4 * 1024 * 1024);
  if (signal.aborted) return null;
  const clip = prepare(data?.["frames"]);
  if (clip) {
    if (cache.size >= 4) cache.delete(cache.keys().next().value!);
    cache.set(id, clip);
  }
  return clip;
}

export async function play(host: HTMLElement, assetId: number, signal: AbortSignal, still = false): Promise<boolean> {
  if (!Number.isSafeInteger(assetId) || assetId <= 0 || signal.aborted || !host.isConnected) return false;
  let clip: Clip | null;
  try { clip = await load(assetId, signal); }
  catch (error) {
    if (signal.aborted) return false;
    throw error; // no answer is not "this emote has no preview"
  }
  if (!clip || signal.aborted || !host.isConnected) return false;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(420, Math.ceil(host.clientWidth * 2));
  canvas.style.cssText = "display:block;width:100%;height:100%;object-fit:contain;pointer-events:none";
  canvas.setAttribute("aria-hidden", "true");
  const ctx = canvas.getContext("2d");
  if (!canvas.width || !ctx) return false;
  const draw = renderer(ctx, clip);
  draw(0);
  host.append(canvas);
  const count = clip.poses.length / stride;
  let handle = 0, last = 0, at = 0, was = performance.now(), until = REST_MS, seen = true, pointed = false;
  const io = new IntersectionObserver((l) => { seen = !!l.at(-1)?.isIntersecting; go(); });
  const stop = () => {
    signal.removeEventListener("abort", stop);
    cancelAnimationFrame(handle); io.disconnect();
    canvas.remove();
  };
  const tick = (now: number) => {
    handle = 0;
    if (signal.aborted || !canvas.isConnected) return stop();
    at += Math.min(100, Math.max(0, now - was)); was = now; // after a rest it goes on where it was
    const index = Math.floor(at * FPS / 1000) % count;
    if (index !== last) { draw(index); last = index; }
    go();
  };
  const go = () => { if (!handle && seen && (pointed || at < until)) handle = requestAnimationFrame(tick); };
  signal.addEventListener("abort", stop, { once: true });
  if (still) return true; // less motion: the first pose
  io.observe(canvas);
  host.addEventListener("pointerenter", () => { pointed = true; go(); }, { signal });
  host.addEventListener("pointerleave", () => { pointed = false; until = at + REST_MS; }, { signal });
  go();
  return true;
}
