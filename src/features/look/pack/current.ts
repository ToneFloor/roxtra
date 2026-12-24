// "Export current look": the pack worn now, with the user's own Appearance settings laid over it.
import { CORNERS, FONTS } from "../shapes";
import type { Get } from "../streamer/parts";
import { blankPack, clonePack } from "./model";
import { checkCss, contrast, packFile, validatePack, type ThemePack } from "./pack.shared";

const AMOLED = { background: "#000000", surface: "#0a0a0b", surfaceRaised: "#101012", surfaceInset: "#18181b", topBar: "#000000" };

/** Why an import would refuse the file, as download() writes it. */
const refused = (p: ThemePack): string | undefined => validatePack(JSON.stringify(packFile(p), null, 2)).errors[0];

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
    const all = p.css ? `${p.css}\n${css}` : css, [alone] = checkCss(css), [joined] = checkCss(all);
    const why = alone ?? (joined ? `together with the theme's own, ${joined}` : refused({ ...p, css: all }) && "with it, the file is too large for a theme pack");
    if (why) note = `Your Custom CSS was left out: ${why}.`; else p.css = all;
  }
  const no = refused(p);
  return { file: packFile(p), note: no ? `This file can't be imported again. ${no}` : note };
}
