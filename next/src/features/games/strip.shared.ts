// Between the line under the title and the part that loads when you point at it.
import type { Sample } from "./logic/stats";

/** Players of this visit, by universe. */
export const sessions = new Map<number, readonly Sample[]>();
