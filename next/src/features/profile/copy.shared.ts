// Opens the Copy outfit panel, which loads on the first use. The target is handed over here, never read from the page.
import { door } from "./late.shared";
export type CopyTarget = { /** Whose look. */ uid: number; /** A saved outfit of theirs; without it, what they wear now. */ outfit?: number };
const panel = door<CopyTarget>("copy");
/** Call it from a real press. */
export const openCopy = (t: CopyTarget): void => panel.go(t);
/** For the panel itself. */
export const onCopy = panel.open;
