// How many players in one place have nearly the same headshot. Many near twins hint at bots; it is a guess, so whoever shows it says "possible".

/** The most of the 64 places in which two codes may differ and still be the same avatar: the usual limit for codes of this kind (Neal Krawetz, "Looks Like It", 2011). Small-picture compression flips a spot or two on each side; two default avatars differ in far more. */
export const BOT_SIMILARITY = 5;
const GROUP = 20; // about two servers' worth of heads: enough neighbours to see a farm, too few for chance twins
const FEWEST = 40; // two groups: below that one circle of friends decides the verdict
const SOME = 12, LOTS = 35; // percent. A few friends in matching outfits stay under an eighth of the players; at a third and more it is no longer friends

export function hashDistance(a: string, b: string): number {
  let off = 0;
  for (let i = Math.max(a.length, b.length) - 1; i >= 0; i--) if (a[i] !== b[i]) off++;
  return off;
}
const alike = (a: string, b: string) => hashDistance(a, b) <= BOT_SIMILARITY;

/** 8 × 8 greys: is this spot brighter than the average? */
export function aHash(gray: ArrayLike<number>): string {
  const all = Array.from(gray), mean = all.reduce((a, b) => a + b, 0) / all.length;
  return all.map((g) => g > mean ? "1" : "0").join("");
}
/** 9 wide, 8 high: is this spot darker than the one to its right? */
export function dHash(gray: ArrayLike<number>): string {
  let code = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) code += (gray[y * 9 + x] ?? 0) < (gray[y * 9 + x + 1] ?? 0) ? "1" : "0";
  return code;
}

export type BotScore = { sampled: number; bots: number; pct: number; level: "none" | "some" | "lots" | "unknown" };
/** How many of these players have a near twin among their neighbours in the list. Also asked with plain tokens, only to learn if there are enough: that answer comes before any comparing. */
export function scoreBots(hashes: readonly (string | null)[], min = FEWEST): BotScore {
  const list = hashes.filter((x): x is string => !!x), sampled = list.length;
  if (!sampled || sampled < min) return { sampled, bots: 0, pct: 0, level: "unknown" };
  let bots = 0;
  for (let i = 0; i < sampled; i += GROUP) {
    const group = list.slice(i, i + GROUP);
    bots += group.filter((a, x) => group.some((b, y) => x !== y && alike(a, b))).length;
  }
  const pct = bots / sampled * 100;
  return { sampled, bots, pct, level: pct > LOTS ? "lots" : pct > SOME ? "some" : "none" };
}

/** Groups that look alike. The first id without a group starts one and takes everybody within the limit of it. */
export function similarClusters(hashes: readonly { id: number; hash: string | null }[], max = BOT_SIMILARITY): number[][] {
  const out: number[][] = [];
  let left = hashes.flatMap(({ id, hash }) => hash ? [{ id, hash }] : []);
  while (left.length) {
    const first = left[0]!, near = left.map((x) => hashDistance(first.hash, x.hash) <= max);
    const group = left.filter((_, i) => near[i]);
    if (group.length > 1) out.push(group.map((x) => x.id));
    left = left.filter((_, i) => !near[i]);
  }
  return out;
}

/** A picture as cols × rows greys, row by row. null when it can't be read in time; never rejects. */
export function grayGrid(url: string, cols: number, rows: number, ms = 8000): Promise<number[] | null> {
  return new Promise((done) => {
    const img = new Image(), end = (v: number[] | null) => { clearTimeout(late); img.onload = img.onerror = null; done(v); };
    const late = setTimeout(() => { end(null); img.src = ""; }, ms);
    img.crossOrigin = "anonymous"; // another host: without this its pixels can't be read
    img.onerror = () => end(null);
    img.onload = () => {
      try {
        const c = new OffscreenCanvas(cols, rows).getContext("2d")!; // a new one each time: headshots are see-through, the last one would shine through
        c.imageSmoothingQuality = "high";
        c.drawImage(img, 0, 0, cols, rows);
        const { data } = c.getImageData(0, 0, cols, rows);
        end(Array.from({ length: cols * rows }, (_, i) => 0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!));
      } catch { end(null); }
    };
    img.src = url;
  });
}
