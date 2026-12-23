// What a trade is worth to me. One engine for the panel, Roblox's own trade view, the rules and the history, so they can't disagree.
// An amount we can't read makes the result "unknown". It is never counted as 0.
import { many, robux } from "../../../core/format";
import { signed } from "./format";
import { demandLabel, flagsOf, itemWorth, trendLabel, type Basis, type RolimonsItem } from "../rolimons/table";

/** `id`: this one copy, as text. */
export type TradeAsset = { id: string; assetId: number; name: string; serialNumber?: number | null; recentAveragePrice?: number | null };
/** Rolimons lists no bundles: one has a RAP and never a Value. `id`: the bundle, `copy`: this one copy. */
export type TradeBundle = { id: number; copy: string; name: string; serialNumber?: number | null; recentAveragePrice?: number | null };
export type TradeUser = { id: number; name: string; displayName?: string };
/** `robux` null: Roblox didn't give an amount we can read. */
export type TradeOffer = { user: TradeUser; userAssets: TradeAsset[]; bundles: TradeBundle[]; robux: number | null };
export type TradeDetail = { id: number; offers: TradeOffer[]; status?: string };

export const TAX_PERCENT = 30;
/** What arrives of Robux somebody offers. Rounded down, as Roblox does. */
export const robuxAfterTax = (n: number): number => Math.floor((Math.max(0, n) * (100 - TAX_PERCENT)) / 100);

export type Verdict = "win" | "fair" | "loss" | "unknown";
export type Side = { items: number; rap: number; unknownRap: number; value: number; unknownValue: number; robux: number; robuxNet: number; unknownRobux?: true; /** How many of the items are bundles. */ bundles?: number };
export type Price = { rap: number | null; worth: number; bundle?: true | undefined };
/** `receiving`: these Robux come to me, so the fee is taken off (unless the user counts without it). */
export function sideSum(items: readonly Price[], amount: number | null, receiving: boolean, afterTax = true): Side {
  const ok = typeof amount === "number" && Number.isFinite(amount) && amount >= 0, n = ok ? amount : 0;
  const s: Side = { items: items.length, rap: 0, unknownRap: 0, value: 0, unknownValue: 0, robux: n, robuxNet: receiving && afterTax ? robuxAfterTax(n) : n };
  if (!ok) s.unknownRobux = true;
  for (const i of items) {
    if (i.rap) s.rap += i.rap; else s.unknownRap++;
    if (i.worth > 0) s.value += i.worth; else s.unknownValue++;
    if (i.bundle) s.bundles = (s.bundles ?? 0) + 1;
  }
  return s;
}
export const sideTotal = (s: Side, basis: Basis = "rap"): number => s[basis] + s.robuxNet;
/** One side's amount. `gaps`: something in it has no price, so it is a least amount, or not known at all. Never a bare R$ 0. */
export const known = (n: number, gaps: unknown, write: (n: number) => string = robux): string => (!gaps ? write(n) : n ? `at least ${write(n)}` : "Unknown");
/** The one name of each result, wherever a trade is shown. */
export const VERDICT: Readonly<Record<Verdict, string>> = { win: "Win", fair: "Fair", loss: "Loss", unknown: "Can't tell" };
/** How much of a side has no price. Roblox takes no trade with an empty side, so one without items is one that couldn't be read. */
export const gapsOf = (s: Side, basis: Basis): number => (basis === "value" ? s.unknownValue : s.unknownRap) + (s.unknownRobux ? 1 : 0) + (s.items ? 0 : 1);
/** The same in words, for one side or both: "1 bundle not on Rolimons, 2 items without a price". "" when nothing is missing. */
export function gapWords(sides: readonly Side[], basis: Basis): string {
  const sum = (of: (s: Side) => number) => sides.reduce((n, s) => n + of(s), 0), bundles = basis === "value" ? sum((s) => s.bundles ?? 0) : 0;
  const bare = sum((s) => (basis === "value" ? s.unknownValue : s.unknownRap)) - bundles;
  return [sides.some((s) => !s.items) && "a side without items", bundles && `${many(bundles, "bundle")} not on Rolimons`, bare && `${many(bare, "item")} without a price`,
    sides.some((s) => s.unknownRobux) && "Robux that couldn't be read"].filter(Boolean).join(", ");
}

export type Outcome = { basis: Basis; gave: number; got: number; diff: number; /** null when I give nothing. */ pct: number | null; verdict: Verdict };
export function outcome(give: Side, get: Side, basis: Basis, band = 5): Outcome {
  const gave = sideTotal(give, basis), got = sideTotal(get, basis), diff = got - gave, pct = gave > 0 ? (diff / gave) * 100 : null;
  const verdict = pct === null || gapsOf(give, basis) + gapsOf(get, basis) ? "unknown" : pct > band ? "win" : pct < -band ? "loss" : "fair";
  return { basis, gave, got, diff, pct, verdict };
}

