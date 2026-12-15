// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. Roxtra-ref/rogold-deob/src/main-1.js:145671-145790 (rates, rate pick, conversion, labels), 76646-76841 (fixed USD exchange table)
// Robux to real money: pure maths, parsing and formatting. No DOM, no network (the DevEx request lives in content/robuxconv.ts).
//
// Three rate modes, each a price in US dollars per Robux, times a fixed exchange factor for the chosen currency:
//  - buy:     what buying Robux costs (the Robux package price per Robux).                 RoGold constant 0.0125
//  - premium: what buying Robux costs with the Premium monthly bonus (about 10% extra).    RoGold constant 0.01136
//  - devex:   what a creator is paid when cashing Robux out through the Developer Exchange. RoGold constant 0.0038,
//             but RoGold prefers Roblox's own live figure: GET economy.roblox.com/v1/developer-exchange/info -> conversionPercent.
// The buy and premium rates are fixed constants in RoGold too (it does not read a Roblox package list and calls no RoGold
// server for them). The exchange table is RoGold's static snapshot: it does not update, see FX_DATE.

export type Mode = "off" | "buy" | "premium" | "devex";

/** US dollars per Robux. Constants from RoGold 2.1.2. DEVEX_FALLBACK is used only when Roblox's live figure cannot be read. */
export const RATE_USD = { buy: 0.0125, premium: 0.01136, devexFallback: 0.0038 } as const;
/** The live DevEx figure is trusted only inside this range (US dollars per Robux); anything else means the response shape changed. */
export const DEVEX_SANE = { min: 0.001, max: 0.02 } as const;
/** When RoGold's exchange table was taken (its values match mid-September 2025 rates). Shown in the tooltip for non-USD currencies. */
export const FX_DATE = "Sep 2025";

/** Units of each currency per 1 US dollar, copied from RoGold's table. Only currencies Intl can format and people use. */
export const FX: Record<string, number> = {
  USD: 1, EUR: 0.857049, GBP: 0.742845, CAD: 1.375032, AUD: 1.531988, NZD: 1.699048, JPY: 147.20031818, CNY: 7.1334, HKD: 7.795532,
  KRW: 1391.496508, INR: 88.197984, IDR: 16466.24734, PHP: 57.191997, THB: 32.4, VND: 26343.521322, MYR: 4.225, SGD: 1.285283,
  TWD: 30.5625, BRL: 5.4211, MXN: 18.682732, ARS: 1333.9887, CLP: 968.32, COP: 4030.439286, PEN: 3.549939, CHF: 0.802507,
  SEK: 9.473402, NOK: 10.064215, DKK: 6.397475, PLN: 3.657178, CZK: 20.974236, HUF: 340.324145, RON: 4.3492, TRY: 41.150177,
  ILS: 3.338455, AED: 3.6725, SAR: 3.752325, ZAR: 17.756687, EGP: 48.5706, NGN: 1536, KES: 129.15, UAH: 41.212691, RUB: 80.498992,
};

/** Name shown in the settings list for each code (same keys as FX). */
export const CURRENCY_NAMES: Record<string, string> = {
  USD: "US dollar", EUR: "Euro", GBP: "British pound", CAD: "Canadian dollar", AUD: "Australian dollar", NZD: "New Zealand dollar",
  JPY: "Japanese yen", CNY: "Chinese yuan", HKD: "Hong Kong dollar", KRW: "South Korean won", INR: "Indian rupee",
  IDR: "Indonesian rupiah", PHP: "Philippine peso", THB: "Thai baht", VND: "Vietnamese dong", MYR: "Malaysian ringgit",
  SGD: "Singapore dollar", TWD: "New Taiwan dollar", BRL: "Brazilian real", MXN: "Mexican peso", ARS: "Argentine peso",
  CLP: "Chilean peso", COP: "Colombian peso", PEN: "Peruvian sol", CHF: "Swiss franc", SEK: "Swedish krona", NOK: "Norwegian krone",
  DKK: "Danish krone", PLN: "Polish zloty", CZK: "Czech koruna", HUF: "Hungarian forint", RON: "Romanian leu", TRY: "Turkish lira",
  ILS: "Israeli shekel", AED: "UAE dirham", SAR: "Saudi riyal", ZAR: "South African rand", EGP: "Egyptian pound",
  NGN: "Nigerian naira", KES: "Kenyan shilling", UAH: "Ukrainian hryvnia", RUB: "Russian ruble",
};

export const MODE_LABEL: Record<Exclude<Mode, "off">, string> = {
  buy: "Cost to buy these Robux",
  premium: "Cost to buy with the Premium bonus",
  devex: "DevEx cash-out value",
};

