// Sums, filters and the CSV of transactions. Only Robux are added up: another currency is kept apart, never mixed in.
import { byName } from "../../../core/format";
import { csv, dayKey } from "../money/csv";
import type { Tx } from "./parse";

export const isRobux = (t: Tx): boolean => t.currency === "" || t.currency.toLowerCase() === "robux";

/** Days are inclusive, YYYY-MM-DD. Every word of `text` must appear somewhere in the row. */
export type Filter = { from?: string; to?: string; text?: string; type?: string; utc?: boolean };
export function filterTx(list: readonly Tx[], f: Filter): Tx[] {
  const words = (f.text ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((t) => {
    const day = f.from || f.to ? dayKey(t.at, f.utc) : "";
    if ((f.type && f.type !== "all" && t.type !== f.type) || (f.from && day < f.from) || (f.to && day > f.to)) return false;
    const all = words.length ? [t.name, t.counterparty, t.place, t.type, t.subtype, t.itemType].join(" ").toLowerCase() : "";
    return words.every((w) => all.includes(w));
  });
}

type Sum = { count: number; spent: number; earned: number; net: number };
const none = (): Sum => ({ count: 0, spent: 0, earned: 0, net: 0 });
function count(s: Sum, t: Tx): void {
  s.count++;
  if (!isRobux(t)) return;
  s.net += t.amount;
  if (t.amount < 0) s.spent -= t.amount; else s.earned += t.amount;
}
/** `other`: rows in another currency, which are in `count` but not in the sums. */
export type Totals = Sum & { pending: number; other?: number };
export function grandTotals(list: readonly Tx[]): Totals {
  const s: Totals = { ...none(), pending: 0 };
  for (const t of list) { count(s, t); if (t.pending) s.pending++; if (!isRobux(t)) s.other = (s.other ?? 0) + 1; }
  return s;
}

export type Bucket = Sum & { key: string };
function group(list: readonly Tx[], keyOf: (t: Tx) => string): Bucket[] {
  const by = new Map<string, Bucket>();
  for (const t of list) { const key = keyOf(t); let b = by.get(key); if (!b) by.set(key, b = { key, ...none() }); count(b, t); }
  return [...by.values()];
}
const oldest = (a: Bucket, b: Bucket) => a.key.localeCompare(b.key);
export const totalsByDay = (list: readonly Tx[], utc = false): Bucket[] => group(list, (t) => dayKey(t.at, utc)).sort(oldest);
export const totalsByMonth = (list: readonly Tx[], utc = false): Bucket[] => group(list, (t) => dayKey(t.at, utc).slice(0, 7)).sort(oldest);
/** Biggest spending first. One item is one row, by id when Roblox gave one. */
export function totalsByItem(list: readonly Tx[]): (Bucket & { name: string })[] {
  const names = new Map<string, string>(), key = (t: Tx) => (t.itemId !== null ? `#${t.itemId}` : `n:${t.name}`);
  for (const t of list) if (!names.get(key(t))) names.set(key(t), t.name || (t.itemId !== null ? `Item ${t.itemId}` : "(unknown)"));
  return group(list, key).map((b) => ({ ...b, name: names.get(b.key) ?? "" })).sort((a, b) => b.spent - a.spent || b.earned - a.earned || byName(a.name, b.name));
}

export const CSV_HEADER = ["Date (UTC)", "Type", "Subtype", "Name", "Item ID", "Item type", "Counterparty", "Place", "Robux", "Currency", "Pending", "ID"];
export const toCsv = (list: readonly Tx[]): string => csv([CSV_HEADER, ...list.map((t) => [new Date(t.at).toISOString(), t.type, t.subtype, t.name, t.itemId, t.itemType, t.counterparty, t.place, t.amount, t.currency, t.pending, t.key])]);
