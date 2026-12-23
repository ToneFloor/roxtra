// "12m ago" for the Updated stat.
import { ago, date } from "../../../core/format";

/** "just now", "12m ago", "3h ago", "yesterday" (the calendar day before, 24 h or more ago), then the date. */
export function agoText(t: number, now: number, locale?: string): string {
  if (now - t < 86_400_000) return ago(t, now);
  const yesterday = new Date(now);
  yesterday.setHours(0, 0, 0, 0);
  yesterday.setDate(yesterday.getDate() - 1);
  if (t >= yesterday.getTime()) return "yesterday";
  return date(t, undefined, locale);
}

/** Exact local time, e.g. "Thursday, December 18, 2026 at 3:04:05 PM". */
export const exactText = (t: number, locale?: string): string => new Date(t).toLocaleString(locale, { dateStyle: "full", timeStyle: "medium" });
