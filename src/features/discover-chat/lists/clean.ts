// Small checks for anything that comes from storage, a file or Roblox.
export const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export const num = (v: unknown): number => typeof v === "number" && Number.isFinite(v) ? v : 0;
export const text = (v: unknown, max: number): string => typeof v === "string" ? v.trim().slice(0, max) : "";
/** A Roblox id, as a number or as digits. */
export function posId(v: unknown): number | null {
  const n = typeof v === "string" && /^\d{1,15}$/.test(v) ? Number(v) : v;
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : null;
}
/** Saved data is there but is not what it should be. It is kept as it is: never read as empty, never written over. */
export class Unreadable extends Error {
  constructor(what: string) { super(`Your ${what} could not be read. Nothing was changed.`); this.name = "Unreadable"; }
}
