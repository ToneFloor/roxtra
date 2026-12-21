// Opens the Copy outfit panel, which loads on the first use. The target is handed over here, never read from the page.
export type Look = { /** Whose look. */ uid: number; /** A saved outfit of theirs; without it, what they wear now. */ outfit?: number };
let open: ((l: Look) => void) | null = null, waiting: Look | null = null;
/** Call it from a real press. Put data-rx="copy-outfit" on the button (or on the host of its shadow root): pointing at it loads the panel. */
export function openCopy(look: Look): void { if (open) open(look); else waiting = look; }
/** For the panel. */
export function onCopy(run: (l: Look) => void): () => void {
  open = run;
  if (waiting) { const l = waiting; waiting = null; run(l); }
  return () => { open = null; };
}
