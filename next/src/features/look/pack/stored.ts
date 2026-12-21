// What is saved for a theme pack, and the mark that says which rules its CSS was made with. Tiny: every page reads it.
/** chrome.storage.local: the CSS a page inserts, and the clean pack behind it. */
export const PACK_CSS_KEY = "roxtra.themeCss", PACK_KEY = "roxtra.themePack";
/** `mode`: the Roblox mode the pack needs, "" for either. */
export type StoredCss = { css: string; mode: "" | "light" | "dark"; name: string };

/** Ends the first line of the CSS. Raise the number when compile.ts or css.ts gets a rule that packs people already wear must follow. */
export const STAMP = " (2) */";
export const isCurrent = (css: string): boolean => css.slice(0, 120).split("\n")[0]!.endsWith(STAMP);
