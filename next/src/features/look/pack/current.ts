// "Export current look": the pack worn now, with the user's own Appearance settings laid over it.
import { CORNERS, FONTS } from "../appearance";
import type { Get } from "../streamer/parts";
import { blankPack, clonePack } from "./model";
import { checkCss, contrast, packFile, type ThemePack } from "./pack.shared";

const AMOLED = { background: "#000000", surface: "#0a0a0b", surfaceRaised: "#101012", surfaceInset: "#18181b", topBar: "#000000" };

/** `note`: what could not go along. */
export function exportLook(get: Get, worn: ThemePack | null): { file: Record<string, unknown>; note: string } {
  const p = worn ? clonePack(worn) : { ...blankPack(), name: "My ROXTRA look", author: "" }, accent = get("theme.accent"), font = FONTS[get("theme.font")], corner = CORNERS[get("theme.roundness")], width = get("layout.width"), css = get("adv.customCss");
  let note = "";
  if (get("theme.amoled") && !worn) { p.mode = "dark"; delete p.darkColors; Object.assign(p.colors, AMOLED); }
  if (get("theme.accentOn") && /^#[0-9a-f]{6}$/i.test(accent)) {
    const mine = { accent, accentText: (contrast("#ffffff", accent) ?? 0) >= 4.5 ? "#ffffff" : "#000000" };
    Object.assign(p.colors, mine);
    if (p.mode === "both") p.darkColors = { ...p.darkColors, ...mine };
  }
  if (font) p.fonts.body = font;
  if (corner !== undefined) p.sizes.radius = parseFloat(corner);
  if (width !== 100) p.sizes.pageWidth = Math.min(1800, Math.max(900, Math.round(10.4 * width)));
  if (css.trim()) {
    const why = checkCss(css);
    if (why.length) note = `Your Custom CSS was left out: ${why[0]}.`; else p.css = p.css ? `${p.css}\n${css}` : css;
  }
  return { file: packFile(p), note };
}
