// The theme pack: one JSON file that recolours all of Roblox. Format: docs/THEMING.md. A pack comes from a stranger, so everything passes
// validatePack(): plain colours, sizes in range, pictures inside the file or from Roblox's image servers, icons rebuilt, CSS only when it is harmless.
import { cleanColor, contrast, parseColor, readableOn } from "./colors";
import { checkCss, cleanImageUrl, LIMITS } from "./css";
import { recleanSvg, sanitizeSvg, svgText } from "./svg";
import { COLOR_TOKENS, FONT_TOKENS, has, ICON_SLOTS, IMAGE_SLOTS, SIZE_TOKENS } from "./tokens";

export { bracesBalanced, checkCss, cleanImageUrl, decodeCss, LIMITS, preprocessCss } from "./css";
export { cleanColor, contrast, COLOR_TOKENS, FONT_TOKENS, ICON_SLOTS, IMAGE_SLOTS, parseColor, sanitizeSvg, SIZE_TOKENS };

export type Mode = "light" | "dark" | "both";
export type Fit = "cover" | "contain" | "tile" | "stretch";
export type Picture = { url: string; fit?: Fit; position?: string; dim?: number; height?: number };
export type Palette = Record<string, string>;
export type ThemePack = {
  roxtraTheme: 1; name: string; author: string; version: string; description?: string; mode: Mode; colors: Palette; darkColors?: Palette;
  sizes: Record<string, number>; fonts: Record<string, string>; images: Record<string, Picture>; icons: Record<string, { url: string; mono: boolean }>; css?: string;
};
export type CheckResult = { pack: ThemePack | null; errors: string[]; warnings: string[] };

