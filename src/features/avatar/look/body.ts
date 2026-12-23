// Typed body scales and colours: checked, never quietly changed into something else.
import { normHex } from "./read";
import type { PaletteEntry, Rules, ScaleKey, ScaleRule, Scales } from "./types";

/** avatar-rules as of 2026-12, until the live ones are here. Depth has no rule: Roblox derives it, we carry it along. */
export const FALLBACK_SCALE_RULES: Readonly<Record<string, ScaleRule>> = {
  height: { min: 0.9, max: 1.05, increment: 0.01 }, width: { min: 0.7, max: 1.0, increment: 0.01 }, head: { min: 0.95, max: 1.0, increment: 0.01 },
  proportion: { min: 0, max: 1, increment: 0.01 }, bodyType: { min: 0, max: 1, increment: 0.01 },
};
export const EDITABLE_SCALES: readonly ScaleKey[] = ["height", "width", "head", "proportion", "bodyType"];
export const scaleRule = (k: ScaleKey, rules?: Rules | null): ScaleRule => rules?.scales?.[k] ?? FALLBACK_SCALE_RULES[k] ?? { min: 0, max: 1, increment: 0.01 };
export function validateScales(input: Partial<Record<ScaleKey, string | number>>, current: Scales, rules?: Rules | null): { ok: boolean; scales: Scales; errors: string[] } {
  const scales = { ...current }, errors: string[] = [];
  for (const k of EDITABLE_SCALES) {
    const raw = input[k];
    if (raw === undefined || raw === "") continue;
    const v = typeof raw === "number" ? raw : raw.trim() ? Number(raw.trim().replace(",", ".")) : NaN, rule = scaleRule(k, rules), step = rule.increment || 0.01;
    const r = Math.round(Math.round(v / step) * step * 1e4) / 1e4;
    if (!Number.isFinite(v)) errors.push(`${k}: "${raw}" is not a number`);
    else if (r < rule.min - 1e-9 || r > rule.max + 1e-9) errors.push(`${k}: ${v} is outside ${rule.min} to ${rule.max}`);
    else scales[k] = r;
  }
  return { ok: !errors.length, scales, errors };
}

export type ParsedColor = { ok: true; hex: string; brickColorId?: number; name?: string } | { ok: false; error: string };
/** "#FF8800", "ff8800", "#f80", "194" or "BrickColor 194", or a colour's name. With # it is always a hex code; one to four digits are a BrickColor. */
export function parseColor(text: string, palette: readonly PaletteEntry[] = []): ParsedColor {
  const t = text.trim();
  if (!t) return { ok: false, error: "Enter a hex color like #FF8800 or a BrickColor number." };
  const from = (e: PaletteEntry | undefined, error: string): ParsedColor => { const hex = e && normHex(e.hexColor); return e && hex ? { ok: true, hex, brickColorId: e.brickColorId, name: e.name } : { ok: false, error: palette.length ? error : "Roblox's list of colors is not loaded yet. Use a hex color like #FF8800." }; };
  const byId = (id: number) => from(palette.find((p) => p.brickColorId === id), `BrickColor ${id} is not in Roblox's allowed palette.`);
  const brick = /^brick\s*color\s*[:#]?\s*(\d{1,5})$/i.exec(t)?.[1];
  if (brick) return byId(Number(brick));
  const hex = normHex(t);
  if (t.startsWith("#")) return hex ? { ok: true, hex } : { ok: false, error: `"${t}" is not a valid hex color.` };
  if (/^\d{1,4}$/.test(t)) return byId(Number(t));
  if (hex) return { ok: true, hex };
  return from(palette.find((p) => p.name.toLowerCase() === t.toLowerCase()), `"${t}" is not a hex color, a BrickColor number or a palette color name.`);
}
/** Its name, when Roblox's palette has exactly this colour. */
export const nameOfHex = (hex: string, palette: readonly PaletteEntry[]): string | null => palette.find((p) => normHex(p.hexColor) === normHex(hex))?.name ?? null;
