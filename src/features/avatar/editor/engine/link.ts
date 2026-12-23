// The page's side of the helper thread: starts it, brings it the files it asks for, hands on finished figures, and replaces it when it dies or gets stuck.
import type { Look } from "../../look/types";
import { patient } from "../page/wire";
import type { Ref } from "./body";
import type { Clip } from "./clip";
import type { Figure, FromWorker, ToWorker } from "./kinds";

const AT_ONCE = 12, SHIPPED = "avatar/assets/rbxasset/", FILE_MS = 30_000;
/** A thread that left "are you there?" unanswered for so many seconds of one figure is stuck. While it waits for files it answers. The slowest real figure needs about 3. */
const STUCK = 20, TRIES = 3;
/** `gone`: Roblox refused it or doesn't have it, so asking again is no use while the editor is open. */
export type Got = { bytes: ArrayBuffer | null; gone: boolean };
/** A movement and the moment its maker chose for pictures. */
export type Moving = { clip: Clip | null; keyframe?: number; seconds?: number };
/** What is being made, the items it goes without because the thread broke on them, and whether it goes without all of them. */
type Job = { m: Extract<ToWorker, { do: "make" }>; lost: number[]; bare: boolean };
export function makeLink(signal: AbortSignal, on: { /** `bare`: one of the items broke the thread and nobody knows which, so it has none */ figure(seq: number, f: Figure, bare: boolean): void; failed(seq: number, why: "body" | "item"): void }) {
  let busy = 0, asked = 0; const jobs = new Map<number, Job>(), clips = new Map<number, { ref: number; twice: boolean; ok(m: Moving): void }>(), pictures = new Map<Ref, Promise<ImageBitmap | null>>(); const queue: (() => void)[] = [];
  /** A few files at a time, first come, first served. */
  const turn = async <T>(run: () => Promise<T>): Promise<T> => { if (busy >= AT_ONCE) await new Promise<void>((ok) => queue.push(ok)); busy++; try { return await run(); } finally { busy--; queue.shift()?.(); } };
  /** A file that takes too long counts as not loaded, and the next one gets its turn. */
  async function load(ref: Ref, format: string): Promise<Got> {
    const late = new AbortController(), t = setTimeout(() => late.abort(), FILE_MS), end = AbortSignal.any([signal, late.signal]);
    try { return await Promise.race([get(ref, format, end), new Promise<Got>((ok) => { end.addEventListener("abort", () => ok({ bytes: null, gone: false })); })]); } finally { clearTimeout(t); }
  }
  async function get(ref: Ref, format: string, signal: AbortSignal): Promise<Got> {
    const none = (s: number): Got => ({ bytes: null, gone: s === 403 || s === 404 || s === 400 || s === 410 });
    try {
      if (typeof ref === "string") { const r = await fetch(chrome.runtime.getURL(SHIPPED + ref), { signal }); return r.ok ? { bytes: await r.arrayBuffer(), gone: false } : none(404); }
      const a = await patient(`https://assetdelivery.roblox.com/v2/asset?id=${ref}`, { signal, ...(format ? { headers: { "roblox-assetformat": format } } : {}) }); if (!a.ok) return none(a.status);
      const to = ((await a.json()) as { locations?: { location?: string }[] }).locations?.[0]?.location; if (!to) return none(404);
      const r = await patient(to, { signal }); return r.ok ? { bytes: await r.arrayBuffer(), gone: false } : none(r.status);
    } catch { return { bytes: null, gone: false }; }
  }
  /** A picture for effects and the background, multiplied by alpha. Once asked for, it stays. */
  const picture = (ref: Ref): Promise<ImageBitmap | null> => {
    const have = pictures.get(ref); if (have) return have;
    const p = turn(() => load(ref, "")).then(({ bytes }) => bytes && createImageBitmap(new Blob([bytes]), { premultiplyAlpha: "premultiply", colorSpaceConversion: "none" })).catch(() => null); pictures.set(ref, p); void p.then((b) => { if (!b) pictures.delete(ref); }); return p;
  };
  // ── the thread ──
  let w: Worker | null = null, at = 0, quiet = false, stuck = 0, watch = 0; /** every item and movement it was asked for */ const sent = new Set<number>();
  const post = (m: ToWorker, move: Transferable[] = []): void => { if (signal.aborted) return; (w ?? start()).postMessage(m, move); watch ||= setInterval(look, 1000); };
  /** Every second while something is being made. */
  function look(): void {
    if (signal.aborted || !jobs.size && !clips.size) { clearInterval(watch); watch = 0; } else if (!quiet) { quiet = true; post({ do: "ping" }); } else if (++stuck >= STUCK) again();
  }
  function start(): Worker {
    const mine = w = new Worker(chrome.runtime.getURL("avatar/page/engine-build.js"), { type: "module" }); at = stuck = 0; quiet = false;
    mine.onerror = () => { if (mine === w && !signal.aborted) again(); };
    mine.onmessage = ({ data: m }: MessageEvent<FromWorker>) => {
      if (signal.aborted || mine !== w) return;
      if (m.is === "here") quiet = false; else if (m.is === "at") at = m.id;
      else if (m.is === "figure") { const j = jobs.get(m.seq); jobs.delete(m.seq); stuck = 0; if (j) on.figure(m.seq, { ...m.figure, lost: [...j.lost, ...m.figure.lost] }, j.bare); else for (const i of m.figure.images) i.bitmap?.close(); }
      else if (m.is === "failed") { const j = jobs.get(m.seq); if (j) without([j], at); }
      else if (m.is === "clip") { const c = clips.get(m.n); clips.delete(m.n); stuck = 0; c?.ok(m); }
      // in Firefox the bytes belong to another world: a copy of our own can be handed on
      else void turn(() => load(m.ref, m.format)).then(({ bytes, gone }) => { if (mine !== w) return; const own = bytes && new Uint8Array(new Uint8Array(bytes)).buffer; post({ do: "file", n: m.n, bytes: own, gone }, own ? [own] : []); });
    };
    return mine;
  }
  /** The thread died or is stuck: a new one goes on without the item it was busy with. */
  function again(): void {
    const bad = at; w?.terminate(); w = null; without([...jobs.values()], bad);
    for (const [n, c] of clips) if (c.ref === bad || c.twice) { clips.delete(n); c.ok({ clip: null }); } else { c.twice = true; post({ do: "clip", n, ref: c.ref }); }
  }
  /** Asks for these figures once more. When it was busy with nothing we know, any of the items can be to blame: then they come without all of them. */
  function without(all: Job[], bad: number): void {
    const has = ({ m }: Job) => m.bg === bad || m.look.assets.some((a) => a.id === bad);
    for (const j of all) {
      const { m } = j;
      if (has(j) && j.lost.length < TRIES) { j.lost.push(bad); j.m = { ...m, bg: m.bg === bad ? null : m.bg, look: { ...m.look, assets: m.look.assets.filter((a) => a.id !== bad) } }; }
      else if (has(j) || !sent.has(bad)) { if (j.bare) { jobs.delete(m.seq); on.failed(m.seq, "body"); continue; } j.bare = true; j.m = { ...m, bg: null, look: { ...m.look, assets: [] } }; }
      post(j.m);
    }
  }
  start(); signal.addEventListener("abort", () => { w?.terminate(); clearInterval(watch); }, { once: true });
  return {
    make(seq: number, look: Look, bg: number | null, exact: boolean, have: string[], who = 0, aside = false): void {
      if (!aside) for (const [n, j] of jobs) if (!j.m.aside) jobs.delete(n); // the thread drops the older one too
      for (const a of look.assets) sent.add(a.id); if (bg) sent.add(bg);
      const j: Job = { m: { do: "make", seq, aside, look, bg, exact, have, who }, lost: [], bare: false }; jobs.set(seq, j); post(j.m);
    },
    clip: (ref: number) => new Promise<Moving>((ok) => { sent.add(ref); clips.set(++asked, { ref, twice: false, ok }); post({ do: "clip", n: asked, ref }); }), load, picture,
  };
}
export type Link = ReturnType<typeof makeLink>;
