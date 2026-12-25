// Leaving communities, the rules: what may be offered, what is really left, and on which page.
import { byName } from "../../core/format";
import type { Mine } from "./list";

export type Leaving = { readonly id: number; readonly name: string; readonly role: string };

/** ms between two requests: leaving can't be undone, and at 40 a minute a long run stays clear of Roblox's limit. */
export const LEAVE_GAP = 1500;

/** Only communities Roblox says someone else owns. `null` is unknown, so it is not offered. */
export const leaveCandidates = (all: Iterable<Mine>): Leaving[] => [...all].filter((c) => c.owned === false)
  .map(({ id, name, role }) => ({ id, name, role })).sort((a, b) => byName(a.name, b.name) || a.id - b.id);

/** A fixed list, out of the offered ones only: later ticks change nothing in it. */
export function resolveLeave(picked: Iterable<number>, from: readonly Leaving[]): Leaving[] {
  const ids = new Set(picked);
  return from.filter((c) => ids.has(c.id));
}

/** /communities, or a community itself: Roblox shows your list beside it, and opens your first one by itself (2026-12-24). With or without a language in front. Not the settings of one. */
export const isListPath = (path: string): boolean => /^(\/[a-z]{2,3}(-[a-z0-9]{2,4})?)?\/(communities|groups)(\/\d+(\/[^/]*)?)?\/?$/i.test(path);
