// The page's side of the helper thread: starts it, brings it the files it asks for, hands on finished figures, and replaces it when it dies or gets stuck.
import type { Look } from "../../look/types";
import { patient } from "../page/wire";
import type { Ref } from "./body";
import type { Clip } from "./clip";
import type { Figure, FromWorker, ToWorker } from "./kinds";

const /** as many as one connection takes */ AT_ONCE = 100, SHIPPED = "avatar/assets/rbxasset/", /** So long nothing may come of a file. A slow one that keeps coming goes on. */ FILE_MS = 30_000, /** movements that stay at hand */ CLIPS = 24, /** So long one that couldn't be had isn't asked for again. */ AGAIN = 5000;
/** A thread that left "are you there?" unanswered for so many seconds of one figure is stuck. While it waits for files it answers. The slowest real figure needs about 3. */
const STUCK = 20, TRIES = 3;
/** `gone`: Roblox refused it or doesn't have it, so asking again is no use while the editor is open. */
export type Got = { bytes: ArrayBuffer | null; gone: boolean };
/** A movement and the moment its maker chose for pictures. */
export type Moving = { clip: Clip | null; keyframe?: number; seconds?: number };
/** What became of a look. `late`: a newer one was quicker. `bare`: one of the items broke the thread and nobody knows which, so it has none. */
export type Made = { f: Figure | null; late: boolean; bare: boolean };
/** What is being made, the items it goes without because the thread broke on them, whether it was sent once more as it is, and whether it goes without all items. */
type Job = { m: Extract<ToWorker, { do: "make" }>; ok(m: Made): void; lost: number[]; twice: boolean; bare: boolean };
export function makeLink(signal: AbortSignal) {
  let busy = 0, asked = 0, sent = 0; const jobs = new Map<number, Job>(), asks = new Map<number, { ref: number; twice: boolean; ok(m: Moving): void }>(), clips = new Map<number, Promise<Moving>>(), queue: (() => void)[] = [];
  /** A few files at a time, first come, first served. */
  const turn = async <T>(run: () => Promise<T>): Promise<T> => { if (busy >= AT_ONCE) await new Promise<void>((ok) => queue.push(ok)); busy++; try { return await run(); } finally { busy--; queue.shift()?.(); } };
  /** A file that stands still counts as not loaded, and the next one gets its turn. */
  async function load(ref: Ref, format: string): Promise<Got> {
    const late = new AbortController(), end = AbortSignal.any([signal, late.signal]); let t = 0;
    const alive = () => { clearTimeout(t); t = setTimeout(() => late.abort(), FILE_MS); }; alive();
    try { return await Promise.race([get(ref, format, end, alive), new Promise<Got>((ok) => { end.addEventListener("abort", () => ok({ bytes: null, gone: false })); })]); } finally { clearTimeout(t); }
  }
  async function get(ref: Ref, format: string, signal: AbortSignal, alive: () => void): Promise<Got> {
    const none = (s: number): Got => ({ bytes: null, gone: s === 403 || s === 404 || s === 400 || s === 410 });
    try {
      if (typeof ref === "string") { const r = await fetch(chrome.runtime.getURL(SHIPPED + ref), { signal }); return r.ok ? { bytes: await r.arrayBuffer(), gone: false } : none(404); }
      const a = await patient(`https://assetdelivery.roblox.com/v2/asset?id=${ref}`, { signal, ...(format ? { headers: { "roblox-assetformat": format } } : {}) }); if (!a.ok) return none(a.status);
      const to = ((await a.json()) as { locations?: { location?: string }[] }).locations?.[0]?.location; if (!to) return none(404);
      alive(); const r = await patient(to, { signal }); if (!r.ok) return none(r.status);
      const parts: BlobPart[] = [], from = r.body?.getReader(); for (let x; from && !(x = await from.read()).done;) { alive(); parts.push(x.value); }
      return { bytes: await new Blob(parts).arrayBuffer(), gone: false };
    } catch { return { bytes: null, gone: false }; }
  }
  // ── movements ──
  /** The newest of them, whether the page asked or a figure brought them. */
  const keep = (id: number, p: Promise<Moving>): Promise<Moving> => { clips.delete(id); clips.set(id, p); if (clips.size > CLIPS) clips.delete(clips.keys().next().value!); return p; };
  function clip(ref: number): Promise<Moving> {
    const have = clips.get(ref); if (have) return keep(ref, have); const p = new Promise<Moving>((ok) => { asks.set(++asked, { ref, twice: false, ok }); post({ do: "clip", n: asked, ref }); });
    void p.then((m) => { if (!m.clip) setTimeout(() => { if (clips.get(ref) === p) clips.delete(ref); }, AGAIN); }); return keep(ref, p);
  }
  // ── the thread ──
  let w: Worker | null = null, at = 0, quiet = false, stuck = 0, watch = 0;
  const post = (m: ToWorker, move: Transferable[] = []): void => { if (signal.aborted) return; (w ?? start()).postMessage(m, move); watch ||= setInterval(look, 1000); };
  const done = (j: Job, m: Partial<Made> = {}): void => { jobs.delete(j.m.seq); j.ok({ f: null, late: false, bare: j.bare, ...m }); };
  /** Every second while something is being made. */
  function look(): void {
    if (signal.aborted || !jobs.size && !asks.size) { clearInterval(watch); watch = 0; } else if (!quiet) { quiet = true; post({ do: "ping" }); } else if (++stuck >= STUCK) again();
  }
  function start(): Worker {
    const mine = w = new Worker(chrome.runtime.getURL("avatar/page/engine-build.js"), { type: "module" }); at = stuck = 0; quiet = false;
    mine.onerror = () => { if (mine === w && !signal.aborted) again(); };
    mine.onmessage = ({ data: m }: MessageEvent<FromWorker>) => {
      if (signal.aborted || mine !== w) return;
      if (m.is === "here") quiet = false; else if (m.is === "at") at = m.id;
      else if (m.is === "figure") { const j = jobs.get(m.seq)!; stuck = 0; for (const c of m.figure.clips) keep(c.id, clips.get(c.id) ?? Promise.resolve({ clip: c })); done(j, { f: { ...m.figure, lost: [...j.lost, ...m.figure.lost] } }); }
      else if (m.is === "dropped") done(jobs.get(m.seq)!, { late: true }); else if (m.is === "failed") without([jobs.get(m.seq)!], at);
      else if (m.is === "clip") { const c = asks.get(m.n); asks.delete(m.n); stuck = 0; c?.ok(m); }
      // in Firefox the bytes belong to another world: a copy of our own can be handed on
      else void turn(() => load(m.ref, m.format)).then(({ bytes, gone }) => { if (mine !== w) return; const own = bytes && new Uint8Array(new Uint8Array(bytes)).buffer; post({ do: "file", n: m.n, bytes: own, gone }, own ? [own] : []); });
    };
    return mine;
  }
  /** The thread died or is stuck: a new one goes on without the item it was busy with, and only with the newest look and the small pictures. */
  function again(): void {
    const bad = at, last = [...jobs.values()].filter((j) => !j.m.aside).at(-1); w?.terminate(); w = null; without([...jobs.values()].filter((j) => j.m.aside || j === last), bad);
    for (const j of jobs.values()) if (!j.m.aside && j !== last) done(j, { late: true });
    for (const [n, c] of asks) if (c.ref === bad || c.twice) { asks.delete(n); c.ok({ clip: null }); } else { c.twice = true; post({ do: "clip", n, ref: c.ref }); }
  }
  /** Sends these looks once more: without the item to blame, once as they are when that one belongs to somebody else, and without any items when nobody knows it. Then it is an error, so this always ends. */
  function without(these: Job[], bad: number): void {
    const has = ({ m }: Job) => m.bg === bad || m.look.assets.some((a) => a.id === bad), known = [...jobs.values()].some(has) || [...asks.values()].some((c) => c.ref === bad);
    for (const j of these) {
      const { m } = j, mine = has(j);
      if (mine && j.lost.length < TRIES) { j.lost.push(bad); j.m = { ...m, bg: m.bg === bad ? null : m.bg, look: { ...m.look, assets: m.look.assets.filter((a) => a.id !== bad) } }; }
      else if (known && !mine && !j.twice) j.twice = true;
      else if (!j.bare) { j.bare = true; j.m = { ...m, bg: null, look: { ...m.look, assets: [] } }; } else { done(j); continue; }
      post(j.m);
    }
  }
  start(); signal.addEventListener("abort", () => { w?.terminate(); clearInterval(watch); for (const j of jobs.values()) done(j, { late: true }); }, { once: true });
  return {
    /** `have`: the keys of what the page has already. `aside`: a small picture. `move`: the movement it will start with. */
    make: (look: Look, bg: number | null, exact: boolean, have: string[], who = 0, aside = false, move: string | null = "idle") => new Promise<Made>((ok) => {
      const seq = ++sent, m: Job["m"] = { do: "make", seq, aside, look, bg, exact, have: [...have, ...[...clips.keys()].map((id) => `clip ${id}`)], who, move }; jobs.set(seq, { m, ok, lost: [], twice: false, bare: false }); post(m);
    }),
    clip, load, /** The next look asks for the lost files again, however short ago that was. */ retry() { post({ do: "retry" }); },
  };
}
export type Link = ReturnType<typeof makeLink>;
