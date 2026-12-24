// The balance in the top bar as text: written with the digits the user wants, and read the way Roblox shortens it ("12K+").
const CHOICES = ["default", "1", "2", "3", "full"] as const;
export type Precision = (typeof CHOICES)[number];
export const isPrecision = (v: unknown): v is Precision => (CHOICES as readonly unknown[]).includes(v);

const UNITS = [["B", 1e9], ["M", 1e6], ["K", 1e3]] as const;
/** Cut, never rounded up: nobody is shown Robux they don't have. The letters are Roblox's own, the marks the reader's: the browser's short form has
 *  other steps in some languages, and older browsers can't cut it. */
export function formatBalance(n: number, p: Precision, locale?: string): string {
  const whole = Math.max(0, Math.trunc(n)), unit = p === "full" || p === "default" ? undefined : UNITS.find(([, size]) => whole >= size);
  if (!unit) return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(whole);
  const parts = 10 ** Number(p);
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(Math.floor(whole / (unit[1] / parts)) / parts) + unit[0];
}

/** `min` to `max`: every balance Roblox writes this way. null: not understood. */
export function parseNavText(text: string | null | undefined): { exact: number } | { min: number; max: number } | null {
  const t = (text ?? "").replace(/\s/g, "").replace(/^R\$/i, "").toUpperCase();
  if (/^(\d+|\d{1,3}(,\d{3})+)$/.test(t)) {
    const exact = Number(t.replaceAll(",", ""));
    return Number.isSafeInteger(exact) ? { exact } : null;
  }
  const m = /^(\d+)(?:\.(\d+))?([KMB])\+?$/.exec(t);
  if (!m) return null;
  const parts = m[2] ?? "", step = UNITS.find(([letter]) => letter === m[3])![1] / 10 ** parts.length, shown = Number(m[1]! + parts), max = (shown + 1) * step - 1;
  return Number.isSafeInteger(step) && Number.isSafeInteger(max) ? { min: shown * step, max } : null;
}
export function needsExact(text: string | null | undefined, p: Precision): boolean {
  return p !== "default" && "min" in (parseNavText(text) ?? {});
}
export function fits(exact: number, text: string | null | undefined): boolean {
  const shown = parseNavText(text);
  if (!shown) return false;
  const [low, high] = "min" in shown ? [shown.min, shown.max] : [shown.exact, shown.exact];
  return low <= exact && exact <= high;
}
