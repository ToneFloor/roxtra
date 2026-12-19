// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:48440-48460 (sh: format switch), 48530-48545 (Bye: format list, "language" default)
// The "Date format" setting (ui.dateFormat) for dates Roxtra writes in its own panels. Pure: callers pass the setting value.
// Month names come from the browser language (Intl); the numeric formats are fixed patterns.

export const DATE_FORMATS = ["language", "mm/dd/yyyy", "dd/mm/yyyy", "dd.mm.yyyy", "yyyy-mm-dd", "mmm d, yyyy", "d mmm yyyy", "mmmm d, yyyy", "d. mmmm yyyy"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

const pad = (n: number) => String(n).padStart(2, "0");
const isFormat = (v: unknown): v is DateFormat => typeof v === "string" && (DATE_FORMATS as readonly string[]).includes(v);

/** Day-precision date in the chosen format; "" for an unreadable date. `locale` only matters for month names and "language". */
export function formatDate(when: number | string | Date | null | undefined, fmt: unknown, locale?: string): string {
  if (when === null || when === undefined || when === "") return "";
  const d = when instanceof Date ? when : new Date(when);
  if (Number.isNaN(d.getTime())) return "";
  const f = isFormat(fmt) ? fmt : "language";
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
  const month = (style: "short" | "long") => new Intl.DateTimeFormat(locale, { month: style }).format(d);
  switch (f) {
    case "mm/dd/yyyy": return `${pad(m)}/${pad(day)}/${y}`;
    case "dd/mm/yyyy": return `${pad(day)}/${pad(m)}/${y}`;
    case "dd.mm.yyyy": return `${pad(day)}.${pad(m)}.${y}`;
    case "yyyy-mm-dd": return `${y}-${pad(m)}-${pad(day)}`;
    case "mmm d, yyyy": return `${month("short")} ${day}, ${y}`;
    case "d mmm yyyy": return `${day} ${month("short")} ${y}`;
    case "mmmm d, yyyy": return `${month("long")} ${day}, ${y}`;
    case "d. mmmm yyyy": return `${day}. ${month("long")} ${y}`;
    default: return d.toLocaleDateString(locale, { year: "numeric", month: "short", day: "numeric" });
  }
}

/** Date and time: the chosen date format plus the local time (hours:minutes). */
export function formatDateTime(when: number | string | Date | null | undefined, fmt: unknown, locale?: string): string {
  const day = formatDate(when, fmt, locale);
  if (!day) return "";
  const d = when instanceof Date ? when : new Date(when as string | number);
  return `${day}, ${d.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })}`;
}
