// One way to write dates, numbers, Robux and CSV. Dates follow the "Date format" setting (ui.dateFormat).
import { grouped } from "./whole";
import { setting } from "./index";

const two = (n: number) => String(n).padStart(2, "0");
const at = (when: number | string | Date | null | undefined): Date | null => { if (when === null || when === undefined || when === "") return null; const d = new Date(when); return Number.isNaN(d.getTime()) ? null : d; };
const month = (d: Date, month: "short" | "long", locale?: string) => new Intl.DateTimeFormat(locale, { month }).format(d);

/** "" when it is not a date. */
export function date(when: number | string | Date | null | undefined, format: string = setting("ui.dateFormat"), locale?: string): string {
  const d = at(when);
  if (!d) return "";
  const y = d.getFullYear(), m = two(d.getMonth() + 1), day = d.getDate(), dd = two(day);
  switch (format) {
    case "mm/dd/yyyy": return `${m}/${dd}/${y}`;
    case "dd/mm/yyyy": return `${dd}/${m}/${y}`;
    case "dd.mm.yyyy": return `${dd}.${m}.${y}`;
    case "yyyy-mm-dd": return `${y}-${m}-${dd}`;
    case "mmm d, yyyy": return `${month(d, "short", locale)} ${day}, ${y}`;
    case "d mmm yyyy": return `${day} ${month(d, "short", locale)} ${y}`;
    case "mmmm d, yyyy": return `${month(d, "long", locale)} ${day}, ${y}`;
    case "d. mmmm yyyy": return `${day}. ${month(d, "long", locale)} ${y}`;
    default: return d.toLocaleDateString(locale, { year: "numeric", month: "short", day: "numeric" });
  }
}
export function dateTime(when: number | string | Date | null | undefined, format?: string, locale?: string): string {
  const day = date(when, format, locale);
  return day && `${day}, ${at(when)!.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })}`;
}
/** "just now", "5m ago", "3h ago", "3d ago", "2w ago", "2mo ago", "1y ago". "" when it is not a date. */
export function ago(when: number | string | Date | null | undefined, now = Date.now()): string {
  const d = at(when);
  if (!d) return "";
  const minutes = Math.max(0, Math.floor((now - d.getTime()) / 60_000)), days = Math.floor(minutes / 1440);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (days < 1) return `${Math.floor(minutes / 60)}h ago`;
  if (days < 14) return `${days}d ago`;
  if (days < 60) return `${Math.floor(days / 7)}w ago`;
  return days < 365 ? `${Math.floor(days / 30)}mo ago` : `${Math.floor(days / 365)}y ago`;
}
/** 1234567 to "1,234,567". A number we don't have is "?", never 0. */
export const number = (n: number | null | undefined): string => typeof n === "number" && Number.isFinite(n) ? grouped(n) : "?";
export const robux = (n: number | null | undefined): string => `R$ ${number(n)}`;
/** 1234567 to "1.2M". Rounds down, so 999,999 is never "1M". */
export function short(n: number | null | undefined): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return "?";
  for (const [size, unit] of [[1e9, "B"], [1e6, "M"], [1e3, "K"]] as const) if (Math.abs(n) >= size) return `${Math.trunc(n / size * 10) / 10}${unit}`;
  return String(Math.trunc(n));
}

/** One CSV cell. Text that a spreadsheet would run as a formula is made harmless. */
export function csvCell(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return "";
  if (typeof v !== "string") return typeof v === "number" && !Number.isFinite(v) ? "" : String(v);
  const safe = /^[\s\u00a0]*[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
export const csv = (table: readonly (readonly Parameters<typeof csvCell>[0][])[]): string => table.map((r) => r.map(csvCell).join(",") + "\r\n").join("");
/** Save text as a file on the user's computer. */
export function download(name: string, content: string, type = "text/csv"): void {
  const url = URL.createObjectURL(new Blob([content], { type })), a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
