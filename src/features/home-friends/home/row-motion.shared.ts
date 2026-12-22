// The Home page starts without the UI kit. Once a part that has it runs, live changes to Roblox's rows glide; before that nobody has seen them yet.
type Move = (parent: HTMLElement, change: () => void) => unknown;
const plain: Move = (_, change) => change();
let now: Move = plain;
export const move: Move = (parent, change) => now(parent, change);
/** Returns how to stop. */
export function useMotion(run: Move): () => void { now = run; return () => { if (now === run) now = plain; }; }