/** What we show for one item. `rap`: Roblox's number when we have it, else Rolimons' copy. */
export type ItemInfo = Price & { value: number | null; demand: string | null; trend: string | null; flags: string[] };
export function itemInfo(it: RolimonsItem | undefined, robloxRap: number | null = null): ItemInfo {
  const rap = (robloxRap && robloxRap > 0 ? robloxRap : it?.rap) || null;
  return { value: it?.value ?? null, rap, worth: itemWorth(it, rap).amount, demand: demandLabel(it?.demand ?? null), trend: trendLabel(it?.trend ?? null), flags: flagsOf(it) };
}

/** My offer and theirs, by user id. null when I'm not one of the two: a side is never guessed. */
export function sidesOf(t: TradeDetail, myId: number | null): { mine: TradeOffer; theirs: TradeOffer } | null {
  const [a, b] = t.offers ?? [];
  if (!myId || !a?.user?.id || !b?.user?.id || t.offers.length !== 2 || a.user.id === b.user.id) return null;
  return a.user.id === myId ? { mine: a, theirs: b } : b.user.id === myId ? { mine: b, theirs: a } : null;
}

/** `worthOf`: an item's worth from Rolimons, 0 when unknown. Without it everything is RAP. */
export type PriceOpts = { worthOf?: ((a: TradeAsset) => number) | null; basis?: Basis; /** Default true. */ afterTax?: boolean };
export type Summary = {
  give: Side; get: Side; giveTotal: number; getTotal: number; diff: number; diffPct: number | null; verdict: Verdict; partner: TradeUser | null; basis: Basis;
  giveRapTotal: number; getRapTotal: number; giveValueTotal: number | null; getValueTotal: number | null;
};
export function summarize(t: TradeDetail, myId: number | null, band = 5, o: PriceOpts = {}): Summary | null {
  const s = sidesOf(t, myId), of = o.worthOf;
  if (!s) return null;
  const rapOf = (i: TradeAsset | TradeBundle) => (i.recentAveragePrice && i.recentAveragePrice > 0 ? i.recentAveragePrice : null);
  const side = (x: TradeOffer, receiving: boolean) => sideSum([...(x.userAssets ?? []).map((a) => ({ rap: rapOf(a), worth: of?.(a) ?? 0 })), ...x.bundles.map((b): Price => ({ rap: rapOf(b), worth: 0, bundle: true }))], x.robux ?? null, receiving, o.afterTax);
  const give = side(s.mine, false), get = side(s.theirs, true), basis = of && o.basis !== "rap" ? "value" : "rap", r = outcome(give, get, basis, band);
  return {
    give, get, giveTotal: r.gave, getTotal: r.got, diff: r.diff, diffPct: r.pct, verdict: r.verdict, partner: s.theirs.user, basis,
    giveRapTotal: sideTotal(give), getRapTotal: sideTotal(get), giveValueTotal: of ? sideTotal(give, "value") : null, getValueTotal: of ? sideTotal(get, "value") : null,
  };
}

/** For a row in a list: "W +12%", "L -8%", "Fair", "Can't tell". */
export function chipLabel(o: Pick<Outcome, "verdict" | "pct" | "diff">): string {
  if (o.verdict === "unknown" || o.verdict === "fair") return VERDICT[o.verdict];
  return `${o.verdict === "win" ? "W" : "L"} ${o.pct === null ? signed(o.diff, null) : `${o.pct > 0 ? "+" : ""}${Math.round(o.pct)}%`}`;
}
const ARROW: Readonly<Record<string, string>> = { Lowering: "↘", Unstable: "↕", Stable: "→", Raising: "↗", Fluctuating: "∿" };
export const arrow = (trend: string): string => ARROW[trend] ?? "";
/** Everything we know about an item, for its tooltip. */
export function itemTitle(i: ItemInfo): string {
  return [`Rolimons Value: ${i.value ? robux(i.value) : "none"}`, `RAP: ${i.rap ? robux(i.rap) : "?"}`, i.demand && `Demand: ${i.demand}`, i.trend && `Trend: ${i.trend}`,
    i.flags.length > 0 && `Flags: ${i.flags.join(", ")}`, "Click to open on Rolimons"].filter(Boolean).join("\n");
}
/** The give and get parts of the bar, in percent. Nothing on both sides: half and half. */
export function barSplit(gave: number, got: number): { give: number; get: number } {
  const g = Math.max(0, gave || 0), all = g + Math.max(0, got || 0), give = all ? Math.round((g / all) * 1000) / 10 : 50;
  return { give, get: Math.round((100 - give) * 10) / 10 };
}
