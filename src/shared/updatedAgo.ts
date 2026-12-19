// Live "Updated 12 minutes ago" on game pages (content/gameUpdated.ts): the text, how often it is redrawn, and the one timer that
// redraws it. Pure (clock, timers, visibility and the fetch are passed in), so test/unit/updatedago.test.mjs runs it on a fake clock.

export const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
/** While the tab is visible, re-read the experience's `updated` field this often (catches a new upload). */
export const REFRESH = 5 * MIN;

/** "just now", "1 minute ago", "12 minutes ago", "3 hours ago", "yesterday" (the calendar day before, 24 h or more ago), then the date. */
export function agoText(t: number, now: number, locale?: string): string {
  const age = Math.max(0, now - t);
  if (age < MIN) return "just now";
  if (age < HOUR) { const n = Math.floor(age / MIN); return `${n} minute${n === 1 ? "" : "s"} ago`; }
  if (age < DAY) { const n = Math.floor(age / HOUR); return `${n} hour${n === 1 ? "" : "s"} ago`; }
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  if (t >= yesterday.getTime()) return "yesterday";
  return new Date(t).toLocaleDateString(locale, { year: "numeric", month: "short", day: "numeric" });
}

/** Exact local time for the tooltip, e.g. "Thursday, December 18, 2026 at 3:04:05 PM". */
export const exactText = (t: number, locale?: string) => new Date(t).toLocaleString(locale, { dateStyle: "full", timeStyle: "medium" });

/** How long until the text needs another look: every 30 s under an hour, every 5 min under a day, every 30 min after. */
export const tickDelay = (age: number) => (age < HOUR ? 30_000 : age < DAY ? 5 * MIN : 30 * MIN);

export type LiveDeps = {
  now: () => number;
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (id: unknown) => void;
  hidden: () => boolean;
  /** Called with a listener for visibility changes. */
  onVisibility: (fn: () => void) => void;
  /** The current `updated` time (ms), or null when the read failed. */
  fetch: () => Promise<number | null>;
  render: (t: number) => void;
};

/** ONE timer: draws now, then again after tickDelay (capped at REFRESH, the API re-check), never while the tab is hidden. */
export function startLive(t0: number, d: LiveDeps): { stop: () => void; time: () => number } {
  let t = t0, lastFetch = d.now(), timer: unknown = null, stopped = false;
  const clear = () => { if (timer !== null) d.clearTimeout(timer); timer = null; };
  const tick = () => {
    clear();
    if (stopped || d.hidden()) return; // paused: visibility brings it back
    const now = d.now();
    d.render(t);
    if (now - lastFetch >= REFRESH) {
      lastFetch = now;
      void d.fetch().then((v) => { if (!stopped && v && v !== t) { t = v; d.render(t); } }, () => undefined);
    }
    timer = d.setTimeout(tick, Math.min(tickDelay(now - t), REFRESH));
  };
  d.onVisibility(tick);
  tick();
  return { stop: () => { stopped = true; clear(); }, time: () => t };
}
