// The page around our frame is not ours: it could lay a picture over the frame that lets clicks through ("press here to win"), and the frame can't see that.
// Chrome can, but not from in here: when anything lies over any part of a frame (Roblox's chat bar always does), it calls all of the frame covered. So our
// script on the page watches the one place that matters (seat.ts); we tell it where. A press on Save, an emote slot or the profile picture counts only
// when the bar it sits in was really visible for a moment before it, and still is a moment after. The kit has already checked that the press itself is real.
import { framed } from "../../../../ui/framed";
import type { Say } from "../link";

const BEFORE = 400, AFTER = 150, LOOK = 100, QUIET = 300;
type Place = [number, number, number, number];
type Bar = { id: number; since: number | null; heard: number };
const watched = new WeakMap<Element, Bar>(), live = new Map<number, Bar>();
let last = 0, post: (s: Say) => void = () => {};
export const connect = (host: (s: Say) => void): void => {
  post = host;
  framed.seen = (win, signal) => { watchBar(win, signal); const b = watched.get(win)!; return () => performance.now() - b.heard > QUIET ? null : b.since; }; // the windows that ask "are you sure?". They also sleep while the page stands still: what it shows then is not known
};
/** Our script says whether that place can be seen. */
export function seenAt(id: number, ok: boolean): void { const b = live.get(id); if (b) { b.heard = performance.now(); b.since = ok ? b.since ?? b.heard : null; } }

/** Watches `bar`: the box around the button, not the button (that one moves when pressed). Call it when the bar is drawn. */
export function watchBar(bar: HTMLElement, signal: AbortSignal): HTMLElement {
  const b: Bar = { id: 0, since: null, heard: 0 };
  let was: Place | null = null;
  const drop = () => { if (live.delete(b.id)) post({ rxEditor: "bar", id: b.id, at: null }); };
  const look = () => {
    if (document.hidden) return;
    const r = bar.getBoundingClientRect(), x = Math.max(0, r.left), y = Math.max(0, r.top), w = Math.min(innerWidth, r.right) - x, hh = Math.min(innerHeight, r.bottom) - y, at: Place | null = w > 0 && hh > 0 ? [x, y, w, hh] : null;
    if (at === was || at && was?.every((n, i) => Math.abs(n - at[i]!) < 2)) return; // a busy button is a part of a pixel wider
    was = at; drop(); b.since = null;
    if (at) { b.id = ++last; live.set(b.id, b); post({ rxEditor: "bar", id: b.id, at }); } // a new place, a new number: an answer about the old place says nothing
  };
  const t = setInterval(look, LOOK);
  signal.addEventListener("abort", () => { clearInterval(t); drop(); }, { once: true });
  watched.set(bar, b);
  return bar;
}
/** Resolves to true when the user could see what they pressed. Ask it first thing in onPress. */
export async function sawIt(bar: HTMLElement): Promise<boolean> {
  const ok = () => { const s = watched.get(bar)?.since; return typeof s === "number" && performance.now() - s >= BEFORE; };
  if (!ok()) return false;
  await new Promise((r) => setTimeout(r, AFTER));
  return ok() && bar.isConnected;
}
export const COVERED = "This button was partly outside the window, or something on the page covered or moved it, so nothing was sent. Scroll until you see all of it and press again.";
