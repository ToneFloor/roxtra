// "Looks like bots": one shared heuristic. Pure (no DOM, no network, no chrome.*): unit tested in test/unit/bots.test.mjs.
// Idea (from RoValra's bot detector, GPL-3.0): bots tend to wear the same avatar, so many near-identical headshots among the
// players of one place is a sign of fake players. It is only a guess, so the UI always words it as "possible".
// Used today by the game page chip (content/gameextras.ts `games.botDetector`, through shared/gameextras.ts, which re-exports it).
// The Communities member check (shared/groupextras.ts) has its own hash and score and moves here in a later round.

export const BOT_SIMILARITY = 5;     // max differing bits (of 64) for two headshots to count as "the same avatar"
export const BOT_WINDOW = 10;        // headshots are compared inside windows of this many (about two servers' worth)
export const BOT_SOME_PCT = 10;
export const BOT_LOTS_PCT = 20;
export const BOT_MIN_SAMPLE = 60;    // fewer usable headshots than this = no verdict

/** 64-bit average hash: 64 grayscale values (8x8) -> "0101..." where 1 = brighter than the mean. */
export function aHash(gray: ArrayLike<number>): string {
  let sum = 0;
  for (let i = 0; i < gray.length; i++) sum += gray[i];
  const avg = sum / (gray.length || 1);
  let h = "";
  for (let i = 0; i < gray.length; i++) h += gray[i] > avg ? "1" : "0";
  return h;
}

/** Number of differing positions (a missing character counts as different). */
export function hashDistance(a: string, b: string): number {
  let d = 0;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) d++;
  return d;
}

export type BotScore = { sampled: number; bots: number; pct: number; level: "none" | "some" | "lots" | "unknown" };

/**
 * A headshot counts as bot-like when another headshot in the same window of BOT_WINDOW looks (almost) identical.
 * Each player is counted once (RoValra's version collected hashes in a Set, so identical avatars collapsed into one).
 * `null` entries (image failed to load) are skipped before windowing.
 */
export function scoreBots(hashes: (string | null)[], minSample = BOT_MIN_SAMPLE): BotScore {
  const hs = hashes.filter((h): h is string => !!h);
  if (hs.length < minSample) return { sampled: hs.length, bots: 0, pct: 0, level: "unknown" };
  let bots = 0;
  for (let s = 0; s < hs.length; s += BOT_WINDOW) {
    const w = hs.slice(s, s + BOT_WINDOW);
    for (let i = 0; i < w.length; i++) {
      for (let j = 0; j < w.length; j++) {
        if (i !== j && hashDistance(w[i], w[j]) <= BOT_SIMILARITY) { bots++; break; }
      }
    }
  }
  const pct = (bots / hs.length) * 100;
  return { sampled: hs.length, bots, pct, level: pct > BOT_LOTS_PCT ? "lots" : pct > BOT_SOME_PCT ? "some" : "none" };
}