export function isMode(v: unknown): v is Mode { return v === "off" || v === "buy" || v === "premium" || v === "devex"; }
export function currencyOk(code: unknown): code is string { return typeof code === "string" && Object.prototype.hasOwnProperty.call(FX, code); }

/** Roblox's live DevEx figure from `developer-exchange/info`, or null when absent or out of range. */
export function parseDevexInfo(resp: unknown): number | null {
  const v = (resp as { conversionPercent?: unknown } | null)?.conversionPercent;
  return typeof v === "number" && Number.isFinite(v) && v >= DEVEX_SANE.min && v <= DEVEX_SANE.max ? v : null;
}

/** US dollars per Robux for a mode. `devexLive` replaces the DevEx constant when Roblox's own figure was read. */
export function usdRate(mode: Exclude<Mode, "off">, devexLive: number | null = null): number {
  if (mode === "premium") return RATE_USD.premium;
  if (mode === "devex") return devexLive ?? RATE_USD.devexFallback;
  return RATE_USD.buy;
}

export type Conversion = { robux: number; value: number; code: string; perRobux: number; usdPerRobux: number; mode: Exclude<Mode, "off">; live: boolean };

/** Robux to money. null for a bad amount (negative, NaN, not finite) or an unknown currency. */
export function convert(robux: number, mode: Exclude<Mode, "off">, code: string, devexLive: number | null = null): Conversion | null {
  if (typeof robux !== "number" || !Number.isFinite(robux) || robux < 0 || !currencyOk(code)) return null;
  const usdPerRobux = usdRate(mode, devexLive);
  const perRobux = usdPerRobux * FX[code];
  return { robux, value: robux * perRobux, code, perRobux, usdPerRobux, mode, live: mode === "devex" && devexLive !== null };
}

/** A Robux amount as shown on the page. Handles "1,234", "R$ 1,234", "1.234" (dot as thousands), and the navbar's rounded forms
 *  "1.2K+" / "3M+" (approx = true: only the leading digits are known). null for anything else ("Free", "Offsale", empty). */
export function parseRobuxAmount(text: string | null | undefined): { value: number; approx: boolean } | null {
  if (!text) return null;
  const t = text.replace(/R\$|Robux/gi, "").replace(/[\s  ]+/g, "").replace(/\+$/, "");
  const abbr = /^(\d+(?:[.,]\d+)?)([KkMmBb])$/.exec(t);
  if (abbr) {
    const mul = { k: 1e3, m: 1e6, b: 1e9 }[abbr[2].toLowerCase() as "k" | "m" | "b"];
    return { value: Math.round(Number(abbr[1].replace(",", ".")) * mul), approx: true };
  }
  if (/^\d{1,3}(?:[,.]\d{3})+$/.test(t)) return { value: Number(t.replace(/[,.]/g, "")), approx: /\+$/.test(text.trim()) };
  if (/^\d{1,12}$/.test(t)) return { value: Number(t), approx: /\+\s*$/.test(text) };
  return null;
}

/** Currency text. Tiny amounts (under 0.1, or under 1 for a currency with no minor unit) keep up to two digits beyond the currency's own
 *  (1 Robux is $0.0125, not "$0.01"); everything else uses the currency's own digits ($0.69, $1.25, ¥1,840). */
export function formatMoney(value: number, code: string, locale = "en-US"): string {
  if (!Number.isFinite(value)) return "";
  const base = new Intl.NumberFormat(locale, { style: "currency", currency: code });
  const d = base.resolvedOptions().maximumFractionDigits ?? 2;
  const small = value !== 0 && Math.abs(value) < (d === 0 ? 1 : 0.1);
  return new Intl.NumberFormat(locale, { style: "currency", currency: code, minimumFractionDigits: d, maximumFractionDigits: small ? d + 2 : d }).format(value);
}

export type Tip = { main: string; sub: string; note: string };

/** The three tooltip lines. main = the money, sub = what the rate means, note = caveats (stale exchange table, fallback DevEx rate). */
export function describe(c: Conversion, approx = false, locale = "en-US"): Tip {
  const rate = new Intl.NumberFormat(locale, { style: "currency", currency: c.code, minimumFractionDigits: 4, maximumFractionDigits: 6 }).format(c.perRobux);
  const notes: string[] = [];
  if (c.code !== "USD") notes.push(`Exchange rates are a fixed table from ${FX_DATE}`);
  if (c.mode === "devex") notes.push(c.live ? "Rate read from Roblox" : "Default rate: Roblox's current one needs you logged in");
  if (approx) notes.push("Balance is shown rounded by Roblox, so this is approximate");
  return {
    main: `${approx ? "about " : ""}${formatMoney(c.value, c.code, locale)}`,
    sub: `${MODE_LABEL[c.mode]}: R$ 1 = ${rate}`,
    note: notes.join(". "),
  };
}
