// What other areas may use from Trades and money. Pure functions, plus two boxes that fill themselves: put the element in the page and
// our own feature loads and draws the heavy part when it is almost on screen. Nothing here runs on import.
import { h, type Ctx } from "../../core";
import { send } from "../../core/messages";
import { askPlayer } from "./messages";
import type { Point } from "./money/market";
import type { Tier } from "./money/plus";
import type { RolimonsPlayer } from "./rolimons/table";
import type { RawTx } from "./transactions/parse";

export { csv, csvCell, dayKey, download, type Cell } from "./money/csv";
export { convert, currencyOk, FX_DATE, formatMoney, parseDevexInfo, usdRate, type Conversion, type Mode } from "./money/fiat";
export { percent, signed } from "./money/format";
export { premiumPct, trendPct, windowStats, type Point, type Window } from "./money/market";
export { plusQuote, type Quote, type Tier } from "./money/plus";
export { robuxAfterTax, sideSum, sidesOf, summarize, type Summary, type TradeDetail, type TradeOffer } from "./money/sum";
export { playerLink as rolimonsPlayerLink, type RolimonsItem, type RolimonsPlayer } from "./rolimons/table";
/** For the worker only: the Rolimons table as it was saved last. */
export { savedTable } from "./rolimons/saved";
export { acquiredAt } from "./inventory/rows";
export { firstTransaction, normalise, normaliseAll, type RawTx, type Tx } from "./transactions/parse";

/** Bars and lines on the kit's tokens, with a readout by mouse and keyboard: `const c = (await loadChart()).chart({ label, height }); c.set(data)`. */
export const loadChart = () => import("./chart.shared");
export type { Chart, ChartData, Series } from "./chart.shared";

/** A small button in the page's title line that opens a window: the same line, order and gaps for every area. See page/titleButton.ts. */
export const titleButton = async (...a: Parameters<typeof import("./page/titleButton")["titleButton"]>): Promise<void> => (await import("./page/titleButton")).titleButton(...a);

/** What we were handed for a box. A page script can copy the attribute, but it can't get into this map. */
const boxes = new WeakMap<Element, unknown>();
const box = (kind: string, o: unknown): HTMLElement => { const el = h("div", { [`data-rx-${kind}`]: true }); boxes.set(el, o); return el; };
/** For our own features: the options of a box, or undefined when it isn't one of ours. */
export const boxOf = <T>(el: Element): T | undefined => boxes.get(el) as T | undefined;

/** Item page of a Limited: Rolimons value, demand, resellers and the price chart. */
export type ValueCard = {
  assetId: number; prices: readonly Point[]; volumes: readonly Point[]; rap: number;
  /** The item's catalog details, as you read them. undefined: that failed. */
  details: Promise<{ lowestPrice?: number | null; lowestResalePrice?: number | null; collectibleItemId?: string | null } | undefined>;
};
export const valueCard = (o: ValueCard): HTMLElement => box("value", o);

export type Period = "Day" | "Week" | "Month" | "Year";
/** Whose revenue the view shows. Every function may reject; null means Roblox hides that part from this role. */
export type RevenueSource = {
  /** Part of the file names. */
  label: string;
  /** [value, words]; the first is shown first. */
  types: readonly (readonly [string, string])[];
  /** One page of records, newest first. */
  page(type: string, cursor: string, signal: AbortSignal): Promise<{ data?: RawTx[]; nextPageCursor?: string | null } | null>;
  summary(p: Period, signal: AbortSignal): Promise<{ lines: { key: string; label: string; value: number }[]; pending: number | null } | null>;
  available(signal: AbortSignal): Promise<number | null>;
  /** "Community funds", and in short "Funds". */
  availableLabel: string; availableShort?: string;
  currency: string;
  /** Types that are a loss here although Roblox lists them as income (a payout leaves a community). */
  flip?: readonly string[];
};
/** Community Configure page and Transactions: revenue per day, comparison, categories, best sellers, CSV. */
export const revenueView = (o: RevenueSource): HTMLElement => box("revenue", o);

/** Which Plus discount to show to this viewer, or null. `looking`: see tierFor. */
export const plusTier = async (ctx: Ctx, looking = false): Promise<Tier | null> => (await import("./page/tier")).tierFor(ctx, looking);
/** The window with somebody's whole inventory or favorites: search, sort, categories. It opens at once and closes with `ctx`. */
export const openInventory = async (...[ctx, o]: Parameters<typeof import("./inventory/panel")["openInventory"]>): Promise<unknown> => (await import("./inventory/panel")).openInventory(ctx, o);
/** Somebody's Limiteds as Roblox lists them, or that they are private. Rejects when Roblox gave nothing at all. */
export const limitedsOf = async (...a: Parameters<typeof import("./inventory/limiteds")["limiteds"]>): Promise<import("./inventory/limiteds").Limiteds> => (await import("./inventory/limiteds")).limiteds(...a);
/** Rolimons' value and RAP of a player, or null when there is nothing to show. */
export const rolimonsPlayer = (userId: number): Promise<RolimonsPlayer | null> => send(askPlayer, { userId }).catch(() => null);
export { devexRate } from "./money/devex";
