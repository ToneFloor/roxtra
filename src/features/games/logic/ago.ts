// "12 minutes ago" for the Updated stat.
import { date, many } from "../../../core/format";
export const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000; // plain numbers: a sum here would run at import

/** "just now", "12 minutes ago", "3 hours ago", "yesterday" (the calendar day before, 24 h or more ago), then the date. */
export function agoText(t: number, now: number, locale?: string): string {
  const age = Math.max(0, now - t);
  if (age < MIN) return "just now";
  if (age < HOUR) return `${many(Math.floor(age / MIN), "minute")} ago`;
  if (age < DAY) return `${many(Math.floor(age / HOUR), "hour")} ago`;
  const yesterday = new Date(now);
  yesterday.setHours(0, 0, 0, 0);
  yesterday.setDate(yesterday.getDate() - 1);
  if (t >= yesterday.getTime()) return "yesterday";
  return date(t, undefined, locale);
}

/** Exact local time, e.g. "Thursday, December 18, 2026 at 3:04:05 PM". */
export const exactText = (t: number, locale?: string): string => new Date(t).toLocaleString(locale, { dateStyle: "full", timeStyle: "medium" });
