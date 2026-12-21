import type { Done, SetReduced } from "../api";

export const MS = { fast: 120, base: 180, slow: 240, long: 320 } as const;
/** enter: fast start, soft landing. exit: leaves quickly. move: anything already on screen. */
export const EASE = { enter: "cubic-bezier(.16,1,.3,1)", exit: "cubic-bezier(.4,0,1,1)", move: "cubic-bezier(.2,0,0,1)" } as const;

/** x and y in px, sx and sy are scale, o is opacity. A value left out stays as the element's own CSS has it. */
export interface Pose { x?: number; y?: number; sx?: number; sy?: number; o?: number }
/** With `from`: starts there and ends at the element's own style. With `to`: starts at the element's own style and ends there.
 *  An element that is already moving starts from where it is now, unless `exact` says `from` is already that place (its layout just changed). */
export interface Job { el: HTMLElement; from?: Pose; to?: Pose; exact?: boolean; ms?: number; ease?: string; delay?: number }

interface Run { stop(): void; finish(): void }
const live = new Map<Element, Run>(); // only what moves right now
let wired = false;
let system: MediaQueryList | undefined;

/** The one answer to "may things move?": the ROXTRA setting (an attribute on <html>, so it costs no script), the system setting, or a tab nobody looks at. */
export const still = (): boolean => document.documentElement.hasAttribute("data-rx-still") || document.hidden || (system ??= matchMedia("(prefers-reduced-motion: reduce)")).matches;
export const moving = (el: Element): boolean => live.has(el);
export const running = (): number => live.size;

const settle = () => { if (still()) for (const r of [...live.values()]) r.finish(); };
function wire(): void {
  if (wired) return;
  wired = true;
  still();
  system?.addEventListener("change", settle);
  document.addEventListener("visibilitychange", settle);
}
export const setReduced: SetReduced = (on) => {
  document.documentElement.toggleAttribute("data-rx-still", on);
  settle();
};

/** Where the element is right now, in the middle of an animation. */
export function pose(el: Element): Required<Pose> {
  const cs = getComputedStyle(el), nums = (v: string) => (v === "none" ? [] : v.split(" ").map(parseFloat));
  const [x = 0, y = 0] = nums(cs.translate), [sx = 1, sy = sx] = nums(cs.scale);
  return { x, y, sx, sy, o: Number(cs.opacity) };
}
function frame(p: Pose, offset: 0 | 1): Keyframe {
  const f: Keyframe = { offset };
  if (p.x !== undefined || p.y !== undefined) f.translate = `${p.x ?? 0}px ${p.y ?? 0}px`;
  if (p.sx !== undefined || p.sy !== undefined) f.scale = `${p.sx ?? 1} ${p.sy ?? 1}`;
  if (p.o !== undefined) f.opacity = p.o;
  return f;
}
const REST = { x: 0, y: 0, sx: 1, sy: 1, o: 1 };
const keys = Object.keys(REST) as (keyof Pose)[];
/** How much of the way is left, 0 to 1: half way back takes half the time. */
function left(now: Required<Pose>, job: Job): number {
  const a = { ...REST, ...job.from }, b = { ...REST, ...job.to };
  return Math.min(1, Math.max(0, ...keys.map((k) => (a[k] === b[k] ? 0 : Math.abs(now[k] - b[k]) / Math.abs(a[k] - b[k])))));
}

/** Start the jobs together. jobs[0] owns the run: `end` (remove, hide) is called when it arrives, never when something newer took it over. */
export function run(jobs: readonly Job[], end?: () => void): Done {
  wire();
  const now = jobs.map((j) => (!j.exact && live.has(j.el) ? pose(j.el) : null)); // all reads before the first write
  for (const j of jobs) live.get(j.el)?.stop();
  const owner = jobs[0];
  if (!owner || still() || !owner.el.isConnected) { end?.(); return Promise.resolve(true); }
  return new Promise((resolve) => {
    const anims: Animation[] = [], mine = new Map<Element, Run>();
    let open = 0, ok = true, over = false, longest = 0, late: ReturnType<typeof setTimeout> | undefined;
    const close = () => {
      if (over || open > 0) return;
      over = true; clearTimeout(late);
      if (ok) end?.();
      for (const [el, r] of mine) if (live.get(el) === r) live.delete(el);
      for (const a of anims) a.cancel(); // after `end`, so a leaving element never flashes back
      resolve(ok);
    };
    jobs.forEach((j, i) => {
      const at = now[i];
      const ms = Math.max(MS.fast * 0.66, (j.ms ?? MS.base) * (at ? left(at, j) : 1));
      const frames = [...(at || j.from ? [frame({ ...j.from, ...at }, 0)] : []), ...(j.to ? [frame(j.to, 1)] : [])];
      const a = j.el.animate(frames, { duration: ms, delay: at ? 0 : j.delay ?? 0, easing: j.ease ?? EASE.move, fill: j.to ? "both" : "backwards" });
      longest = Math.max(longest, ms + (at ? 0 : j.delay ?? 0));
      let counted = true;
      const done = () => { if (counted) { counted = false; open--; close(); } };
      const r: Run = {
        stop() { if (i === 0) ok = false; live.delete(j.el); a.onfinish = null; a.cancel(); done(); },
        finish() { a.onfinish = null; done(); },
      };
      open++;
      a.onfinish = done;
      anims.push(a); mine.set(j.el, r); live.set(j.el, r);
    });
    // a covered window draws no frames, and then no animation ever ends: land without them, or a closed window would stay
    late = setTimeout(() => { for (const r of [...mine.values()]) r.finish(); }, longest + 600);
  });
}
