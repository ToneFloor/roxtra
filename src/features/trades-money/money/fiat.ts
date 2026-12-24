// What Robux are worth in real money: the rates, the sums and the words. And reading an amount the way Roblox writes it.
export type Mode = "off" | "buy" | "premium" | "devex";
type Way = Exclude<Mode, "off">;
/** The same words as the choices of `money.mode`. */
const SAYS: Record<Way, string> = { buy: "Cost to buy these Robux", premium: "Cost to buy with the Premium bonus", devex: "DevEx cash-out value" };
const isWay = (v: unknown): v is Way => typeof v === "string" && Object.hasOwn(SAYS, v);
export const isMode = (v: unknown): v is Mode => v === "off" || isWay(v);

/** Dollars per Robux: 400 for $5, with Premium 440. DevEx: Roblox's published rate, for when its own answer is missing. */
export const RATE_USD = { buy: 0.0125, premium: 0.011363636363636364, devexFallback: 0.0038 } as const;

/** Units per US dollar on 23 December 2026, six digits. Source: github.com/fawazahmed0/exchange-api (CC0), version 2026.12.23; each one is
 *  within 1% of open.er-api.com a day later. */
export const FX: Readonly<Record<string, number>> = {
  USD: 1, EUR: 0.936117, GBP: 0.783424, CAD: 1.43619, AUD: 1.54095, NZD: 1.86411, JPY: 161.682, CNY: 6.70728, HKD: 7.83704, KRW: 1338.93, INR: 92.8601,
  IDR: 18433.5, PHP: 64.2583, THB: 34.1514, VND: 26108.1, MYR: 4.1768, SGD: 1.30194, TWD: 33.1252, BRL: 5.65946, MXN: 19.9794, ARS: 1627.48,
  CLP: 1017.04, COP: 3477.25, PEN: 3.47935, CHF: 0.865811, SEK: 10.5413, NOK: 9.95563, DKK: 6.99789, PLN: 4.15843, CZK: 22.8945, HUF: 344.26,
  RON: 5.00708, TRY: 51.4922, ILS: 3.33556, AED: 3.6725, SAR: 3.75, ZAR: 17.8651, EGP: 53.8006, NGN: 1396.46, KES: 130.269, UAH: 45.1023, RUB: 82.674,
};
export const FX_DATE = "December 2026";
export const currencyOk = (code: unknown): code is string => typeof code === "string" && Object.hasOwn(FX, code);

/** Between a quarter and about five times today's rate. A percent (0.35) or a zero is outside. */
const believed = (n: unknown): n is number => typeof n === "number" && n >= 0.001 && n <= 0.02;
/** Roblox calls it a percent, but it is dollars per Robux. */
export function parseDevexInfo(answer: unknown): number | null {
  const n = (answer as { conversionPercent?: unknown } | null | undefined)?.conversionPercent;
  return believed(n) ? n : null;
}
export const usdRate = (mode: Way, live?: number | null): number => mode !== "devex" ? RATE_USD[mode] : believed(live) ? live : RATE_USD.devexFallback;

/** `value`: the amount in `code`. `perRobux`: one Robux in it. `live`: at the DevEx rate Roblox gave. */
export type Conversion = { value: number; code: string; perRobux: number; mode: Way; live: boolean };
export function convert(robux: number, mode: Way, code: string, live?: number | null): Conversion | null {
  if (!Number.isFinite(robux) || robux < 0 || !isWay(mode) || !currencyOk(code)) return null;
  const perRobux = usdRate(mode, live) * FX[code]!;
  return { value: robux * perRobux, code, perRobux, mode, live: mode === "devex" && believed(live) };
}

/** Groups of three (only fixed spaces join them: "50 45" is two prices), or digits without marks, or shortened. */
const AMOUNT = /^\s*(?:r\$|robux)?\s*(?:(\d{1,3}(?:([,.\u00a0\u202f])\d{3})(?:\2\d{3})*|\d{1,12})|(\d+(?:[.,]\d+)?)\s*([kmb]))(\+?)\s*(?:r\$|robux)?\s*$/i;
const TIMES: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9 };
/** `approx`: Roblox rounded it. null: not one clear amount. */
export function parseRobuxAmount(text: string | null | undefined): { value: number; approx: boolean } | null {
  const m = AMOUNT.exec(text ?? "");
  if (!m) return null;
  const [, whole, , cut, unit, plus] = m;
  const value = whole ? Number(whole.replace(/\D/g, "")) : Math.round(Number(cut!.replace(",", ".")) * TIMES[unit!.toLowerCase()]!);
  return Number.isSafeInteger(value) ? { value, approx: !whole || !!plus } : null;
}

/** `exact`: three digits that count, however small or large it is. */
function money(value: number, code: string, locale: string, exact: boolean): string {
  const style = { style: "currency", currency: code } as const, usual = new Intl.NumberFormat(locale, style), digits = usual.resolvedOptions().maximumFractionDigits ?? 2;
  const size = Math.abs(value);
  if (!size || !(exact || size < (digits ? 0.1 : 1))) return usual.format(value); // from ten cents on, cents say enough
  return new Intl.NumberFormat(locale, { ...style, minimumFractionDigits: digits, maximumFractionDigits: Math.min(20, Math.max(digits, 2 - Math.floor(Math.log10(size)))) }).format(value);
}
export const formatMoney = (value: number, code: string, locale = "en-US"): string => Number.isFinite(value) ? money(value, code, locale, false) : "";

/** The parts of a tip, which reads "main. sub. note." */
export function describe(c: Conversion, approx = false, locale = "en-US"): { main: string; sub: string; note: string } {
  const amount = formatMoney(c.value, c.code, locale);
  return {
    main: approx ? `about ${amount}` : amount,
    sub: `${SAYS[c.mode]}, at ${money(c.perRobux, c.code, locale, true)} per Robux`,
    note: [
      approx && "Roblox shows this number rounded, so this is not exact",
      c.mode === "devex" && (c.live ? "The rate is Roblox's current one" : "Roblox's rate couldn't be read, so this uses a default one"),
      c.code !== "USD" && `Exchange rates are from ${FX_DATE} and don't update`,
    ].filter(Boolean).join(". "),
  };
}
