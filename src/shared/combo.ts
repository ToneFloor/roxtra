// Keyboard shortcut parsing for Power Search, split out of powersearch.ts so the always-on stub (content/powersearch.ts) does not pull the whole search logic into every page.
export type KeyLike = { key: string; code?: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean; isComposing?: boolean };
export type Combo = { mod: boolean; alt: boolean; shift: boolean; key: string };
export function parseCombo(s: string): Combo | null {
  const parts = s.toLowerCase().split("+").map((x) => x.trim()).filter(Boolean);
  const key = parts.pop();
  if (!key || s === "off" || !parts.length) return null; // a bare key is never a shortcut: typing must stay free
  const c: Combo = { mod: parts.includes("ctrl") || parts.includes("cmd"), alt: parts.includes("alt"), shift: parts.includes("shift"), key };
  return c.mod || c.alt ? c : null;
}
export function matchesCombo(e: KeyLike, c: Combo | null): boolean {
  if (!c || e.isComposing || !e.key) return false;
  const mod = !!(e.ctrlKey || e.metaKey);
  const k = e.key.toLowerCase();
  const same = /^[a-z0-9\/]$/.test(k) ? k === c.key : /^[a-z]$/.test(c.key) && e.code === `Key${c.key.toUpperCase()}`; // Mac Alt+K types a symbol: use the physical key then
  return same && mod === c.mod && !!e.altKey === c.alt && !!e.shiftKey === c.shift;
}

