// "Looks like bots": bots tend to wear the same avatar, so many near-identical headshots in one place hint at fake players. Only a guess:
// always word it as "possible". Idea from RoValra's bot detector (GPL-3.0).

export const BOT_SIMILARITY = 5; // of 64 bits: at most this many differ in "the same avatar"
const WINDOW = 10; // headshots are compared inside groups of this many, about two servers' worth
const MIN_SAMPLE = 60;

/** Number of differing positions. A missing character counts as different. */
export function hashDistance(a: string, b: string): number {
  let d = Math.abs(a.length - b.length);
  for (let i = Math.min(a.length, b.length); i--;) if (a[i] !== b[i]) d++;
  return d;
}

/** 8x8 grey values to 64 bits: 1 = brighter than the average. */
export function aHash(gray: ArrayLike<number>): string {
  const list = Array.from(gray), mean = list.reduce((n, v) => n + v, 0) / (list.length || 1);
  return list.map((v) => v > mean ? "1" : "0").join("");
}
/** 9x8 grey values to 64 bits: 1 = darker than the pixel to its right. */
export function dHash(gray: ArrayLike<number>): string {
  let out = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) out += gray[y * 9 + x]! < gray[y * 9 + x + 1]! ? "1" : "0";
  return out;
}

export type BotScore = { sampled: number; bots: number; pct: number; level: "none" | "some" | "lots" | "unknown" };
/** Players with a near twin inside their group of ten. null = the picture failed: left out. Under `min` pictures there is no verdict. */
export function scoreBots(hashes: readonly (string | null)[], min = MIN_SAMPLE): BotScore {
  const all = hashes.filter((x): x is string => !!x), sampled = all.length;
  if (sampled < min) return { sampled, bots: 0, pct: 0, level: "unknown" };
  let bots = 0;
  for (let at = 0; at < sampled; at += WINDOW) {
    const group = all.slice(at, at + WINDOW);
    bots += group.filter((a, i) => group.some((b, j) => i !== j && hashDistance(a, b) <= BOT_SIMILARITY)).length;
  }
  const pct = bots / sampled * 100;
  return { sampled, bots, pct, level: pct > 20 ? "lots" : pct > 10 ? "some" : "none" };
}

/** Groups of two or more ids that look like the group's first member. Every id is in one group at most. */
export function similarClusters(hashes: readonly { id: number; hash: string | null }[], max = BOT_SIMILARITY): number[][] {
  let rest = hashes.filter((x): x is { id: number; hash: string } => !!x.hash);
  const out: number[][] = [];
  while (rest.length) {
    const first = rest[0]!, group = rest.filter((x) => x === first || hashDistance(first.hash, x.hash) <= max);
    rest = rest.filter((x) => !group.includes(x));
    if (group.length > 1) out.push(group.map((x) => x.id));
  }
  return out;
}

let canvas: CanvasRenderingContext2D | null = null;
/** A headshot as cols x rows grey values. null when it can't be read (blocked, broken, 8 s). */
export function grayGrid(url: string, cols: number, rows: number, ms = 8000): Promise<number[] | null> {
  return new Promise((done) => {
    const img = new Image(), timer = setTimeout(() => done(null), ms), end = (v: number[] | null) => { clearTimeout(timer); done(v); };
    img.crossOrigin = "anonymous";
    img.onerror = () => end(null);
    img.onload = () => {
      try {
        const c = canvas ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        if (!c) return end(null);
        c.canvas.width = cols; c.canvas.height = rows; // also clears it
        c.drawImage(img, 0, 0, cols, rows);
        const d = c.getImageData(0, 0, cols, rows).data;
        end(Array.from({ length: cols * rows }, (_, i) => 0.299 * d[i * 4]! + 0.587 * d[i * 4 + 1]! + 0.114 * d[i * 4 + 2]!));
      } catch { end(null); }
    };
    img.src = url;
  });
}
