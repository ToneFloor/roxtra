// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. Roxtra-ref/rogold-deob/src/main-1.js:106185-106231 (zct/xct/yWe: precision cases default/1/2/3/full, Roblox's own style below 10,000), 106233-106245 (Wa: compact, short, truncated, "+"), 111207-111255 (Robux Balance Precision choices and samples)
// Top-bar Robux balance at a chosen precision ("1.23M" instead of Roblox's "1M+"). Pure helpers, unit-tested in
// test/unit/navbal.test.mjs; the page part is content/navbal.ts.

export type Precision = "default" | "1" | "2" | "3" | "full";
export const PRECISIONS: { value: Precision; label: string }[] = [
  { value: "default", label: "Roblox default (1M+)" },
  { value: "1", label: "One decimal (1.2M)" },
  { value: "2", label: "Two decimals (1.23M)" },
  { value: "3", label: "Three decimals (1.234M)" },
  { value: "full", label: "Full number (1,234,567)" },
];
export const isPrecision = (v: unknown): v is Precision => PRECISIONS.some((p) => p.value === v);

/** The balance as the top bar should show it. RoGold Wa: compact short notation, truncated (never rounds up to money you don't have). */
export function formatBalance(n: number, p: Precision, locale?: string): string {
  const v = Math.max(0, Math.trunc(n));
  if (p === "full" || p === "default" || v < 1000) return new Intl.NumberFormat(locale).format(v);
  const o = { notation: "compact", compactDisplay: "short", maximumFractionDigits: Number(p), roundingMode: "trunc" } as Intl.NumberFormatOptions;
  return new Intl.NumberFormat(locale, o).format(v);
}

const UNIT: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9 };

/** What the top bar's own text says about the balance: an exact number ("1,234"), a range ("12K+" = 12,000 to 12,999,
 *  "1.2M+" = 1,200,000 to 1,299,999) or null when the text is not understood (other languages, empty). */
export function parseNavText(text: string | null | undefined): { exact: number } | { min: number; max: number } | null {
  const t = (text ?? "").replace(/\s+/g, "").replace(/^R\$/, "");
  if (/^\d{1,3}(,\d{3})*$|^\d+$/.test(t)) return { exact: Number(t.replace(/,/g, "")) };
  const m = t.match(/^(\d+)(?:\.(\d+))?([KMB])\+?$/i);
  if (!m) return null;
  const unit = UNIT[m[3].toUpperCase()];
  const decimals = m[2]?.length ?? 0;
  const step = unit / 10 ** decimals;
  const min = Math.round(Number(`${m[1]}.${m[2] ?? "0"}`) * unit);
  return { min, max: min + step - 1 };
}

/** True when the top bar's text needs a rewrite: Roblox abbreviated it and the user chose another precision. */
export const needsExact = (text: string | null | undefined, p: Precision): boolean => {
  if (p === "default") return false;
  const r = parseNavText(text);
  return !!r && !("exact" in r);
};

/** A remembered exact balance still matches what the top bar shows (so no new request is needed). */
export function fits(exact: number, text: string | null | undefined): boolean {
  const r = parseNavText(text);
  if (!r) return false;
  return "exact" in r ? r.exact === exact : exact >= r.min && exact <= r.max;
}
