// The page around our frame is not ours: it could lay a picture over the frame that lets clicks through ("press here to win"), and the frame can't see that.
// Chrome can: an observer that also reports covered, faded or shrunk ("trackVisibility"). A press on Save, an emote slot or the profile picture counts only
// when the bar it sits in was really visible for a moment before it, and still is a moment after. The kit has already checked that the press itself is real.
const BEFORE = 400, AFTER = 150, DELAY = 100;
type Shown = { ok(): boolean };
const watched = new WeakMap<Element, Shown>();

/** Watches `bar`: the box around the button, not the button (that one moves when pressed). Call it when the bar is drawn. */
export function watchBar(bar: HTMLElement, signal: AbortSignal): HTMLElement {
  let since: number | null = null, blind = false;
  const io = new IntersectionObserver((es) => {
    const e = es[es.length - 1] as IntersectionObserverEntry & { isVisible?: boolean };
    if (e.isVisible === undefined) { blind = true; return; } // Firefox has no such check: there the browser's own click rules are all there is
    const ok = e.isIntersecting && e.isVisible && e.intersectionRatio > 0.99;
    if (!ok) since = null; else since ??= performance.now();
  }, { threshold: [0, 0.5, 1], trackVisibility: true, delay: DELAY } as IntersectionObserverInit);
  io.observe(bar);
  signal.addEventListener("abort", () => io.disconnect(), { once: true });
  watched.set(bar, { ok: () => blind || since !== null && performance.now() - since >= BEFORE });
  return bar;
}
/** Resolves to true when the user could see what they pressed. Ask it first thing in onPress. */
export async function sawIt(bar: HTMLElement): Promise<boolean> {
  const s = watched.get(bar);
  if (!s?.ok()) return false;
  await new Promise((ok) => setTimeout(ok, AFTER));
  return s.ok() && bar.isConnected;
}
export const COVERED = "Something on the page covers this button, so nothing was sent. Close it and press again.";
