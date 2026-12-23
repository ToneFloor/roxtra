// Robux amounts with more to them than the core's `robux`: a sign, a percentage, or short from 100,000.
import { robux, short } from "../../../core/format";

const sign = (n: number): string => (n > 0 ? "+" : n < 0 ? "-" : "");
/** "+R$ 1,200 (+12%)", "-R$ 300 (-5%)", "R$ 0 (0%)" */
export const signed = (diff: number, pct: number | null): string =>
  `${sign(diff)}${robux(Math.abs(diff))}${pct === null ? "" : ` (${pct > 0 ? "+" : ""}${Math.round(pct)}%)`}`;

/** A value in a card or a tile: in full below 100,000, "R$ 123.4K" from there. Put the exact amount in the tooltip. */
export const brief = (n: number): string => (n < 100_000 ? robux(n) : `R$ ${short(n)}`);
/** "+8.2%", "-3.0%", "0.0%" */
export const percent = (n: number): string => `${sign(n)}${Math.abs(n).toFixed(1)}%`;
