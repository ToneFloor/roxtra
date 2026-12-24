// Small checks for anything that comes from storage, a file or Roblox.
export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** The number itself, 0 for anything else. */
export const num = (v: unknown): number => typeof v === "number" && Number.isFinite(v) ? v : 0;
/** Trimmed again after the cut: read twice, it must stay the same. */
export const text = (v: unknown, max: number): string => typeof v === "string" ? v.trim().slice(0, max).trimEnd() : "";
/** A Roblox id, from a number or plain digits. */
export function posId(v: unknown): number | null {
  if (typeof v === "string") return /^\d{1,15}$/.test(v) ? posId(Number(v)) : null;
  return Number.isSafeInteger(v) && (v as number) > 0 ? v as number : null;
}
/** Saved data is there but is not what it should be. It is kept as it is: never read as empty, never written over. */
export class Unreadable extends Error {
  constructor(what: string) { super(`Your ${what} couldn't be read. Nothing was changed.`); this.name = "Unreadable"; }
}
