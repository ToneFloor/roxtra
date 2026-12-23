// One way to write dates, numbers, Robux and CSV. Dates follow the "Date format" setting (ui.dateFormat).
import { grouped } from "./whole";
import { setting } from "./index";

const two = (n: number) => String(n).padStart(2, "0");
const at = (when: number | string | Date | null | undefined): Date | null => { if (when === null || when === undefined || when === "") return null; const d = new Date(when); return Number.isNaN(d.getTime()) ? null : d; };
const made = new Map<string, Intl.DateTimeFormat>(); // making one takes 0.1 ms, and a list writes hundreds of dates
const text = (d: Date, how: Intl.DateTimeFormatOptions, locale?: string): string => {
  const key = JSON.stringify([locale, how]);
  let f = made.get(key);
  if (!f) made.set(key, f = new Intl.DateTimeFormat(locale, how));
  return f.format(d);
};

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
    case "mmm d, yyyy": return `${text(d, { month: "short" }, locale)} ${day}, ${y}`;
    case "d mmm yyyy": return `${day} ${text(d, { month: "short" }, locale)} ${y}`;
    case "mmmm d, yyyy": return `${text(d, { month: "long" }, locale)} ${day}, ${y}`;
    case "d. mmmm yyyy": return `${day}. ${text(d, { month: "long" }, locale)} ${y}`;
    default: return text(d, { year: "numeric", month: "short", day: "numeric" }, locale);
  }
}
export function dateTime(when: number | string | Date | null | undefined, format?: string, locale?: string): string {
  const day = date(when, format, locale);
  return day && `${day}, ${clock(when, locale)}`;
}
/** "3:05 PM", or the way the user's language writes it. "" when it is not a date. */
export const clock = (when: number | string | Date | null | undefined, locale?: string): string => { const d = at(when); return d ? text(d, { hour: "numeric", minute: "2-digit" }, locale) : ""; };
let names: Intl.Collator | undefined;
/** For sort(): names in the order people expect, "Game 2" before "game 10". One comparer for all: `localeCompare` with options makes one per pair. */
export const byName = (a: string, b: string): number => (names ??= new Intl.Collator(undefined, { numeric: true, sensitivity: "base" })).compare(a, b);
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
/** "1 game", "12 games", "1,200 communities". */
export const many = (n: number, one: string, more = `${one}s`): string => `${number(n)} ${n === 1 ? one : more}`;
/** "R$ 1,234", "-R$ 5" for money that went out, "R$ ?" when it is not known. Whole Robux: shares of a sale have parts. */
export const robux = (n: number | null | undefined): string => { const r = typeof n === "number" ? Math.round(n) : NaN; return `${r < 0 ? "-" : ""}R$ ${number(Math.abs(r))}`; };
/** 1234567 to "1.2M". Rounds down, so 999,999 is never "1M". */
export function short(n: number | null | undefined): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return "?";
  for (const [size, unit] of [[1e9, "B"], [1e6, "M"], [1e3, "K"]] as const) if (Math.abs(n) >= size) return `${Math.trunc(n / size * 10) / 10}${unit}`;
  return String(Math.trunc(n));
}
/** How many play right now. Roblox's tiles round it, so we do: 1,374 is "1.4K", 72,386 "72.4K", 4,992 "5K" (Charts, December 2026). `short` cuts. */
export const players = (n: number): string => { const step = n < 1e3 ? 1 : n < 1e6 ? 100 : 1e5; return short(Math.round(n / step) * step); };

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