const KEYS = ["roxtraTheme", "name", "author", "version", "description", "mode", "colors", "darkColors", "sizes", "fonts", "images", "icons", "css"];
const FITS: readonly unknown[] = ["cover", "contain", "tile", "stretch"];
const POSITIONS = ["top left", "top", "top right", "left", "center", "right", "bottom left", "bottom", "bottom right"];
/** No bracket, colon, slash or backslash gets through, so a font list can't hold a url() or end its rule. */
const FONTS = /^(?=[^"]*(?:"[^"]*"[^"]*)*$)(?=[^']*(?:'[^']*'[^']*)*$)[A-Za-z0-9 ,"'-]+$/;
const MAX_NOTES = 60, MAX_MS = 2000;

const obj = (v: unknown): Record<string, unknown> | null => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
/** Names and labels: no control characters, no markup. */
const plain = (v: unknown, max: number): string => typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>`\\]/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Measured without line breaks and indents, so a file we saved ourselves fits again: an icon counts as its SVG text, also when it is saved as base64, a third longer. */
const tooBig = (v: unknown): boolean => (JSON.stringify(v, (_, x: unknown) => svgText(x) ?? x) ?? "").length > LIMITS.pack;
/** Anything in, a clean pack out. Bad parts are left out with a note; an error means there is nothing to use.
 *  `worn`: a pack that is already on is never refused for its size, or new safety rules would not reach it. */
export function validatePack(input: unknown, o: { svg?: (source: string) => string | null; now?: () => number; worn?: boolean } = {}): CheckResult {
  const warnings: string[] = [], now = o.now ?? (() => performance.now()), began = now();
  const refuse = (...errors: string[]): CheckResult => ({ pack: null, errors, warnings });
  let raw = input;
  try {
    const huge = typeof input === "string" && input.length > LIMITS.pack * 1.1; // not even read
    if (!huge && typeof input === "string") raw = JSON.parse(input);
    if (huge || !o.worn && tooBig(raw)) return refuse(`The pack is larger than ${LIMITS.pack / 1000} KB.`);
  } catch (e) { return refuse(typeof input === "string" ? `That is not valid JSON: ${String((e as Error).message).slice(0, 120)}` : "The pack couldn't be read."); }
  const p = obj(raw);
  if (!p) return refuse("A theme pack is a JSON object: { \"roxtraTheme\": 1, ... }.");

  let unsaid = 0;
  const note = (text: string) => { if (warnings.length < MAX_NOTES) warnings.push(text.slice(0, 400)); else unsaid++; };
  const errors: string[] = [], name = plain(p.name, LIMITS.name), mode = p.mode as Mode;
  if (p.roxtraTheme !== 1) errors.push("\"roxtraTheme\" must be 1.");
  if (!name) errors.push("\"name\" is missing.");
  if (mode !== "light" && mode !== "dark" && mode !== "both") errors.push("\"mode\" must be \"light\", \"dark\" or \"both\".");
  if (errors.length) return refuse(...errors);
  for (const k of Object.keys(p)) if (!KEYS.includes(k)) note(`Unknown field "${k}" was ignored.`);

  /** The entries of one group whose name we know, each through `read`. */
  const group = <T>(label: string, known: object, what: string, read: (v: unknown, k: string) => T | null): Record<string, T> => {
    const src = obj(p[label]), out: Record<string, T> = {};
    if (p[label] != null && !src) note(`"${label}" must be an object.`);
    for (const [k, v] of Object.entries(src ?? {})) {
      if (!has(known, k)) { note(`${label}.${k}: unknown ${what}, ignored.`); continue; }
      const good = read(v, k);
      if (good !== null) out[k] = good;
    }
    return out;
  };
  const drop = (text: string): null => { note(text); return null; };
  const palette = (label: string) => group(label, COLOR_TOKENS, "color token", (v, k) => cleanColor(v) ?? drop(`${label}.${k}: "${String(v).slice(0, 30)}" is not a color (use #rrggbb, rgb(), hsl() or transparent), ignored.`));

  const pack: ThemePack = {
    roxtraTheme: 1, name, author: plain(p.author, LIMITS.author) || "Unknown", version: plain(p.version, LIMITS.version).replace(/[^0-9A-Za-z.-]/g, "") || "1.0", mode,
    colors: palette("colors"),
    sizes: group("sizes", SIZE_TOKENS, "size token", (v, k) => {
      const t = SIZE_TOKENS[k]!, n = typeof v === "string" ? parseFloat(v) : v;
      return typeof n === "number" && n >= t.min && n <= t.max ? Math.round(n * 10) / 10 : drop(`sizes.${k}: must be a number from ${t.min} to ${t.max} (pixels), ignored.`);
    }),
    fonts: group("fonts", FONT_TOKENS, "font token", (v, k) => typeof v === "string" && v.trim() && v.length <= 200 && FONTS.test(v) ? v.trim() : drop(`fonts.${k}: only font names, commas and (paired) quotes are allowed, ignored.`)),
    images: group("images", IMAGE_SLOTS, "image slot", (v, k) => {
      const from = typeof v === "string" ? { url: v } : obj(v) ?? {}, url = cleanImageUrl(from.url);
      if (!url) return drop(`images.${k}: the image must be a data:image/png|jpeg|webp|gif URL under ${LIMITS.dataImage / 1000} KB or an https://*.rbxcdn.com address; removed.`);
      const out: Picture = { url }, dim = Number(from.dim), height = Number(from.height);
      if (from.fit != null) { if (FITS.includes(from.fit)) out.fit = from.fit as Fit; else note(`images.${k}.fit: use cover, contain, tile or stretch.`); }
      if (from.position != null) { if (POSITIONS.includes(String(from.position))) out.position = String(from.position); else note(`images.${k}.position: use ${POSITIONS.join(", ")}.`); }
      if (from.dim != null) { if (dim >= 0 && dim <= 0.95) out.dim = Math.round(dim * 100) / 100; else note(`images.${k}.dim: a number from 0 to 0.95.`); }
      if (from.height != null) { if (height >= 40 && height <= 400) out.height = Math.round(height); else note(`images.${k}.height: 40 to 400 pixels.`); }
      return out;
    }),
    icons: {},
  };
  const svg = o.svg ?? sanitizeSvg;
  let late = false;
  pack.icons = group("icons", ICON_SLOTS, "icon slot", (v, k) => {
    late ||= now() - began > MAX_MS;
    if (late) return null;
    const from = typeof v === "string" ? v.trim().startsWith("<") ? { svg: v } : { url: v } : obj(v);
    if (!from) return drop(`icons.${k}: give an SVG string or an image URL; removed.`);
    const mono = "mono" in from && typeof from.mono === "boolean" ? from.mono : null;
    if ("svg" in from && typeof from.svg === "string") {
      const url = svg(from.svg);
      return url ? { url, mono: mono ?? /currentcolor/i.test(from.svg) } : drop(`icons.${k}: the SVG couldn't be used (broken, over ${LIMITS.svg / 1000} KB, or nothing safe left); removed.`);
    }
    const given = "url" in from ? from.url : null, ours = svgText(given); // an icon we cleaned before, from a saved pack
    const url = ours === null ? cleanImageUrl(given) : o.svg ? o.svg(ours) : recleanSvg(given as string);
    return url ? { url, mono: mono ?? false } : drop(`icons.${k}: the image must be a data:image/png|jpeg|webp|gif URL or an https://*.rbxcdn.com address; removed.`);
  });
  if (late) return refuse("Checking this pack takes too long. Use simpler icons and try again.");

  if (p.css != null && typeof p.css !== "string") note("\"css\" must be a string; removed.");
  else if (typeof p.css === "string" && p.css.trim()) {
    const why = checkCss(p.css);
    if (why.length) note(`The pack's css was removed: ${why.join("; ")}.`); else pack.css = p.css;
  }
  if (p.darkColors != null) { const dark = palette("darkColors"); if (mode === "both") pack.darkColors = dark; else note("\"darkColors\" is only used with \"mode\": \"both\"; ignored."); }
  const description = plain(p.description, LIMITS.description);
  if (description) pack.description = description;
  // cleaning can make icons longer. What passes here must pass again once it is saved
  if (!o.worn && tooBig(packFile(pack))) return refuse(`The pack is larger than ${LIMITS.pack / 1000} KB once its icons are cleaned.`);
  warnings.push(...contrastWarnings(pack));
  if (unsaid) warnings.push(`And ${unsaid} more like these.`);
  return { pack, errors, warnings };
}

/** What people read, on what, and its name. */
const PAIRS: readonly (readonly [text: string, back: string, what: string])[] = [
  ["textStrong", "background", "Headings on the page"], ["text", "background", "Body text on the page"], ["textMuted", "background", "Muted text on the page"],
  ["textStrong", "surface", "Headings on panels"], ["text", "surface", "Body text on panels"], ["link", "background", "Links"],
  ["accentText", "accent", "Text on accent buttons"], ["buttonText", "button", "Text on normal buttons"], ["inputText", "input", "Text in inputs"],
  ["topBarText", "topBar", "Top bar text"], ["sidebarText", "sidebar", "Sidebar text"], ["textStrong", "card", "Tile text"], ["textStrong", "modal", "Dialog text"],
];
/** Contrast of one colour of a palette on another, Roblox's own for what it leaves out. All lies on the page, the page itself once on white. */
export function contrastOn(pal: Palette, mode: "light" | "dark", fg: string, bg: string): number | null {
  const get = (k: string) => pal[k] ?? COLOR_TOKENS[k]![mode];
  return contrast(get(fg), get(bg), bg === "background" ? undefined : get("background"));
}
export const isLow = (note: string): boolean => note.includes("below the 4.5:1");
/** Pairs that are hard to read. A note, never a refusal. */
export function contrastWarnings(pack: ThemePack): string[] {
  const sets: (readonly ["light" | "dark", Palette])[] = pack.mode === "both" ? [["light", pack.colors], ["dark", pack.darkColors ?? {}]] : [[pack.mode, pack.colors]];
  return sets.flatMap(([m, pal]) => PAIRS.flatMap(([fg, bg, what]) => {
    const r = fg in pal || bg in pal ? contrastOn(pal, m, fg, bg) : null; // both Roblox's own: not the pack's business
    return r !== null && r < 4.5 ? [`${what} (${m}): ${fg} on ${bg} is ${r.toFixed(2)}:1, below the 4.5:1 needed to read easily.`] : [];
  }));
}

/** The colours as they are used: text on the accent always reaches 4.5:1, whatever the pack says. A Buy button nobody can read is not a look. */
export function wornPalette(pal: Palette, mode: "light" | "dark"): Palette {
  if (!pal.accent && !pal.accentText) return pal;
  const get = (k: string) => pal[k] ?? COLOR_TOKENS[k]![mode], accent = get("accent"), page = get("background");
  // always written: left out, the page keeps the text colour that fits its own accent
  return { ...pal, accentText: (contrast(get("accentText"), accent, page) ?? 21) >= 4.5 ? get("accentText") : readableOn(accent, page) };
}

/** A pack as a file people share. Icons go out as SVG text, which every version of ROXTRA reads;
 *  one that cleaning made longer than a new icon may be keeps its address, or the import would drop it. */
export const packFile = (pack: ThemePack): Record<string, unknown> => ({
  ...pack, icons: Object.fromEntries(Object.entries(pack.icons).map(([k, { url, mono }]) => { const svg = svgText(url); return [k, svg === null || svg.length > LIMITS.svg ? { url, mono } : { svg, mono }]; })),
});
