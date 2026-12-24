// The rules of the theme creator, without its page: which part has which fields, changing a pack, colour texts, undo, what differs.
// Nothing here changes the pack it is given.
import { cleanColor, COLOR_TOKENS, parseColor, SIZE_TOKENS, type ThemePack } from "./pack.shared";

export type Shade = "light" | "dark";
type Part = { readonly label: string; readonly colors: readonly string[]; readonly sizes?: readonly string[] };
const part = (label: string, colors: string, ...sizes: string[]): Part => ({ label, colors: colors.split(" "), sizes });

/** The parts of the drawing (picture.ts), the most important colour first. What the drawing can't show stands where it is seen on Roblox. */
export const PARTS: Readonly<Record<string, Part>> = {
  page: part("Background", "background scrollbarTrack scrollbar", "pageWidth"),
  topBar: part("Top bar", "topBar topBarText"),
  sidebar: part("Sidebar", "sidebar sidebarText"),
  panel: part("Panel", "surface border surfaceInset", "radius"),
  card: part("Tiles", "card hover borderStrong", "radius"),
  heading: part("Headings", "textStrong"),
  body: part("Normal text", "text selection selectionText"), // text is what people select
  muted: part("Secondary text", "textMuted"),
  link: part("Links", "link focus"),
  primary: part("Main button", "accent accentText", "radius"),
  button: part("Normal button", "button buttonText hover press focus", "radiusSmall"),
  input: part("Text box", "input inputText inputBorder borderStrong"),
  menu: part("Menu", "surfaceRaised hover"),
  modal: part("Pop-up", "modal"),
  icon: part("Icons", "iconColor"),
  status: part("Success and errors", "success warning danger"),
};
const HOME = new Map<string, string>();
for (const id in PARTS) for (const field of [...PARTS[id]!.colors, ...PARTS[id]!.sizes!]) if (!HOME.has(field)) HOME.set(field, id);
export const partOf = (field: string): string | null => HOME.get(field) ?? null;

/** What each text lies on: `<key>Text` on `<key>`, the rest where Roblox shows it most. */
export const TEXT_ON: Readonly<Record<string, string>> = {
  ...Object.fromEntries(Object.keys(COLOR_TOKENS).filter((k) => k.endsWith("Text")).map((k) => [k, k.slice(0, -"Text".length)])),
  text: "surface", textStrong: "surface", link: "surface", textMuted: "background",
};
/** "topBarText" is "Top bar text". */
export function fieldName(key: string): string {
  const words = key.split(/(?=[A-Z])/).join(" ").toLowerCase();
  return words.slice(0, 1).toUpperCase() + words.slice(1);
}

export const blankPack = (): ThemePack => ({ roxtraTheme: 1, version: "1.0", name: "Untitled theme", author: "A Roxtra user", mode: "both", colors: {}, darkColors: {}, sizes: {}, images: {}, icons: {}, fonts: {} });
// Not structuredClone: that copies the text of every picture too, and undo keeps many packs. A pack holds no lists.
const copy = <T>(v: T): T => v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)])) as T : v;
export const clonePack = (p: ThemePack): ThemePack => copy(p);

/** A pack for one shade always shows that one. */
export function previewModeFor({ mode }: ThemePack, want: Shade): Shade { return mode === "light" || mode === "dark" ? mode : want; }
/** The group of the pack that holds the colours of this shade. */
export const groupOf = (p: ThemePack, shade: Shade): "colors" | "darkColors" => shade === "light" || p.mode !== "both" ? "colors" : "darkColors";
/** "(browser)" and the like are no colours: "" then. */
export function defaultColor(field: string, shade: Shade): string {
  const roblox = COLOR_TOKENS[field];
  return roblox && parseColor(roblox[shade]) ? roblox[shade] : "";
}
// a palette is a plain object: only known keys may be looked up in it
const ownColor = (p: ThemePack, shade: Shade, field: string) => field in COLOR_TOKENS ? p[groupOf(p, shade)]?.[field] : undefined;
export const isSet = (p: ThemePack, shade: Shade, field: string): boolean => Boolean(ownColor(p, shade, field));
export const colorOf = (p: ThemePack, shade: Shade, field: string): string => ownColor(p, shade, field) || defaultColor(field, shade);

