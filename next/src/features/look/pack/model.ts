// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:186123-186240
// (visual and classic mode, click a part to edit it, "Changed <property>" steps, unsaved-changes guard), 186090-186110 (outline with a label).
// The theme creator without its UI: which fields each part of the preview edits, light and dark apart, undo, and what changed.
import { cleanColor, COLOR_TOKENS, parseColor, SIZE_TOKENS, type Palette, type ThemePack } from "./pack.shared";

export type Shade = "light" | "dark";
export type Part = { readonly label: string; readonly colors: readonly string[]; readonly sizes?: readonly string[] };
/** The first colour is the part's main one. */
export const PARTS: Readonly<Record<string, Part>> = {
  page: { label: "Page", colors: ["background", "scrollbar", "scrollbarTrack", "selection", "selectionText"], sizes: ["pageWidth"] },
  topBar: { label: "Top bar", colors: ["topBar", "topBarText"] },
  sidebar: { label: "Sidebar", colors: ["sidebar", "sidebarText"] },
  panel: { label: "Panel", colors: ["surface", "border", "borderStrong"], sizes: ["radius"] },
  heading: { label: "Heading", colors: ["textStrong"] },
  body: { label: "Body text", colors: ["text"] },
  muted: { label: "Muted text", colors: ["textMuted"] },
  link: { label: "Link", colors: ["link"] },
  card: { label: "Game tile", colors: ["card", "border"], sizes: ["radius"] },
  primary: { label: "Primary button", colors: ["accent", "accentText", "focus"], sizes: ["radius"] },
  button: { label: "Button", colors: ["button", "buttonText", "hover", "press"], sizes: ["radiusSmall"] },
  input: { label: "Search box", colors: ["input", "inputText", "inputBorder"] },
  menu: { label: "Menu", colors: ["surfaceRaised", "surfaceInset"] },
  modal: { label: "Dialog", colors: ["modal"] },
  status: { label: "Status colours", colors: ["success", "warning", "danger"] },
  icon: { label: "Mono icons", colors: ["iconColor"] },
};
/** Text and what it lies on, for the contrast under a field. */
export const TEXT_ON: Readonly<Record<string, string>> = {
  textStrong: "background", text: "surface", textMuted: "background", link: "background", accentText: "accent", buttonText: "button",
  inputText: "input", topBarText: "topBar", sidebarText: "sidebar", selectionText: "selection",
};
export const partOf = (field: string): string | null => Object.entries(PARTS).find(([, p]) => p.colors.includes(field) || p.sizes?.includes(field))?.[0] ?? null;
/** "topBarText" reads as "Top bar text". */
export const words = (field: string): string => field.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`).replace(/^./, (c) => c.toUpperCase());

export const blankPack = (): ThemePack => ({ roxtraTheme: 1, name: "My theme", author: "Me", version: "1.0", mode: "both", colors: {}, darkColors: {}, sizes: {}, fonts: {}, images: {}, icons: {} });
export const clonePack = (p: ThemePack): ThemePack => structuredClone(p);

/** A pack for one mode always shows that mode. */
export const previewModeFor = (p: ThemePack, want: Shade): Shade => p.mode === "both" ? want : p.mode;
export const paletteOf = (p: ThemePack, shade: Shade): Palette => p.mode === "both" && shade === "dark" ? p.darkColors ?? {} : p.colors;
/** Roblox's own colour, "" when the browser decides (scroll bar, selected text). */
export const defaultColor = (field: string, shade: Shade): string => { const d = COLOR_TOKENS[field]?.[shade] ?? ""; return d.startsWith("(") ? "" : d; };
export const colorOf = (p: ThemePack, shade: Shade, field: string): string => paletteOf(p, shade)[field] ?? defaultColor(field, shade);
export const isSet = (p: ThemePack, shade: Shade, field: string): boolean => field in paletteOf(p, shade);

/** A new pack. Empty or null goes back to Roblox's colour. Null: not a colour, or no such field. */
export function setColor(p: ThemePack, shade: Shade, field: string, value: string | null): ThemePack | null {
  const v = value?.trim() ? cleanColor(value) : "";
  if (!COLOR_TOKENS[field] || v === null) return null;
  const n = clonePack(p), pal = n.mode === "both" && shade === "dark" ? n.darkColors ??= {} : n.colors;
  if (v) pal[field] = v; else delete pal[field];
  return n;
}
/** A new pack, the number kept in range. Null as the value goes back to Roblox's size. */
export function setSize(p: ThemePack, key: string, value: number | null): ThemePack | null {
  const t = SIZE_TOKENS[key];
  if (!t) return null;
  const n = clonePack(p);
  if (value === null || !Number.isFinite(value)) delete n.sizes[key]; else n.sizes[key] = Math.round(Math.min(t.max, Math.max(t.min, value)));
  return n;
}
/** To "both": the colours there are become both sets. From "both": the chosen mode's colours stay. */
export function setMode(p: ThemePack, mode: ThemePack["mode"]): ThemePack {
  const n = clonePack(p);
  if (n.mode === mode) return n;
  if (n.mode === "both" && mode === "dark") n.colors = n.darkColors ?? {};
  if (mode === "both") n.darkColors = n.mode === "dark" ? { ...n.colors } : n.darkColors ?? {}; else delete n.darkColors;
  n.mode = mode;
  return n;
}

/** #rrggbb for a colour picker, "" when nothing can be seen. */
export function toHex(c: string): string {
  const v = parseColor(c);
  return v && v[3] > 0 ? `#${v.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}` : "";
}
/** 0 to 1. */
export const alphaOf = (c: string): number => parseColor(c)?.[3] ?? 1;
export function withAlpha(c: string, alpha: number): string {
  const v = parseColor(c);
  if (!v) return c;
  const [r, g, b] = v.slice(0, 3).map(Math.round);
  return alpha >= 1 ? `#${[r, g, b].map((x) => x!.toString(16).padStart(2, "0")).join("")}` : `rgba(${r},${g},${b},${+alpha.toFixed(3)})`;
}
/** A picker knows no see-through colours, so the old one's alpha stays. */
export const withAlphaOf = (hex: string, old: string): string => { const a = alphaOf(old); return a > 0 && a < 1 ? withAlpha(hex, a) : hex; };

