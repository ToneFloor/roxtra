// BTRoblox-style extras (feature ideas from BTRoblox; all code, CSS and icons are ROXTRA's own), game page: compact badge stats (games.compactBadges).
// Split from the old content/btrextras.ts so each page gets only its own part (the catalog and item parts live in itemextras.ts).
// Efficiency: one settings read; the shared waitFor; observers only on the list a feature decorates (never the page).
import { loadSettings } from "../shared/settingsCore";
import { waitFor, watchList } from "../shared/dom";
import { compactBadgeStat } from "../shared/btrextras";

// ── game page: compact badge stats ───────────────────────────────────────────
// Roblox draws the badge list only for games that have badges, a few seconds after load at most: a badge-less game
// must not keep a page-wide waiter alive for long (was 25 s).
const BADGE_WAIT = 8000;

async function compactBadges(): Promise<void> {
  const box = await waitFor<HTMLElement>(".badge-container", BADGE_WAIT);
  if (!box) return;
  const fix = () => {
    box.querySelectorAll<HTMLElement>(".badge-stats-info").forEach((el) => {
      if (el.dataset.rxCb && el.dataset.rxCb === el.textContent) return;
      const c = compactBadgeStat(el.textContent);
      if (!c) return;
      el.dataset.rxCb = c.text; el.textContent = c.text; el.title = c.title;
    });
  };
  fix();
  watchList(box, fix, 150);
}

if (/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?games\/\d{1,20}(?:\/|$)/i.test(location.pathname)) {
  void loadSettings().then((s) => { if (s["games.badges"] !== false && s["games.compactBadges"] === true) void compactBadges(); });
}
