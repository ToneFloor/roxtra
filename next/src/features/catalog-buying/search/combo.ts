// The shortcut that opens Power Search. Pure and tiny: it is on every page.
export type KeyLike = { key: string; code?: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean; isComposing?: boolean };
export type Combo = { mod: boolean; alt: boolean; shift: boolean; key: string };
/** "ctrl+k". null: off, or a bare key, which would take typing over. */
export function parseCombo(s: string): Combo | null {
  const parts = s.toLowerCase().split("+").map((x) => x.trim()).filter(Boolean), key = parts.pop(), has = (k: string) => parts.includes(k);
  const c = { mod: has("ctrl") || has("cmd"), alt: has("alt"), shift: has("shift"), key: key ?? "" };
  return key && s !== "off" && (c.mod || c.alt) ? c : null;
}
export function matchesCombo(e: KeyLike, c: Combo | null): boolean {
  if (!c || e.isComposing || !e.key) return false;
  const k = e.key.toLowerCase();
  // Alt+K on a Mac types a symbol: then the physical key counts
  const same = /^[a-z0-9/]$/.test(k) ? k === c.key : /^[a-z]$/.test(c.key) && e.code === `Key${c.key.toUpperCase()}`;
  return same && !!(e.ctrlKey || e.metaKey) === c.mod && !!e.altKey === c.alt && !!e.shiftKey === c.shift;
}
/** "Ctrl+K" for the button's tooltip. "" when it is off. */
export const shortcutLabel = (s: string): string => parseCombo(s) ? s.replace(/^[a-z]|\+[a-z]/g, (x) => x.toUpperCase()) : "";
