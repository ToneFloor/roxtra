// Which games cost Robux to enter, for the tag on game cards. No page, no request. paid.feature.ts asks, draws and remembers.

/** The sign or the whole word: "RobuxKing99" is a friend's name. */
export const saysRobux = (text: string): boolean => /\bRobux\b|R\$/.test(text);
/** Roblox refuses 51. */
export const GAMES_BATCH = 50;
export function chunk<T>(a: readonly T[], n: number): T[][] {
  const out: T[][] = [];
  if (n >= 1) for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
  return out;
}
/** The link's own universeId first. A place id is another number: never used. */
export function universeIdOfCard(idAttr: string | null | undefined, href: string | null | undefined): number | null {
  const digits = /[?&]universeId=(\d{1,15})(?=[&#]|$)/.exec(href ?? "")?.[1] ?? /^\d{1,15}$/.exec(idAttr ?? "")?.[0];
  return Number(digits) || null;
}
export function paidPrices(v: unknown): Map<number, number> {
  const rows = (v as { data?: unknown } | null)?.data;
  return new Map((Array.isArray(rows) ? rows : []).flatMap((r: { id?: unknown; price?: unknown } | null) => {
    const price = typeof r?.price === "number" && Number.isFinite(r.price) ? Math.floor(r.price) : 0;
    return typeof r?.id === "number" && price > 0 ? [[r.id, price] as const] : [];
  }));
}
export const playableIds = (v: unknown): Set<number> => new Set((Array.isArray(v) ? v : []).flatMap((r: { universeId?: unknown; isPlayable?: unknown } | null) => (typeof r?.universeId === "number" && r.isPlayable === true ? [r.universeId] : [])));

/** Price 0: looked up, nothing to show. */
export type Known = Map<number, { price: number; at: number }>;
/** The saved memory without what is old or broken. Roblox's scripts can write there. */
export function freshPrices(raw: unknown, now: number, ttl: number): Known {
  const out: Known = new Map();
  if (raw && typeof raw === "object") for (const [key, v] of Object.entries(raw)) {
    const [price, at] = Array.isArray(v) ? v as unknown[] : [];
    if (/^\d{1,15}$/.test(key) && typeof price === "number" && price >= 0 && typeof at === "number" && at <= now && now - at <= ttl) out.set(Number(key), { price, at });
  }
  return out;
}
