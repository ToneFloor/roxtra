// Robux to real money. The rates and the exchange table come from RoGold 2.1.2 (Alrovi ApS), used with the owner's permission; not covered
// by ROXTRA's GPL grant. Fixed numbers: the table is a snapshot and does not update. Only the DevEx rate can be read live from Roblox.

export type Mode = "off" | "buy" | "premium" | "devex";
export type Rated = Exclude<Mode, "off">;

/** US dollars per Robux. devexFallback: only while Roblox's own figure can't be read. */
export const RATE_USD = { buy: 0.0125, premium: 0.01136, devexFallback: 0.0038 } as const;
export const FX_DATE = "Sep 2025";
/** Units per US dollar. */
export const FX: Readonly<Record<string, number>> = {
  USD: 1, EUR: 0.857049, GBP: 0.742845, CAD: 1.375032, AUD: 1.531988, NZD: 1.699048, JPY: 147.20031818, CNY: 7.1334, HKD: 7.795532,
  KRW: 1391.496508, INR: 88.197984, IDR: 16466.24734, PHP: 57.191997, THB: 32.4, VND: 26343.521322, MYR: 4.225, SGD: 1.285283,
  TWD: 30.5625, BRL: 5.4211, MXN: 18.682732, ARS: 1333.9887, CLP: 968.32, COP: 4030.439286, PEN: 3.549939, CHF: 0.802507,
  SEK: 9.473402, NOK: 10.064215, DKK: 6.397475, PLN: 3.657178, CZK: 20.974236, HUF: 340.324145, RON: 4.3492, TRY: 41.150177,
  ILS: 3.338455, AED: 3.6725, SAR: 3.752325, ZAR: 17.756687, EGP: 48.5706, NGN: 1536, KES: 129.15, UAH: 41.212691, RUB: 80.498992,
};
export const MODE_LABEL: Readonly<Record<Rated, string>> = { buy: "Cost to buy these Robux", premium: "Cost to buy with the Premium bonus", devex: "DevEx cash-out value" };

export const isMode = (v: unknown): v is Mode => v === "off" || (typeof v === "string" && Object.hasOwn(MODE_LABEL, v));
export const currencyOk = (code: unknown): code is string => typeof code === "string" && Object.hasOwn(FX, code);

/** Roblox's DevEx rate out of developer-exchange/info. Outside 0.001 to 0.02 the answer means something else than we think. */
export function parseDevexInfo(answer: unknown): number | null {
  const v = (answer as { conversionPercent?: unknown } | null)?.conversionPercent;
  return typeof v === "number" && v >= 0.001 && v <= 0.02 ? v : null;
}
export const usdRate = (mode: Rated, live: number | null = null): number => (mode === "devex" ? live ?? RATE_USD.devexFallback : RATE_USD[mode]);

export type Conversion = { robux: number; value: number; code: string; perRobux: number; usdPerRobux: number; mode: Rated; /** Roblox's own rate was used. */ live: boolean };
/** null: not an amount, or a currency we have no rate for. */
export function convert(robux: number, mode: Rated, code: string, live: number | null = null): Conversion | null {
  const fx = currencyOk(code) ? FX[code] : undefined;
  if (typeof robux !== "number" || !Number.isFinite(robux) || robux < 0 || !fx) return null;
  const usdPerRobux = usdRate(mode, live), perRobux = usdPerRobux * fx;
  return { robux, value: robux * perRobux, code, perRobux, usdPerRobux, mode, live: mode === "devex" && live !== null };
}

/** An amount as Roblox writes it: "1,234", "R$ 1,234", "1.234", or rounded, "1.2K+" (approx). null for anything else. */
export function parseRobuxAmount(text: string | null | undefined): { value: number; approx: boolean } | null {
  const all = (text ?? "").replace(/R\$|Robux|\s/gi, ""), t = all.replace(/\+$/, "");
  const cut = /^(\d+)(?:[.,](\d+))?([KMB])$/i.exec(t);
  if (cut) return { value: Math.round(Number(`${cut[1]}.${cut[2] ?? 0}`) * ({ K: 1e3, M: 1e6, B: 1e9 }[cut[3]!.toUpperCase()] ?? NaN)), approx: true };
  return /^(\d{1,3}([,.]\d{3})+|\d{1,12})$/.test(t) ? { value: Number(t.replace(/[,.]/g, "")), approx: t !== all } : null;
}

/** Money text. One Robux is $0.0125, not $0.01: amounts under 0.1 (or under 1 yen) get two more digits. */
export function formatMoney(value: number, code: string, locale = "en-US"): string {
  if (!Number.isFinite(value)) return "";
  const style = { style: "currency", currency: code } as const, d = new Intl.NumberFormat(locale, style).resolvedOptions().maximumFractionDigits ?? 2;
  const tiny = value !== 0 && Math.abs(value) < (d ? 0.1 : 1);
  return new Intl.NumberFormat(locale, { ...style, minimumFractionDigits: d, maximumFractionDigits: tiny ? d + 2 : d }).format(value);
}

export type Tip = { main: string; sub: string; note: string };
/** The money tip: the amount, what the rate means, and what to be careful about. */
export function describe(c: Conversion, approx = false, locale = "en-US"): Tip {
  const rate = new Intl.NumberFormat(locale, { style: "currency", currency: c.code, minimumFractionDigits: 4, maximumFractionDigits: 6 }).format(c.perRobux);
  return {
    main: (approx ? "about " : "") + formatMoney(c.value, c.code, locale),
    sub: `${MODE_LABEL[c.mode]}: R$ 1 = ${rate}`,
    note: [c.code !== "USD" && `Exchange rates are a fixed table from ${FX_DATE}`,
      c.mode === "devex" && (c.live ? "Rate read from Roblox" : "Default rate: Roblox's current one needs you logged in"),
      approx && "Balance is shown rounded by Roblox, so this is approximate"].filter(Boolean).join(". "),
  };
}
