// What the search and the filters above Roblox's grid let through. No page, no request.
import type { Priced } from "../look/cost";

export type Filter = { readonly creator: string; readonly min: number | null; readonly max: number | null; readonly sale: "all" | "on" | "off"; readonly limited: boolean };
export const NONE: Filter = { creator: "", min: null, max: null, sale: "all", limited: false };
/** How many are in use. */
export const inUse = (f: Filter): number => [f.creator.trim(), f.min !== null || f.max !== null, f.sale !== "all", f.limited].filter(Boolean).length;
/** Every word is somewhere in the name, in any order. */
export const named = (name: string, words: string): boolean => { const n = name.toLocaleLowerCase(); return words.toLocaleLowerCase().split(/\s+/).every((w) => n.includes(w)); };
/** A typed price; null: no limit. "abc", "-5" and "1.5" are no limit too. */
export const typedPrice = (v: string): number | null => (/^\s*\d{1,12}\s*$/.test(v) ? Number(v) : null);

export type Facts = Priced & { readonly creator: string };
/** null: Roblox says nothing about it (an outfit, a deleted item). It can't match a filter, and the line above the grid says how many there are. */
export function passes(x: Facts | null, f: Filter): boolean {
  if (!inUse(f)) return true;
  if (!x || x.kind === "unknown" || !x.creator.toLocaleLowerCase().includes(f.creator.trim().toLocaleLowerCase())) return false;
  if (f.limited && x.kind !== "limited") return false;
  if (f.sale !== "all" && (f.sale === "on") !== (x.price !== null)) return false; // no price: it can't be bought, also a Limited nobody sells
  return (f.min === null && f.max === null) || (x.price !== null && x.price >= (f.min ?? 0) && x.price <= (f.max ?? Infinity));
}
