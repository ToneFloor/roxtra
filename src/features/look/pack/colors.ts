// Colours of a theme pack. Packs come from strangers: only plain colour syntax passes, because these texts end up inside CSS.
import { over, ratio, type Rgba } from "../../../ui/color";

const NUM = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)`, PCT = `${NUM}%?`;
const args = (first: string) => String.raw`\(\s*${first}\s*(?:,\s*${PCT}\s*,\s*${PCT}\s*(?:,\s*${PCT}\s*)?|\s+${PCT}\s+${PCT}\s*(?:/\s*${PCT}\s*)?)\)$`;
const RGB = new RegExp(`^rgba?${args(PCT)}`), HSL = new RegExp(`^hsla?${args(`${NUM}(?:deg)?`)}`);

/** #rgb, #rgba, #rrggbb, #rrggbbaa, rgb(), rgba(), hsl(), hsla() with plain numbers, or `transparent`. Else null. */
export function cleanColor(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  return s.length <= 64 && (/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(s) || s === "transparent" || RGB.test(s) || HSL.test(s)) ? s : null;
}

const clamp = (x: number, max: number) => Math.min(max, Math.max(0, x));
/** Red, green, blue 0 to 255 and alpha 0 to 1. */
export function parseColor(c: string): Rgba | null {
  const s = cleanColor(c);
  if (!s) return null;
  if (s === "transparent") return [0, 0, 0, 0];
  if (s[0] === "#") {
    const full = s.length < 6 ? [...s.slice(1)].map((x) => x + x).join("") : s.slice(1), at = (i: number) => parseInt(full.slice(i, i + 2) || "ff", 16);
    return [at(0), at(2), at(4), at(6) / 255];
  }
  const p = s.slice(s.indexOf("(") + 1, -1).split(/[\s,/]+/).filter(Boolean), num = (x = "0", whole = 1) => x.endsWith("%") ? parseFloat(x) / 100 * whole : parseFloat(x);
  const a = p[3] === undefined ? 1 : clamp(num(p[3]), 1);
  if (s.startsWith("rgb")) return [clamp(num(p[0], 255), 255), clamp(num(p[1], 255), 255), clamp(num(p[2], 255), 255), a];
  const hue = ((parseFloat(p[0]!) % 360) + 360) % 360, sat = clamp(num(p[1]), 1), light = clamp(num(p[2]), 1), reach = sat * Math.min(light, 1 - light);
  const part = (n: number) => { const k = (n + hue / 30) % 12; return 255 * (light - reach * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
  return [part(0), part(8), part(4), a];
}

/** WCAG contrast of `fg` on `bg`, with `bg` lying on `base` (the page). Null when one of them is no colour. */
export function contrast(fg: string, bg: string, base = "#ffffff"): number | null {
  const f = parseColor(fg), b = parseColor(bg), p = parseColor(base);
  if (!f || !b || !p) return null;
  const back = over(b, over(p, [255, 255, 255, 1]));
  return ratio(over(f, back), back);
}
/** Black or white, whichever reads better on `bg`. One of the two always reaches 4.5. */
export const readableOn = (bg: string, base?: string): "#000000" | "#ffffff" => (contrast("#ffffff", bg, base) ?? 0) >= (contrast("#000000", bg, base) ?? 0) ? "#ffffff" : "#000000";
