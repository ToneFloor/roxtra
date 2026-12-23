// Search and filters over the trades that are loaded, and the items seen in them lately.
import { sidesOf, type TradeDetail, type TradeOffer, type Verdict } from "../money/sum";

export type FilterSpec = { query: string; verdict: Verdict | "all"; /** 0: any. Else at least this risk rank. */ minRisk: number };
export const emptyFilter = (): FilterSpec => ({ query: "", verdict: "all", minRisk: 0 });
export const isFiltering = (f: FilterSpec): boolean => !!f.query.trim() || f.verdict !== "all" || f.minRisk > 0;
/** `detail`, `verdict`, `riskRank` are null until they are known. */
export type FilterRow = { tradeId: number; userName: string; displayName?: string; detail: TradeDetail | null; verdict: Verdict | null; riskRank: number | null };
/** Every word must be in a name, an item, an item id or the trade's number. */
export function rowMatches(r: FilterRow, f: FilterSpec): boolean {
  if ((f.verdict !== "all" && r.verdict !== f.verdict) || (f.minRisk > 0 && (r.riskRank ?? -1) < f.minRisk)) return false;
  const words = f.query.toLowerCase().split(/\s+/).filter(Boolean), items = (r.detail?.offers ?? []).flatMap((o) => [...(o.userAssets ?? []).flatMap((a) => [a.name, a.assetId]), ...o.bundles.flatMap((b) => [b.name, b.id])]);
  const all = [r.userName, r.displayName, r.tradeId, ...items].join("\n").toLowerCase();
  return words.every((w) => all.includes(w));
}

/** `bundle`: then `assetId` is the bundle's id. */
export type SeenItem = { assetId: number; name: string; count: number; rap: number; lastAt: string; bundle?: true };
/** What I gave and got last, newest first, each item once. Twelve a side: about six lines of tags in the narrow panel, so the trades stay in sight. */
export function recentItems(trades: readonly { detail: TradeDetail; created: string }[], myId: number | null, cap = 12): { gave: SeenItem[]; got: SeenItem[] } {
  const gave = new Map<string, SeenItem>(), got = new Map<string, SeenItem>();
  const note = (into: Map<string, SeenItem>, o: TradeOffer, lastAt: string) => {
    const add = (key: string, assetId: number, i: { name: string; recentAveragePrice?: number | null }, more?: { bundle: true }) => {
      const s = into.get(key), rap = i.recentAveragePrice ?? 0;
      if (s) { s.count++; s.rap ||= rap; } else into.set(key, { assetId, name: i.name || `#${assetId}`, count: 1, rap, lastAt, ...more });
    };
    for (const a of o.userAssets ?? []) add(`a${a.assetId}`, a.assetId, a);
    for (const b of o.bundles) add(`b${b.id}`, b.id, b, { bundle: true });
  };
  for (const t of [...trades].sort((a, b) => (b.created || "").localeCompare(a.created || ""))) {
    const s = sidesOf(t.detail, myId);
    if (s) { note(gave, s.mine, t.created); note(got, s.theirs, t.created); }
  }
  return { gave: [...gave.values()].slice(0, cap), got: [...got.values()].slice(0, cap) };
}