/** null, "" or spaces: back to Roblox's own. Answers null for what is no colour or no known key. */
export function setColor(p: ThemePack, shade: Shade, field: string, value: string | null): ThemePack | null {
  const clean = cleanColor(value), wrong = !clean && /\S/.test(value ?? "");
  if (wrong || !(field in COLOR_TOKENS)) return null;
  const next = clonePack(p), palette = next[groupOf(p, shade)] ??= {};
  if (clean) palette[field] = clean;
  else delete palette[field];
  return next;
}
export function setSize(p: ThemePack, key: string, value: number | null): ThemePack | null {
  const range = SIZE_TOKENS[key];
  if (!range) return null;
  const next = clonePack(p), px = Math.round(value ?? NaN);
  delete next.sizes[key];
  if (Number.isFinite(px)) next.sizes[key] = px < range.min ? range.min : px > range.max ? range.max : px;
  return next;
}
/** The colours on screen stay: one dark set is `colors` in a dark pack and `darkColors` in one for both. */
export function setMode(p: ThemePack, mode: ThemePack["mode"]): ThemePack {
  const next = clonePack(p);
  if (mode === p.mode) return next;
  if (p.mode === "both" && mode === "dark") next.colors = next.darkColors ?? {};
  delete next.darkColors;
  if (mode === "both") next.darkColors = p.mode === "dark" ? { ...p.colors } : {};
  next.mode = mode;
  return next;
}

/** #rrggbb without the opacity, "" for no colour. */
export function solid(c: string): string {
  const rgb = parseColor(c)?.slice(0, 3);
  // one number with a 1 in front, so leading zeros stay; that 1 then makes room for the #
  return rgb ? rgb.reduce((n, x) => n * 256 + Math.round(x), 1).toString(16).replace("1", "#") : "";
}
export const toHex = (c: string): string => parseColor(c)?.[3] ? solid(c) : "";
const fade = (c: string, alpha: number): string => { const p = parseColor(c); return !p ? c : alpha >= 1 ? solid(c) : `rgba(${p.slice(0, 3).map(Math.round).join(",")},${+alpha.toFixed(4)})`; };
/** The picked colour, as see-through as the old one. On something solid or invisible it is solid: who picks a colour wants to see it. */
export function withAlphaOf(hex: string, old: string): string {
  const seen = parseColor(old)?.[3];
  return !seen || seen >= 1 ? hex : fade(hex, seen);
}
/** Whole percent, null for no colour. */
export const opacityOf = (c: string): number | null => { const p = parseColor(c); return p && Math.round(p[3] * 100); };
export const withOpacity = (c: string, percent: number): string => fade(c, percent / 100);

type Step = { readonly label: string; readonly pack: ThemePack };
export type History = { readonly past: readonly Step[]; readonly limit: number };
export const newHistory = (limit = 60): History => ({ past: [], limit });
/** `before`: the pack as it was. The same label right after itself is the same step, so a whole drag is one. */
export function record(h: History, before: ThemePack, label: string): History {
  if (h.past.length && h.past[h.past.length - 1]!.label === label) return h;
  const past = h.past.concat({ label, pack: clonePack(before) });
  while (past.length > h.limit) past.shift();
  return { ...h, past };
}
export function undo(h: History): { pack: ThemePack; label: string; history: History } | null {
  const past = [...h.past], step = past.pop();
  if (!step) return null;
  return { label: step.label, pack: clonePack(step.pack), history: { ...h, past } };
}
export const stepLabel = (field: string, part?: string | null, shade?: Shade): string => [field, part, shade].join(" ");

const seen = (c: string) => `${solid(c)} ${opacityOf(c)}`;
/** All the creator can change, as one flat list of names and values. A colour is what is seen, not how it is written: #123 is rgb(17,34,51). */
function flat(p: ThemePack): Map<string, unknown> {
  const all = new Map<string, unknown>([["name", p.name], ["mode", p.mode]]);
  for (const group of ["sizes", "colors", "darkColors"] as const) for (const key in p[group]) {
    const v = p[group]![key]!;
    all.set(`${group}.${key}`, typeof v === "string" ? seen(v) : v);
  }
  return all;
}
/** "name", "mode", "colors.<key>", "darkColors.<key>", "sizes.<key>". */
export function changes(a: ThemePack, b: ThemePack): string[] {
  const was = flat(a), is = flat(b);
  return [...new Set([...was.keys(), ...is.keys()])].filter((k) => was.get(k) !== is.get(k));
}
/** A change of this field that nobody can see. Roblox's own color picked for a field without one counts too; taking that same color out again (Reset) is a change. */
export const unseen = (was: ThemePack, is: ThemePack, shade: Shade, field: string): boolean => !changes(was, is).length
  || (field in COLOR_TOKENS && !isSet(was, shade, field) && seen(colorOf(was, shade, field)) === seen(colorOf(is, shade, field)));
