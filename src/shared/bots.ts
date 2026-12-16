// "Looks like bots": one shared heuristic. Pure (no DOM, no network, no chrome.*): unit tested in test/unit/bots.test.mjs.
// Idea (from RoValra's bot detector, GPL-3.0): bots tend to wear the same avatar, so many near-identical headshots among the
// players of one place is a sign of fake players. It is only a guess, so the UI always words it as "possible".
// Used by the game page chip (content/gameextras.ts `games.botDetector`, through shared/gameextras.ts, which re-exports it) and by
// the Communities member check (content/groupextras.ts `groups.memberCheck`). Both share the same three pieces: the headshot
// loader (grayGrid), the distance (hashDistance) and the "close enough" limit (BOT_SIMILARITY). Only the verdicts differ:
// the game chip counts bot-like players per window of 10 (scoreBots), the member check clusters near-identical avatars (similarClusters).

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

/** 8x8 difference hash from a 9x8 greyscale grid (72 numbers): bit = pixel is darker than its right neighbour. Used by the member check. */
export function dHash(gray: ArrayLike<number>): string {
  let out = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) out += gray[y * 9 + x] < gray[y * 9 + x + 1] ? "1" : "0";
  return out;
}

/** Clusters of 2+ ids whose hashes are within `maxDist` bits of the cluster's first member. Every id lands in at most one cluster. */
export function similarClusters(hashes: { id: number; hash: string | null }[], maxDist = BOT_SIMILARITY): number[][] {
  const valid = hashes.filter((h) => !!h.hash) as { id: number; hash: string }[];
  const used = new Set<number>(), out: number[][] = [];
  for (let i = 0; i < valid.length; i++) {
    if (used.has(i)) continue;
    const cl = [valid[i].id];
    used.add(i);
    for (let j = i + 1; j < valid.length; j++) {
      if (!used.has(j) && hashDistance(valid[i].hash, valid[j].hash) <= maxDist) { cl.push(valid[j].id); used.add(j); }
    }
    if (cl.length > 1) out.push(cl);
  }
  return out;
}

/** Headshot -> cols x rows greyscale values (luma), or null when it cannot be read (CORS, load error, 8 s timeout). Needs a DOM; call from content scripts only. */
let ctx2d: { c: HTMLCanvasElement; x: CanvasRenderingContext2D } | null = null;
export function grayGrid(url: string, cols: number, rows: number, timeoutMs = 8000): Promise<number[] | null> {
  return new Promise((resolve) => {
    const im = new Image();
    const timer = setTimeout(() => resolve(null), timeoutMs);
    im.crossOrigin = "anonymous";
    im.onload = () => {
      clearTimeout(timer);
      try {
        if (!ctx2d || ctx2d.c.width !== cols || ctx2d.c.height !== rows) {
          const c = document.createElement("canvas"); c.width = cols; c.height = rows;
          const x = c.getContext("2d", { willReadFrequently: true });
          if (!x) return resolve(null);
          ctx2d = { c, x };
        }
        ctx2d.x.drawImage(im, 0, 0, cols, rows);
        const d = ctx2d.x.getImageData(0, 0, cols, rows).data, g: number[] = [];
        for (let i = 0; i < d.length; i += 4) g.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        resolve(g);
      } catch { resolve(null); }
    };
    im.onerror = () => { clearTimeout(timer); resolve(null); };
    im.src = url;
  });
}
