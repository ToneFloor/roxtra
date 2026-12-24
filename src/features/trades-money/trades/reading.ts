// The rules for reading Roblox's trades page: its tabs, links and numbers, and which trade is which row. Unsure means null or nothing, never a guess.

/** Roblox's tabs, in the order they always stand in. Their words are translated. */
export const LISTS = ["Inbound", "Outbound", "Completed", "Inactive"] as const;
export type TradeList = (typeof LISTS)[number];

const hrefOf = (a: Element | null): string => a?.getAttribute("href") ?? "";
/** The user a link to a profile leads to. */
export const userIn = (a: Element | null): number | null => Number(/\/users\/(\d{1,15})\//.exec(hrefOf(a))?.[1]) || null;
/** The item or bundle a link leads to. `id` 0: the link says none. */
export function itemIn(a: Element | null): { id: number; bundle: boolean } {
  const m = /\/(catalog|bundles)\/(\d{1,15})(?!\d)/.exec(hrefOf(a));
  return { id: Number(m?.[2] ?? 0), bundle: m?.[1] === "bundles" };
}
/** "1,234", "1.234" and "1 234" are 1234, as each language writes it. "1.2K" is null: the real amount isn't there. */
export function wholeNumber(text: string | null | undefined): number | null {
  const t = (text ?? "").trim();
  return /^(\d+|\d{1,3}([.,'\u2019\s]\d{2,3})*[.,'\u2019\s]\d{3})$/.test(t) ? Number(t.replace(/\D/g, "")) : null;
}

/** Roblox's trade list leaves names out for some users. */
export const namelessUsers = (trades: readonly { user: { id: number; name?: string; displayName?: string } }[]): number[] => [...new Set(trades.filter((t) => t.user?.id > 0 && !(t.user.name && t.user.displayName)).map((t) => t.user.id))];

/** Which of the `m` trades each of the `n` rows is. Both are in Roblox's order, and each can have some that the other lacks. A pair counts only when it is part
 *  of every longest way to lay the two side by side: with one row for two trades of one partner, nobody can say which one it is. */
export function sureMatches(n: number, m: number, same: (row: number, trade: number) => boolean): Map<number, number> {
  const table = () => Array.from({ length: n + 1 }, () => new Uint16Array(m + 1)), above = table(), below = table(), out = new Map<number, number>();
  const fit = Array.from({ length: n }, (_, i) => Uint8Array.from({ length: m }, (_, j) => Number(same(i, j))));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) above[i]![j] = Math.max(above[i - 1]![j]!, above[i]![j - 1]!, above[i - 1]![j - 1]! + fit[i - 1]![j - 1]!);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) below[i]![j] = Math.max(below[i + 1]![j]!, below[i]![j + 1]!, below[i + 1]![j + 1]! + fit[i]![j]!);
  const most = below[0]![0]!;
  for (let i = 0; i < n; i++) {
    const can: number[] = [];
    let without = false;
    for (let j = 0; j <= m; j++) {
      if (above[i]![j]! + below[i + 1]![j]! === most) without = true;
      if (fit[i]![j] && above[i]![j]! + 1 + below[i + 1]![j + 1]! === most) can.push(j);
    }
    if (!without && can.length === 1) out.set(i, can[0]!);
  }
  return out;
}
