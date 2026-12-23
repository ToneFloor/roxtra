// The top bar's balance with more digits. Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by
// Roxtra's GPL grant.
export type Precision = "default" | "1" | "2" | "3" | "full";
export const isPrecision = (v: unknown): v is Precision => ["default", "1", "2", "3", "full"].includes(v as string);

/** Cut, never rounded up to Robux you don't have. Not core's `short`: the user picks the digits, and Roblox writes this number in the page's language. */
export function formatBalance(n: number, p: Precision, locale?: string): string {
  const v = Math.max(0, Math.trunc(n));
  const short = { notation: "compact", compactDisplay: "short", maximumFractionDigits: Number(p), roundingMode: "trunc" } as Intl.NumberFormatOptions;
  return new Intl.NumberFormat(locale, p === "full" || p === "default" || v < 1000 ? {} : short).format(v);
}

/** What the text in the top bar says: "1,234" exactly, "12K+" from 12,000 to 12,999. null: not understood. */
export function parseNavText(text: string | null | undefined): { exact: number } | { min: number; max: number } | null {
  const t = (text ?? "").replace(/\s+/g, "").replace(/^R\$/, "");
  if (/^(\d{1,3}(,\d{3})*|\d+)$/.test(t)) return { exact: Number(t.replaceAll(",", "")) };
  const m = /^(\d+(?:\.(\d+))?)([KMB])\+?$/i.exec(t);
  if (!m) return null;
  const unit = 1000 ** ("KMB".indexOf(m[3]!.toUpperCase()) + 1), min = Math.round(Number(m[1]) * unit);
  return { min, max: min + unit / 10 ** (m[2]?.length ?? 0) - 1 };
}
/** Roblox shortened it, and another form was asked for. */
export function needsExact(text: string | null | undefined, p: Precision): boolean {
  const r = p === "default" ? null : parseNavText(text);
  return !!r && !("exact" in r);
}
/** Can this amount still be the one in the top bar? */
export function fits(exact: number, text: string | null | undefined): boolean {
  const r = parseNavText(text);
  return !!r && ("exact" in r ? r.exact === exact : exact >= r.min && exact <= r.max);
}
