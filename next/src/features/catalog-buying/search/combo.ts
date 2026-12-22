// The shortcut that opens Power Search. Pure.
export type KeyLike = { key: string; code?: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean; isComposing?: boolean };
/** "ctrl+k", "alt+k" or "ctrl+/", as the setting stores them. null: off, or a bare key, which would take typing over. */
export const parseCombo = (s: string): string | null => (/ctrl|alt/.test(s) ? s : null);
/** The keys as people know them: "Ctrl" and "K", on a Mac "Cmd" and "K". */
export const keyNames = (s: string): string[] => s.split("+").map((k) => (k === "ctrl" && navigator.platform.startsWith("Mac") ? "Cmd" : k.charAt(0).toUpperCase() + k.slice(1)));
export const matchesCombo = (e: KeyLike, c: string | null): boolean => {
  const k = e.key?.toLowerCase();
  // Alt+K on a Mac types a symbol or a dead key: then the physical key counts
  return !!k && !e.isComposing && (e.ctrlKey || e.metaKey ? "ctrl+" : "") + (e.altKey ? "alt+" : "") + (e.shiftKey ? "shift+" : "") + (k[1] || k > "~" ? e.code?.slice(3).toLowerCase() : k) === c;
};
