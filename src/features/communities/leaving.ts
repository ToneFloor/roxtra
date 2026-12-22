// Which communities can be left in one go. No page, no network.
// Adapted from RoValra (GPL-3.0) features/groups/bulkLeave.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import type { Mine } from "./list";

export type Leaving = { readonly id: number; readonly name: string; readonly role: string };
/** Never one you own, by rank or because Roblox names you as the owner, and none where Roblox did not say. */
export const leaveCandidates = (all: Iterable<Mine>): Leaving[] => [...all].filter((g) => g.owned === false).map(({ id, name, role }) => ({ id, name, role })).sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
/** What will be left. Only ever taken from the candidates, so nothing else can slip in. */
export const resolveLeave = (picked: Iterable<number>, from: readonly Leaving[]): Leaving[] => { const want = new Set(picked); return from.filter((c) => want.has(c.id)); };
/** The bare list, /communities, not one community. */
export const isListPath = (path: string): boolean => /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(?:communities|groups)\/?$/i.test(path);
export const LEAVE_GAP = 1500;
