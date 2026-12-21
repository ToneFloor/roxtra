// Colours as numbers: how readable one is on another.
export type Rgba = readonly [r: number, g: number, b: number, a: number];

const lin = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
export const lightness = ([r, g, b]: Rgba): number => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const over = (top: Rgba, under: Rgba): Rgba => { const a = top[3]; return [0, 1, 2].map((i) => top[i]! * a + under[i]! * (1 - a)).concat(1) as unknown as Rgba; };
/** WCAG: 1 to 21. Text needs 4.5. */
export const ratio = (x: Rgba, y: Rgba): number => { const a = lightness(x), b = lightness(y); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };

export function hex(c: string): Rgba | null {
  if (!/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c)) return null;
  const full = c.length < 6 ? [...c.slice(1)].map((x) => x + x).join("") : c.slice(1), at = (i: number) => parseInt(full.slice(i, i + 2), 16);
  return [at(0), at(2), at(4), full.length === 8 ? at(6) / 255 : 1];
}
/** Black or white, whichever reads better on `back`. One of the two always reaches 4.5. */
export const onColor = (back: string): "#fff" | "#000" => { const c = hex(back) ?? [0, 0, 0, 1] as const; return ratio(c, [255, 255, 255, 1]) >= 4.5 ? "#fff" : "#000"; };
