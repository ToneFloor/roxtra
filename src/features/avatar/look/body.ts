// Checks the body sizes and colors a user types. What is not allowed is refused with a reason, never pulled to the nearest allowed value.
import { SCALE_LABEL } from "./groups";
import { normHex } from "./read";
import type { PaletteEntry, Rules, ScaleKey, ScaleRule, Scales } from "./types";

const STEP = 0.01, rule = (min: number, max: number): ScaleRule => ({ min, max, increment: STEP });
/** Roblox's own, December 2026. It has none for depth. */
export const FALLBACK_SCALE_RULES: Readonly<Partial<Record<ScaleKey, Readonly<ScaleRule>>>> = {
  height: rule(0.9, 1.05), width: rule(0.7, 1), head: rule(0.95, 1), proportion: rule(0, 1), bodyType: rule(0, 1),
};
/** In the order of the sliders. Roblox derives depth from the others. */
export const EDITABLE_SCALES: readonly ScaleKey[] = ["height", "width", "head", "proportion", "bodyType"];

export function scaleRule(k: ScaleKey, rules?: Rules | null): ScaleRule {
  const live = rules?.scales?.[k];
  // Without two real borders no comparison would ever fail, and any value would pass.
  if (live && Number.isFinite(live.min) && Number.isFinite(live.max) && live.min <= live.max) return { min: live.min, max: live.max, increment: live.increment > 0 && Number.isFinite(live.increment) ? live.increment : STEP };
  return { ...(FALLBACK_SCALE_RULES[k] ?? rule(0, 1)) };
}

/** Without the leftovers of binary arithmetic: 0.95, not 0.9500000001. + 0: never -0. */
const tidy = (n: number): number => Number(n.toFixed(6)) + 0;
const read = (typed: string | number): number => typeof typed === "number" ? typed : /^[+-]?(\d+[.,]?\d*|[.,]\d+)$/.test(typed.trim()) ? Number(typed.trim().replace(",", ".")) : NaN;

export function validateScales(input: Partial<Record<ScaleKey, string | number>>, current: Scales, rules?: Rules | null): { ok: boolean; scales: Scales; errors: string[] } {
  const scales = { ...current }, errors: string[] = [];
  for (const k of EDITABLE_SCALES) {
    const typed = input[k];
    if (typed === undefined || typed === null || typed === "") continue;
    const n = read(typed), { min, max, increment } = scaleRule(k, rules), lo = tidy(min), hi = tidy(max);
    if (!Number.isFinite(n)) { errors.push(`${SCALE_LABEL[k]}: "${typed}" is not a number.`); continue; }
    // A border counts even when it lies between two steps.
    const v = [lo, hi].includes(tidy(n)) ? tidy(n) : tidy(Math.round(tidy(n / increment)) * increment);
    if (v < lo || v > hi) errors.push(`${SCALE_LABEL[k]}: ${typed} is not allowed. Roblox takes ${lo} to ${hi}.`);
    else scales[k] = v;
  }
  return { ok: !errors.length, scales, errors };
}

export type ParsedColor = { ok: true; hex: string; brickColorId?: number; name?: string } | { ok: false; error: string };
export function parseColor(text: string, palette: readonly PaletteEntry[] = []): ParsedColor {
  const t = text.trim(), no = (error: string): ParsedColor => ({ ok: false, error });
  const listed = (is: (p: PaletteEntry) => boolean, what: string): ParsedColor => {
    if (!palette.length) return no("Roblox's list of colors is not loaded yet. A hex color like #FF8800 works meanwhile.");
    const p = palette.find(is), hex = normHex(p?.hexColor);
    return p && hex ? { ok: true, hex, brickColorId: p.brickColorId, name: p.name } : no(`${what} is not one of Roblox's body colors.`);
  };
  if (!t) return no("Type a hex color like #FF8800, a BrickColor number like 194, or a color's name.");
  const number = /^brick ?color\s*[:#]?\s*(\d{1,5})$/i.exec(t)?.[1] ?? /^\d{1,4}$/.exec(t)?.[0];
  if (number) return listed((p) => p.brickColorId === Number(number), `BrickColor ${number}`);
  const hex = normHex(t);
  if (hex) return { ok: true, hex };
  if (t.startsWith("#")) return no(`${t} is not a hex color. It takes three or six digits or letters from A to F after the #.`);
  return listed((p) => p.name?.toLowerCase() === t.toLowerCase(), `"${t}"`);
}

export function nameOfHex(hex: string, palette: readonly PaletteEntry[]): string | null {
  const want = normHex(hex);
  return want && (palette.find((p) => normHex(p.hexColor) === want)?.name ?? null);
}
