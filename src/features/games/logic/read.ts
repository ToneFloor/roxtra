// Reading Roblox's answers: unknown in, checked values out.
export type Rec = Record<string, unknown>;
export const rec = (v: unknown): Rec | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Rec) : null);
export const str = (v: unknown): string => (typeof v === "string" ? v : "");
export const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
/** A count: a number that is not negative. */
export const count = (v: unknown): number | null => { const n = num(v); return n !== null && n >= 0 ? n : null; };
export const positiveId = (v: unknown): number | null => {
  const n = typeof v === "number" || typeof v === "string" ? Number(v) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};
/** At most `max` letters, with "…" for the rest. */
export const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
/** A date as ms, null when it is none. */
export const time = (v: unknown): number | null => { const t = typeof v === "string" ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : null; };

/** The rows under `data`, null when the answer has another shape. */
export const dataRows = (resp: unknown): unknown[] | null => { const d = rec(resp)?.data; return Array.isArray(d) ? d : null; };
/** The rows under `key`. An unreadable answer is an error, never an empty list. */
export function rows(resp: unknown, key = "data"): unknown[] {
  const d = rec(resp)?.[key];
  if (!Array.isArray(d)) throw new Error(`Unreadable answer: no ${key}`);
  return d;
}
export type Page = { rows: unknown[]; next: string | null };
/** One page of a cursor list. */
export const page = (resp: unknown, key = "data", cursor = "nextPageCursor"): Page => ({ rows: rows(resp, key), next: str(rec(resp)?.[cursor]) || null });
