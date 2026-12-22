// Apart from dialog.ts: the editor sets it on its first screen, the windows load on a press.
/** For a page of ours in a frame: there the browser calls all of it covered when anything lies over any part of the frame. Set, it says since when the
 *  window's own place is really in view (null: it is not), and the browser's word is not asked. */
export const framed: { seen: ((win: HTMLElement, signal: AbortSignal) => () => number | null) | null } = { seen: null };
