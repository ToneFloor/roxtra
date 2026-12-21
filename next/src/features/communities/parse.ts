// Small readers for Roblox's answers: unknown in, something certain out.
export type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
export const obj = (v: unknown): Obj => (isObj(v) ? v : {});
export const str = (v: unknown): string => (typeof v === "string" ? v : "");
/** A real id, or 0. */
export const id = (v: unknown): number => { const n = typeof v === "number" || typeof v === "string" ? Number(v) : 0; return Number.isSafeInteger(n) && n > 0 ? n : 0; };
/** A count that is 0 or more, or null when Roblox did not send one. */
export const count = (v: unknown): number | null => { const n = v == null || typeof v === "boolean" ? NaN : Number(v); return Number.isFinite(n) && n >= 0 ? n : null; };
export const time = (v: unknown): number | null => { const t = typeof v === "string" ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : null; };
/** The rows of `{ data: [...] }`; junk left out. */
export const rows = (v: unknown): Obj[] => { const d = obj(v)["data"]; return Array.isArray(d) ? d.filter(isObj) : []; };
/** For the parser of a request: the answer itself when it has a list, else an error, so "unreadable" is never "empty". */
export function listed(v: unknown): unknown { if (!Array.isArray(obj(v)["data"])) throw new Error("Roblox sent no list"); return v; }
/** Pictures only ever come from Roblox's image host. */
export const image = (v: unknown): string | null => (typeof v === "string" && /^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//i.test(v) ? v : null);
/** Every word of `q` is somewhere in `text`. */
export const hasWords = (text: string, q: string): boolean => { const t = text.toLowerCase(); return q.toLowerCase().split(/\s+/).every((w) => t.includes(w)); };
