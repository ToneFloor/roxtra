// Reading Roblox's own trade page: by its words and links, because its class names change. Unsure means null, never a guess.

const flat = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
export type TradeList = "Inbound" | "Outbound" | "Completed" | "Inactive";

/** "Items you gave", "Items you will receive", and "Your Offer", "Your Request" where a trade is made: whose side is it? */
export function sideOfHeading(text: string): "give" | "get" | null {
  const t = flat(text).toLowerCase();
  if (t.length > 40 || !/^(items? you|your (offer|request))\b/.test(t)) return null;
  return /\b(gave|give|giving|offer(ed|ing)?)\b/.test(t) ? "give" : /\b(received?|receiving|get|got|getting|request(ed)?)\b/.test(t) ? "get" : null;
}
const TABS: Readonly<Record<string, TradeList>> = { received: "Inbound", inbound: "Inbound", sent: "Outbound", outbound: "Outbound", completed: "Completed", closed: "Inactive", inactive: "Inactive" };
export const tabType = (text: string): TradeList | null => { const t = flat(text).toLowerCase(); return Object.hasOwn(TABS, t) ? TABS[t]! : null; };
/** A row's status words, for when no tab says that it is the open one. */
export function tabOfStatus(text: string): TradeList | null {
  const t = normName(text);
  return t === "completed" ? "Completed" : /^(declined|expired|countered|cancell?ed|rejected)$/.test(t) ? "Inactive" : null;
}
/** "R$ 1,234" is 1234. "1.2K" is null: the real amount isn't on the page. So is "1 234" with a plain space: that can be two numbers. */
export function wholeNumber(text: string): number | null {
  const t = text ?? "", n = /\d{1,3}(?:[,.'\u2019\u00a0\u2009\u202f]\d{3})+(?!\d)|\d+/.exec(t);
  return n && !/^(?:\s\d{3}(?!\d)|[,.'\u2019]\d)/.test(t.slice(n.index + n[0].length)) && !/\d[.,]?\d*\s*[kmb]\+?\b/i.test(t) ? Number(n[0].replace(/\D/g, "")) : null;
}
export function assetIdOf(href: string | null | undefined): number | null {
  const n = Number(/\/catalog\/(\d{1,15})(?:[/?#]|$)/i.exec(href ?? "")?.[1]);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** A name the way rows show it. */
export const normName = (s: string | null | undefined): string => flat(s).replace(/^@/, "").toLowerCase();
type Named = { user: { id: number; name?: string; displayName?: string } };
const namesOf = (t: { user: { name?: string; displayName?: string } }): string[] => [...new Set([normName(t.user.name), normName(t.user.displayName)])].filter((n) => n.length >= 3);
export const partnerNames = (trades: readonly { user: { name?: string; displayName?: string } }[]): Set<string> => new Set(trades.flatMap(namesOf));
/** Does the name stand alone in the text? "bob" is not in "Bobby" and "ted" is not in "Completed". Both in small letters. */
const has = (text: string, name: string): boolean => { for (let i = text.indexOf(name); i >= 0; i = text.indexOf(name, i + 1)) if (![text[i - 1], text[i + name.length]].some((c) => /[\p{L}\p{N}_]/u.test(c ?? ""))) return true; return false; };
/** Can this trade's partner be the one in the words beside "Trade with"? Without words nobody is ruled out. */
export const isWith = (t: Named, said: string): boolean => { const low = flat(said).toLowerCase(); return !low || [t.user.name, t.user.displayName].map(normName).some((n) => n && has(low, n)); };
/** Roblox's trade list leaves names out for some users. */
export const namelessUsers = (trades: readonly Named[]): number[] => [...new Set(trades.filter((t) => t.user?.id > 0 && !(t.user.name && t.user.displayName)).map((t) => t.user.id))];

/** Which trade is which row. `rows`: their texts in page order; `trades`: Roblox's list, same order. Two trades with one partner keep their
 *  order; when the page has more or fewer rows for that partner than we have trades, nobody can say which is which: none. Unless the page only shows the first of our trades: then row by row,
 *  without the last rows that would fit just as well if one trade had gone or come in between. */
export function matchRows(rows: readonly string[], trades: readonly { id: number; user: { name: string; displayName?: string } }[]): Map<number, number> {
  const out = new Map<number, number>(), low = rows.map((r) => flat(r).toLowerCase());
  const fits = (k: number, n: number) => !!trades[n] && namesOf(trades[n]).some((name) => has(low[k]!, name));
  if (low.length < trades.length && low.every((_, k) => fits(k, k))) {
    let sure = low.length;
    while (sure && fits(sure - 1, sure)) sure--;
    return new Map(trades.slice(0, sure).map((t, k) => [k, t.id]));
  }
  const hits = trades.map((t) => { const names = namesOf(t); return low.flatMap((r, k) => (names.some((n) => has(r, n)) ? [k] : [])); });
  const sure = hits.map((mine) => { const near = hits.filter((h) => h.some((k) => mine.includes(k))); return near.length === new Set(near.flat()).size; });
  const unsure = new Set<number>();
  trades.forEach((t, n) => {
    const i = hits[n]!.find((k) => !out.has(k));
    if (i !== undefined) { out.set(i, t.id); if (!sure[n]) unsure.add(i); }
  });
  for (const i of unsure) out.delete(i);
  return out;
}
