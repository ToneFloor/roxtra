// Numbers, dates and files, the same everywhere in this area.
const UNITS: readonly (readonly [number, string])[] = [[1e9, "B"], [1e6, "M"], [1e3, "K"]];
/** 999, 1.2K, 1M (never 1000K), 1.3B. */
export function compact(n: number): string {
  if (!Number.isFinite(n)) return "0";
  if (n < 0) return "-" + compact(-n);
  for (const [i, [size, suffix]] of UNITS.entries()) {
    if (n < size) continue;
    const v = Math.round((n / size) * 10) / 10, bigger = UNITS[i - 1];
    return v >= 1000 && bigger ? `1${bigger[1]}` : `${Number.isInteger(v) ? v : v.toFixed(1)}${suffix}`;
  }
  const v = Math.round(n);
  return v >= 1000 ? "1K" : String(v);
}
export const full = (n: number): string => (Number.isFinite(n) ? Math.round(n).toLocaleString("en-US") : "0");
export const robux = (n: number): string => `${n < 0 ? "-" : ""}R$ ${full(Math.abs(n))}`;
export const plural = (n: number, one: string, many = one + "s"): string => `${full(n)} ${n === 1 ? one : many}`;
/** A value Roblox did not give is a dash, never a 0. */
export const known = (n: number | null | undefined, format: (n: number) => string = compact): string => (n == null ? "–" : format(n));

const two = (n: number) => String(n).padStart(2, "0");
/** YYYY-MM-DD, local time. */
export const day = (ms: number | null): string => { if (ms == null) return ""; const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
export const minute = (ms: number): string => { const d = new Date(ms); return `${day(ms)} ${two(d.getHours())}:${two(d.getMinutes())}`; };
/** "Oct 31, 2014" in UTC, so it never shifts a day. "" for a date that can't be read. */
export function utcDate(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }) : "";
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
