// Our heavy parts load when they are asked for: `wake` puts a 1 px marker in the page, and the core starts the feature that waits for it with
// `when: { near: lateMark("name") }`. A page script can add a marker too: it only loads a file.
type Part = "copy" | "outfits" | "reveal";
export const lateMark = (part: Part): string => `[data-rx-late=profile-${part}]`;
/** Returns a way to take the marker away. */
export function wake(part: Part): () => void {
  document.querySelector(lateMark(part))?.remove();
  const mark = document.createElement("i");
  mark.setAttribute("data-rx-late", `profile-${part}`);
  mark.setAttribute("aria-hidden", "true");
  mark.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
  document.body.append(mark);
  return () => mark.remove();
}
/** A door to a part: call `go` from the page, `open` in the part itself. A press that came before the part is kept for 10 s. */
export function door<T>(part: Part): { go(v: T): void; open(run: (v: T) => void): () => void } {
  let run: ((v: T) => void) | null = null, held: { v: T; at: number } | null = null, unmark = () => {};
  return {
    go(v) { if (run) return run(v); held = { v, at: performance.now() }; unmark(); unmark = wake(part); },
    open(r) {
      run = r; unmark();
      const h = held; held = null;
      if (h && performance.now() - h.at < 10_000) r(h.v);
      return () => { if (run === r) run = null; };
    },
  };
}