export type History = { readonly past: readonly { readonly pack: ThemePack; readonly label: string }[]; readonly limit: number };
export const newHistory = (limit = 50): History => ({ past: [], limit });
/** Dragging a colour is one step: the same label right after itself adds nothing. */
export const record = (h: History, before: ThemePack, label: string): History => h.past.at(-1)?.label === label ? h : { ...h, past: [...h.past, { pack: clonePack(before), label }].slice(-h.limit) };
export function undo(h: History): { pack: ThemePack; label: string; history: History } | null {
  const last = h.past.at(-1);
  return last ? { pack: clonePack(last.pack), label: last.label, history: { ...h, past: h.past.slice(0, -1) } } : null;
}
/** With the shade, so a light and a dark edit of one field stay two steps. */
export const stepLabel = (field: string, part?: string | null, shade?: Shade): string => `Changed ${part && PARTS[part] ? `${PARTS[part].label}: ` : ""}${field}${shade ? ` (${shade})` : ""}`;

/** The fields that differ, like "darkColors.accent". */
export function changes(a: ThemePack, b: ThemePack): string[] {
  const diff = (x: Record<string, unknown> = {}, y: Record<string, unknown> = {}, at: string) => [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => x[k] !== y[k]).map((k) => at + k);
  return [...(["name", "mode"] as const).filter((k) => a[k] !== b[k]), ...diff(a.colors, b.colors, "colors."), ...diff(a.darkColors, b.darkColors, "darkColors."), ...diff(a.sizes, b.sizes, "sizes.")];
}
