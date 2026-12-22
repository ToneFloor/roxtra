// "12 minutes ago" for the Updated stat, and how often the text needs another look.
export const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

/** "just now", "12 minutes ago", "3 hours ago", "yesterday" (the calendar day before, 24 h or more ago), then the date. */
export function agoText(t: number, now: number, locale?: string): string {
  const age = Math.max(0, now - t);
  if (age < MIN) return "just now";
  if (age < HOUR) { const n = Math.floor(age / MIN); return `${n} minute${n === 1 ? "" : "s"} ago`; }
  if (age < DAY) { const n = Math.floor(age / HOUR); return `${n} hour${n === 1 ? "" : "s"} ago`; }
  const yesterday = new Date(now);
  yesterday.setHours(0, 0, 0, 0);
  yesterday.setDate(yesterday.getDate() - 1);
  if (t >= yesterday.getTime()) return "yesterday";
  return new Date(t).toLocaleDateString(locale, { year: "numeric", month: "short", day: "numeric" });
}

/** Exact local time, e.g. "Thursday, December 18, 2026 at 3:04:05 PM". */
export const exactText = (t: number, locale?: string): string => new Date(t).toLocaleString(locale, { dateStyle: "full", timeStyle: "medium" });

/** How long until the text can change: 30 s under an hour, 5 min under a day, 30 min after. */
export const tickDelay = (age: number): number => (age < HOUR ? 30_000 : age < DAY ? 5 * MIN : 30 * MIN);
