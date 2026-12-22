// Small checks for values that come from Roblox, the page or storage.
export type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
export const text = (v: unknown): string => (typeof v === "string" ? v : "");
export const list = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
/** A positive whole number, also from text ("42"), else 0. */
export const num = (v: unknown): number => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
/** A real number that is a positive whole number, else null. Text does not count. */
export const id = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null);
/** A user id written as a key in stored data. */
export const isIdKey = (k: string): boolean => /^[1-9]\d{0,14}$/.test(k);
export const chunk = <T>(a: readonly T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out; };
/** The first of every key. */
export const once = <T>(a: readonly T[], key: (x: T) => unknown): T[] => { const seen = new Set(); return a.filter((x) => { const k = key(x); return !seen.has(k) && seen.add(k); }); };
/** Saved data that is not in a shape we know. It is never replaced by an empty value (plan, decision 16). */
export class Unreadable extends Error { override name = "Unreadable"; }
