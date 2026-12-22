// Checks on values that come from a chat or from Roblox, and the shape of every answer.
export type Obj = Record<string, unknown>;
export type Failure = { ok: false; error: string; code?: string; details?: unknown };
export type Result = { ok: true; data: unknown } | Failure;

export const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
export const ok = (data: unknown): Result => ({ ok: true, data });
export const fail = (code: string, error: string, details?: unknown): Failure => ({ ok: false, code, error, ...(details === undefined ? {} : { details }) });
export const bad = (error: string): Failure => fail("bad_request", error);
export const isFail = (v: unknown): v is Failure => isObj(v) && v.ok === false;

export function posInt(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
/** An amount: a whole number, 0 or more. A missing one is null, never 0. */
export const robux = (v: unknown): number | null => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null;
/** An id for a URL: letters, digits, _ and - only, so it can never change the path. */
export const pathId = (v: unknown): string | null => (typeof v === "string" && /^[\w-]{1,100}$/.test(v)) || posInt(v) ? String(v) : null;
export function clampLimit(v: unknown, def: number, max = 100): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Math.max(1, Math.min(max, Number.isFinite(n) ? Math.floor(n) : def));
}
/** At most one of these targets may be given. */
export const onlyOne = (p: Obj, ...keys: string[]): Failure | null => keys.filter((k) => p[k] !== undefined).length > 1 ? bad(`Give only one of ${keys.join(", ")}.`) : null;
/** ?a=1&b=2 without the empty ones. A list gives its key several times. */
export const qs = (o: Record<string, unknown>): string => {
  const s = new URLSearchParams(Object.entries(o).flatMap(([k, v]) => (Array.isArray(v) ? v : [v]).filter((x) => x !== undefined && x !== null && x !== "").map((x) => [k, String(x)]))).toString();
  return s && "?" + s;
};
/** Run `one` over `list`, at most `width` at a time, answers in order. */
export async function pool<T, R>(list: readonly T[], width: number, one: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(list.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(width, list.length) }, async () => { while (next < list.length) { const i = next++; out[i] = await one(list[i]!); } }));
  return out;
}
/** The same text for the same value, whatever the order of its keys. */
export const stable = (v: unknown): string => Array.isArray(v) ? `[${v.map(stable).join(",")}]`
  : isObj(v) ? `{${Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stable(v[k])).join(",")}}` : JSON.stringify(v) ?? "null";
/** In tests a waiting timer must not keep Node running. */
export const unref = <T>(t: T): T => { (t as { unref?: () => void }).unref?.(); return t; };
