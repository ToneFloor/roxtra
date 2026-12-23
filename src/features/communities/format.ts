// Numbers, dates and files, the same everywhere in this area.
import { date, short } from "../../core/format";

/** A value Roblox did not give is a dash, never a 0. */
export const known = (n: number | null | undefined, format: (n: number) => string = short): string => (n == null ? "–" : format(n));
/** "1 visit", "1.2K visits": the core's many(), but short, and a dash where Roblox did not say. */
export const counted = (n: number | null | undefined, one: string, format?: (n: number) => string): string => `${known(n, format)} ${n === 1 ? one : `${one}s`}`;

const two = (n: number) => String(n).padStart(2, "0");
/** YYYY-MM-DD, local time. For file names; pages show core date(). */
export const day = (ms: number): string => { const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
/** The day in UTC, so it never shifts a day. "" for a date that can't be read. */
export function utcDate(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? date(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())) : "";
}

export type Cell = string | number | boolean | null | undefined;
/** One CSV cell. Text a spreadsheet would run as a formula gets a quote in front. */
export function csvCell(v: Cell): string {
  if (v == null || (typeof v === "number" && !Number.isFinite(v))) return "";
  if (typeof v !== "string") return String(v);
  const s = /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const csv = (head: readonly string[], rows: readonly (readonly Cell[])[]): string => [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";

/** Save a file. The mark in front of a CSV makes Excel read it as UTF-8. */
export function download(name: string, text: string, type = "text/csv"): void {
  const url = URL.createObjectURL(new Blob([type === "text/csv" ? "\ufeff" + text : text], { type: `${type};charset=utf-8` })), a = document.createElement("a");
  a.href = url; a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
