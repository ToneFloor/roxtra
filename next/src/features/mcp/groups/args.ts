// Checks of a chat's arguments. Each gives the value or stops with a sentence that names the argument. The helper checks too; the worker trusts nobody.
import { clampLimit, isObj, type Obj, onlyOne, pathId, posInt } from "../worker/value";
import { check, idOf, pageSize, wrong } from "./kit";

export const single = (p: Obj, ...keys: string[]): void => check(onlyOne(p, ...keys));
export const maybeId = (p: Obj, key: string): number | undefined => p[key] === undefined ? undefined : idOf(p, key);
/** For a place in an address: ids that are not numbers. */
export const wordId = (p: Obj, key: string): string => pathId(p[key]) ?? wrong(`${key} must be an id (letters, digits, _ and -).`);
export function text(p: Obj, key: string, max: number, min = 1): string {
  const v = p[key];
  return typeof v === "string" && v.length >= min && v.length <= max ? v : wrong(`${key} must be text of ${min}-${max} characters.`);
}
export const maybeText = (p: Obj, key: string, max: number, min = 0): string | undefined => p[key] === undefined ? undefined : text(p, key, max, min);
export const maybeFlag = (p: Obj, key: string): boolean | undefined => p[key] === undefined || typeof p[key] === "boolean" ? p[key] as boolean | undefined : wrong(`${key} must be true or false.`);
export const whole = (p: Obj, key: string): number => Number.isSafeInteger(p[key]) && (p[key] as number) >= 0 ? p[key] as number : wrong(`${key} must be a whole number of 0 or more.`);
export const oneOf = <T extends string | number>(p: Obj, key: string, list: readonly T[]): T => list.includes(p[key] as T) ? p[key] as T : wrong(`${key} must be one of ${list.join(", ")}.`);
/** One id or more; a doubled one counts once. */
export function ids(p: Obj, key: string, max = 100): number[] {
  const v = p[key];
  if (!Array.isArray(v) || !v.length || v.length > max) wrong(`${key} must be a list of 1-${max} ids.`);
  return [...new Set((v as unknown[]).map((x) => posInt(x) ?? wrong(`${key} must hold positive integers.`)))];
}
export const cursor = (p: Obj): string | undefined => maybeText(p, "cursor", 2000, 1);
/** Most of Roblox's older lists take only these page sizes. */
export const size = (p: Obj, def = 25, max = 100): number => pageSize(clampLimit(p.limit, def, max), [10, 25, 50, 100].filter((n) => n <= max), def);
/** A field that is given, checked by `one`. */
export const given = (p: Obj, keys: readonly string[], one: (key: string) => unknown): Obj => Object.fromEntries(keys.filter((k) => p[k] !== undefined).map((k) => [k, one(k)]));
export const some = (o: Obj, error: string): Obj => isObj(o) && Object.keys(o).length ? o : wrong(error);
