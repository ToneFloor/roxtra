// CSV files and calendar days.
import { h } from "../../../core";

export type Cell = string | number | boolean | null | undefined;
/** Numbers as they are. Text that a spreadsheet would run as a formula gets a leading ', then quotes where needed. */
export function csvCell(v: Cell): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  if (typeof v === "boolean") return String(v);
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}
export const csv = (rows: readonly (readonly Cell[])[]): string => rows.map((r) => r.map(csvCell).join(",") + "\r\n").join("");

/** Save text as a file. The mark at the start of a CSV is for Excel; JSON readers refuse it. */
export function download(name: string, text: string, type = "text/csv"): void {
  const url = URL.createObjectURL(new Blob([type === "text/csv" ? `\uFEFF${text}` : text], { type: `${type};charset=utf-8` }));
  h("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const two = (n: number) => String(n).padStart(2, "0");
/** YYYY-MM-DD, on the viewer's own calendar unless `utc`. */
export function dayKey(ms: number, utc = false): string {
  const d = new Date(ms);
  return utc ? `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}` : `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
