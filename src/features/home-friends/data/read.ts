// Small checks on values from Roblox, the page or storage. None of them throws or changes what it gets.

export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** The value itself when it is of that kind, else `none`. */
const only = <T, N>(v: unknown, is: (v: unknown) => v is T, none: N): T | N => (is(v) ? v : none);
/** Untrimmed; "" for anything that is no text. */
export const text = (v: unknown): string => only(v, (x) => typeof x === "string", "");
export const list = (v: unknown): readonly unknown[] => only(v, Array.isArray, []);

/** Only a real number that is positive, whole and safe: where text would mean broken data. */
export const id = (v: unknown): number | null => only(v, (x): x is number => Number.isSafeInteger(x) && Number(x) > 0, null);
/** An id or a count, as number or as digits. 0: not there. */
export function num(v: unknown): number {
  const digits = typeof v === "number" ? `${v}` : text(v);
  return /^\d+$/.test(digits) && Number.isSafeInteger(+digits) ? +digits : 0;
}
/** A key of saved data that is a user id. */
export const isIdKey = (k: string): boolean => /^[1-9]\d{0,14}$/.test(k);

/** Groups of `n`, in order. */
export const chunk = <T>(a: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, (i + 1) * n));
/** Only the first entry of every key. */
export function once<T>(a: readonly T[], key: (x: T) => unknown): T[] {
  const seen = new Set<unknown>();
  return a.filter((x) => { const k = key(x), first = !seen.has(k); seen.add(k); return first; });
}

/** Saved data has a form we don't know: never replace it by an empty value. `what`: "pins", "categories". */
export class Unreadable extends Error {
  override name = "Unreadable";
  constructor(what: string) { super(`Can't read the saved ${what}`); }
}
