// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:186123-186240 (CB: "Theme Creator Mode" visual/classic switch, [data-editor-target] hover + click selection, "Changed <property>" history entries, unsaved-changes guard), 186090-186110 (editor overlay: hover/selected outline with a label)
// Pure model of the Theme creator (Appearance > Theme packs): which theme-pack fields each clickable part of the preview edits,
// reading/writing a field for the light or dark palette, an undo history, and what changed. The UI is shared/themeCreatorUi.ts.
// RoGold edits its own theme format (gradients, drag handles, cosmetics); this keeps the model (click a part -> its properties ->
// edit with live preview -> undo) and writes ROXTRA theme packs, which still pass validatePack() before anything is stored.
import { COLOR_TOKENS, SIZE_TOKENS, cleanColor, parseColor, type ThemePack } from "./themePack";

export type CreatorMode = "visual" | "classic";
export type PreviewMode = "light" | "dark";
export type Part = { label: string; colors: string[]; sizes?: string[] };

/** Clickable parts of the creator's preview -> the pack fields they edit (first colour = the part's main colour). */
export const PARTS: Record<string, Part> = {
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

/** Text colour -> the background it sits on (for the contrast hint next to the field). */
export const TEXT_ON: Record<string, string> = {
  textStrong: "background", text: "surface", textMuted: "background", link: "background", accentText: "accent", buttonText: "button",
  inputText: "input", topBarText: "topBar", sidebarText: "sidebar", selectionText: "selection",
};

export const blankPack = (): ThemePack => ({ roxtraTheme: 1, name: "My theme", author: "Me", version: "1.0", mode: "both", colors: {}, darkColors: {}, sizes: {}, fonts: {}, images: {}, icons: {} });
export const clonePack = (p: ThemePack): ThemePack => JSON.parse(JSON.stringify(p)) as ThemePack;

/** The palette a preview mode reads and writes: darkColors only for a "both" pack in dark mode. */
export function paletteOf(p: ThemePack, mode: PreviewMode): Record<string, string> {
  if (p.mode === "both" && mode === "dark") return p.darkColors ?? {};
  return p.colors;
}
/** The mode the preview must show for this pack (a one-mode pack always shows its own mode). */
export const previewModeFor = (p: ThemePack, want: PreviewMode): PreviewMode => (p.mode === "both" ? want : p.mode);

/** Roblox's default for a token in a mode, or "" when the browser decides (scrollbar, selection...). */
export function defaultColor(field: string, mode: PreviewMode): string {
  const t = COLOR_TOKENS[field];
  if (!t) return "";
  const d = mode === "dark" ? t.dark : t.light;
  return d.startsWith("(") ? "" : d;
}
/** The value the preview uses: the pack's own, else Roblox's default. */
export const colorOf = (p: ThemePack, mode: PreviewMode, field: string): string => paletteOf(p, mode)[field] ?? defaultColor(field, mode);
/** True when the pack sets this field itself (in this mode's palette). */
export const isSet = (p: ThemePack, mode: PreviewMode, field: string): boolean => field in paletteOf(p, mode);

/** New pack with one colour set ("" or null clears it back to Roblox's default). Null when the value is not a colour or the field is unknown. */
export function setColor(p: ThemePack, mode: PreviewMode, field: string, value: string | null): ThemePack | null {
  if (!COLOR_TOKENS[field]) return null;
  const v = value == null || value.trim() === "" ? null : cleanColor(value);
  if (value != null && value.trim() !== "" && !v) return null;
  const n = clonePack(p);
  const dark = n.mode === "both" && previewModeFor(n, mode) === "dark";
  const pal = dark ? (n.darkColors ??= {}) : n.colors;
  if (v) pal[field] = v; else delete pal[field];
  return n;
}

/** New pack with a size set (clamped to the token's range; null/NaN clears). Null for an unknown size. */
export function setSize(p: ThemePack, key: string, value: number | null): ThemePack | null {
  const t = SIZE_TOKENS[key];
  if (!t) return null;
  const n = clonePack(p);
  if (value == null || !Number.isFinite(value)) delete n.sizes[key];
  else n.sizes[key] = Math.round(Math.min(t.max, Math.max(t.min, value)));
  return n;
}

/** Switch light/dark/both. Going to "both" keeps the palette as the light one; leaving "both" keeps the palette of the mode chosen. */
export function setMode(p: ThemePack, mode: ThemePack["mode"]): ThemePack {
  const n = clonePack(p);
  if (n.mode === mode) return n;
  if (n.mode === "both" && mode === "dark") n.colors = n.darkColors ?? {};
  if (mode === "both") n.darkColors = n.mode === "dark" ? { ...n.colors } : n.darkColors ?? {};
  else delete n.darkColors;
  n.mode = mode;
  return n;
}

/** #rrggbb for a colour input (alpha dropped, "" when not a solid colour). */
export function toHex(c: string): string {
  const v = parseColor(c);
  if (!v || v[3] === 0) return "";
  return "#" + v.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
}
/** Keep an existing colour's alpha when the colour input (which has none) picks a new hue. */
export function withAlphaOf(hex: string, old: string): string {
  const o = parseColor(old), n = parseColor(hex);
  if (!n) return hex;
  if (!o || o[3] >= 1 || o[3] === 0) return hex;
  return `rgba(${n[0]},${n[1]},${n[2]},${+o[3].toFixed(3)})`;
}

/** The part that owns a field (first match), for selecting the part when a Classic row is focused. */
export function partOf(field: string): string | null {
  for (const [id, part] of Object.entries(PARTS)) if (part.colors.includes(field) || part.sizes?.includes(field)) return id;
  return null;
}

// ───────── history (RoGold: "Changed <property>" entries, newest last) ─────────
export type History = { past: { pack: ThemePack; label: string }[]; limit: number };
export const newHistory = (limit = 50): History => ({ past: [], limit });
/** Remember `before` under `label`; the same label right after itself merges (dragging a colour picker is one step). */
export function record(h: History, before: ThemePack, label: string): History {
  const last = h.past[h.past.length - 1];
  if (last && last.label === label) return h;
  const past = [...h.past, { pack: clonePack(before), label }];
  return { ...h, past: past.slice(-h.limit) };
}
/** Undo: the pack to go back to and the shorter history; null when there is nothing to undo. */
export function undo(h: History): { pack: ThemePack; label: string; history: History } | null {
  const last = h.past[h.past.length - 1];
  return last ? { pack: clonePack(last.pack), label: last.label, history: { ...h, past: h.past.slice(0, -1) } } : null;
}
/** A step label, e.g. "Changed Top bar: topBarText (dark)". The mode keeps light and dark edits of one field apart (they must not merge). */
export const stepLabel = (field: string, part?: string | null, mode?: PreviewMode) => `Changed ${part && PARTS[part] ? PARTS[part].label + ": " : ""}${field}${mode ? ` (${mode})` : ""}`;

/** Fields that differ between two packs (colours per palette, sizes, mode, name), for the unsaved-changes note. */
export function changes(a: ThemePack, b: ThemePack): string[] {
  const out: string[] = [];
  if (a.name !== b.name) out.push("name");
  if (a.mode !== b.mode) out.push("mode");
  const diff = (x: Record<string, unknown> = {}, y: Record<string, unknown> = {}, pre: string) => {
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (x[k] !== y[k]) out.push(pre + k);
  };
  diff(a.colors, b.colors, "colors.");
  diff(a.darkColors, b.darkColors, "darkColors.");
  diff(a.sizes, b.sizes, "sizes.");
  return out;
}
