// The page's side of the helper thread: starts it, brings it the files it asks for, and hands on finished figures.
import type { Look } from "../../look/types";
import { patient } from "../page/wire";
import type { Ref } from "./body";
import type { Clip } from "./clip";
import type { Figure, FromWorker, ToWorker } from "./kinds";

const AT_ONCE = 12, SHIPPED = "avatar/assets/rbxasset/";
/** `gone`: Roblox refused it or doesn't have it, so asking again is no use while the editor is open. */
export type Got = { bytes: ArrayBuffer | null; gone: boolean };
/** A movement and the moment its maker chose for pictures. */
export type Moving = { clip: Clip | null; keyframe?: number; seconds?: number };
export function makeLink(signal: AbortSignal, on: { figure(seq: number, f: Figure): void; failed(seq: number, why: "body" | "item"): void }) {
  let busy = 0, asked = 0; const clips = new Map<number, (m: Moving) => void>(); const queue: (() => void)[] = [];
  /** A few files at a time, first come, first served. */
  const turn = async <T>(run: () => Promise<T>): Promise<T> => { if (busy >= AT_ONCE) await new Promise<void>((ok) => queue.push(ok)); busy++; try { return await run(); } finally { busy--; queue.shift()?.(); } };
  async function load(ref: Ref, format: string): Promise<Got> {
    const none = (s: number): Got => ({ bytes: null, gone: s === 403 || s === 404 || s === 400 || s === 410 });
    try {
      if (typeof ref === "string") { const r = await fetch(chrome.runtime.getURL(SHIPPED + ref), { signal }); return r.ok ? { bytes: await r.arrayBuffer(), gone: false } : none(404); }
      const a = await patient(`https://assetdelivery.roblox.com/v2/asset?id=${ref}`, { signal, ...(format ? { headers: { "roblox-assetformat": format } } : {}) }); if (!a.ok) return none(a.status);
      const to = ((await a.json()) as { locations?: { location?: string }[] }).locations?.[0]?.location; if (!to) return none(404);
      const r = await patient(to, { signal }); return r.ok ? { bytes: await r.arrayBuffer(), gone: false } : none(r.status);
    } catch { return { bytes: null, gone: false }; }
  }
  const w = new Worker(chrome.runtime.getURL("avatar/page/engine-build.js"), { type: "module" }), tell = (m: ToWorker, move: Transferable[] = []) => { if (!signal.aborted) w.postMessage(m, move); };
  signal.addEventListener("abort", () => w.terminate(), { once: true });
  w.onmessage = ({ data: m }: MessageEvent<FromWorker>) => {
    if (signal.aborted) return;
    if (m.is === "figure") on.figure(m.seq, m.figure); else if (m.is === "failed") on.failed(m.seq, m.why); else if (m.is === "clip") { clips.get(m.n)?.(m); clips.delete(m.n); }
    // in Firefox the bytes belong to another world: a copy of our own can be handed on
    else void turn(() => load(m.ref, m.format)).then(({ bytes, gone }) => { const own = bytes && new Uint8Array(new Uint8Array(bytes)).buffer; tell({ do: "file", n: m.n, bytes: own, gone }, own ? [own] : []); });
  };
  return { make: (seq: number, look: Look, exact: boolean, have: string[], aside = false) => tell({ do: "make", seq, aside, look, exact, have }), clip: (ref: number) => new Promise<Moving>((ok) => { clips.set(++asked, ok); tell({ do: "clip", n: asked, ref }); }), load };
}
export type Link = ReturnType<typeof makeLink>;
