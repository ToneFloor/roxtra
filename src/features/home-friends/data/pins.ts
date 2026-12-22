// Pinned friends: `roxtra.friends.pins@<account>`, user ids, oldest pin first.
import { id, list, num, Unreadable } from "./read";

export const PINS = "roxtra.friends.pins";
const unique = (ids: readonly number[]): number[] => [...new Set(ids)];

/** Ids stored as numbers only. */
export const cleanPins = (v: unknown): number[] => unique(list(v).map(id).filter((n) => n !== null));
/** Also takes ids stored as text by older versions. */
export const normalizePins = (v: unknown): number[] => unique(list(v).map(num).filter(Boolean));
/** For an edit: refuses what it can't read, so the edit can't wipe it. */
export function openPins(v: unknown): number[] {
  if (v !== undefined && !Array.isArray(v)) throw new Unreadable("pins");
  return normalizePins(v);
}
export const togglePinned = (pins: readonly number[], user: number): number[] => (pins.includes(user) ? pins.filter((p) => p !== user) : [...pins, user]);
/** CSS `order`: pinned friends first in pin order (negative), everyone else 0, which is Roblox's own order. */
export const pinOrder = (pins: readonly number[], user: number): number => { const i = pins.indexOf(user); return i < 0 ? 0 : i - pins.length; };
/** Pins already here keep their order; new ones follow. */
export const mergePins = (here: readonly number[], more: readonly number[]): number[] => unique([...here, ...more]);
