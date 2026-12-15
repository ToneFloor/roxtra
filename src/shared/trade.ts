// Pure trade maths. No DOM, no network. Verified by test/unit/trade.test.mjs.
export type TradeAsset = {
  id: number; assetId: number; name: string;
  serialNumber?: number | null; recentAveragePrice?: number | null; originalPrice?: number | null;
};
export type TradeOffer = { user: { id: number; name: string; displayName?: string }; userAssets: TradeAsset[]; robux: number };
export type TradeDetail = { id: number; offers: TradeOffer[]; created?: string; expiration?: string; status?: string };

export const TAX_PERCENT = 30;
/** Robux you actually receive from an offered amount (floor, as Roblox does). */
export const robuxAfterTax = (robux: number) => Math.floor((Math.max(0, robux) * (100 - TAX_PERCENT)) / 100);

export type Side = {
  items: number; rap: number; unknownRap: number; robux: number; robuxNet: number;
  /** Rolimons-based worth (see rolimons.itemWorth); 0 and unknownValue = items.length when no valueOf was given. */
  value: number; unknownValue: number;
};
/** Worth of one traded item on the Value basis; 0 = nothing known. Supplied by the caller (Rolimons table, RAP fallback). */
export type ValueOf = (a: TradeAsset) => number;
export type PriceOpts = { valueOf?: ValueOf | null; basis?: "rap" | "value" };

/** Value of one offer. `receiving` = the viewer receives this offer, so its Robux is taxed. */
export function sideOf(o: TradeOffer, receiving: boolean, valueOf?: ValueOf | null): Side {
  let rap = 0, unknownRap = 0, value = 0, unknownValue = 0;
  for (const a of o.userAssets ?? []) {
    if (typeof a.recentAveragePrice === "number" && a.recentAveragePrice > 0) rap += a.recentAveragePrice;
    else unknownRap++;
    const v = valueOf ? valueOf(a) : 0;
    if (v > 0) value += v; else unknownValue++;
  }
  const robux = Math.max(0, o.robux ?? 0);
  return { items: o.userAssets?.length ?? 0, rap, unknownRap, value, unknownValue, robux, robuxNet: receiving ? robuxAfterTax(robux) : robux };
}

export const sideTotal = (s: Side, basis: "rap" | "value" = "rap") => (basis === "value" ? s.value : s.rap) + s.robuxNet;

export type Verdict = "win" | "fair" | "loss" | "unknown";
export type Summary = {
  give: Side; get: Side;
  /** Totals on `basis`; diff, diffPct and verdict are computed on these. */
  giveTotal: number; getTotal: number; diff: number; diffPct: number | null;
  verdict: Verdict; partner: TradeOffer["user"] | null;
  basis: "rap" | "value";
  /** Both bases, always (Robux after tax included). Value totals are null when no valueOf was given. */
  giveRapTotal: number; getRapTotal: number; giveValueTotal: number | null; getValueTotal: number | null;
};

/**
 * Which offer is "mine": the one whose user id is `myId`; else the first one.
 * `opts.valueOf` supplies Rolimons-based worth; with it the verdict uses Value unless `opts.basis` is "rap".
 * Without it (Rolimons off or unreachable) everything is RAP exactly as before.
 */
export function summarize(t: TradeDetail, myId: number | null, fairBandPct = 5, opts?: PriceOpts): Summary | null {
  if (!t.offers || t.offers.length < 2) return null;
  let mine = myId != null ? t.offers.findIndex((o) => o.user.id === myId) : 0;
  if (mine < 0) mine = 0;
  const giveO = t.offers[mine], getO = t.offers[mine === 0 ? 1 : 0];
  const vo = opts?.valueOf ?? null;
  const basis = vo && opts?.basis !== "rap" ? "value" : "rap";
  const give = sideOf(giveO, false, vo), get = sideOf(getO, true, vo);
  const giveTotal = sideTotal(give, basis), getTotal = sideTotal(get, basis);
  const diff = getTotal - giveTotal;
  const diffPct = giveTotal > 0 ? (diff / giveTotal) * 100 : null;
  const unknown = basis === "value" ? give.unknownValue + get.unknownValue : give.unknownRap + get.unknownRap;
  let verdict: Verdict;
  if (unknown > 0 && giveTotal + getTotal === 0) verdict = "unknown";
  else if (diffPct === null) verdict = getTotal > 0 ? "win" : "fair";
  else verdict = diffPct > fairBandPct ? "win" : diffPct < -fairBandPct ? "loss" : "fair";
  return {
    give, get, giveTotal, getTotal, diff, diffPct, verdict, partner: getO.user, basis,
    giveRapTotal: sideTotal(give), getRapTotal: sideTotal(get),
    giveValueTotal: vo ? sideTotal(give, "value") : null, getValueTotal: vo ? sideTotal(get, "value") : null,
  };
}

// ── Completed-trade profit / loss (viewer's perspective) ─────────────────────
export type Tally = {
  count: number; wins: number; losses: number; fair: number; unknown: number;
  /** Sum of (received - gave) over trades that have RAP data. Robux received is after the 30% tax. */
  total: number;
  /** Largest single gain / loss among counted trades (0 when none). */
  best: number; worst: number;
};
export const emptyTally = (): Tally => ({ count: 0, wins: 0, losses: 0, fair: 0, unknown: 0, total: 0, best: 0, worst: 0 });

/** Fold summaries into a tally. `null` entries (detail failed to load) are skipped, not counted. */
export function tally(summaries: (Summary | null)[]): Tally {
  const t = emptyTally();
  for (const s of summaries) {
    if (!s) continue;
    t.count++;
    if (s.verdict === "unknown") { t.unknown++; continue; } // no RAP on either side: contributes nothing
    if (s.verdict === "win") t.wins++; else if (s.verdict === "loss") t.losses++; else t.fair++;
    t.total += s.diff;
    if (s.diff > t.best) t.best = s.diff;
    if (s.diff < t.worst) t.worst = s.diff;
  }
  return t;
}

// ── Which side is mine ───────────────────────────────────────────────────────
/** The viewer's offer and the partner's offer. Same rule as summarize(): by user id, else the first offer is "mine". */
export function sidesOf(t: TradeDetail, myId: number | null): { mine: TradeOffer; theirs: TradeOffer } | null {
  if (!t.offers || t.offers.length < 2) return null;
  let mine = myId != null ? t.offers.findIndex((o) => o.user.id === myId) : 0;
  if (mine < 0) mine = 0;
  return { mine: t.offers[mine], theirs: t.offers[mine === 0 ? 1 : 0] };
}

// ── Search + filter of the trade list ────────────────────────────────────────
export type FilterSpec = {
  /** Free text. Every space-separated word must match (user name, display name, trade id, item name or asset id). */
  query: string;
  verdict: Verdict | "all";
  /** 0 = any; otherwise only trades whose risk rank (see tradeRisk.riskRank) is at least this. */
  minRisk: number;
};
export const emptyFilter = (): FilterSpec => ({ query: "", verdict: "all", minRisk: 0 });
export const isFiltering = (f: FilterSpec) => f.query.trim() !== "" || f.verdict !== "all" || f.minRisk > 0;

export type FilterRow = {
  tradeId: number; userName: string; displayName?: string;
  /** null while the trade detail has not loaded (or failed). */
  detail: TradeDetail | null; verdict: Verdict | null;
  /** null = not scored yet. */
  riskRank: number | null;
};

/** Does one row pass the filter? Rows without detail can only match by user name / trade id. */
export function rowMatches(r: FilterRow, f: FilterSpec): boolean {
  if (f.verdict !== "all" && r.verdict !== f.verdict) return false;
  if (f.minRisk > 0 && (r.riskRank === null || r.riskRank < f.minRisk)) return false;
  const words = f.query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay: string[] = [r.userName, r.displayName ?? "", String(r.tradeId)];
  for (const o of r.detail?.offers ?? []) for (const a of o.userAssets ?? []) hay.push(a.name ?? "", String(a.assetId));
  const text = hay.join("\n").toLowerCase();
  return words.every((w) => text.includes(w));
}

// ── Recent trade items ───────────────────────────────────────────────────────
export type SeenItem = { assetId: number; name: string; count: number; rap: number; lastAt: string };
export type RecentItems = { gave: SeenItem[]; got: SeenItem[] };

/** Items from the most recent trades, newest first, one entry per asset (count = copies seen across the trades). */
export function recentItems(trades: { detail: TradeDetail; created: string }[], myId: number | null, cap = 12): RecentItems {
  const ordered = [...trades].sort((a, b) => (b.created || "").localeCompare(a.created || ""));
  const fold = (pick: (s: { mine: TradeOffer; theirs: TradeOffer }) => TradeAsset[]) => {
    const seen = new Map<number, SeenItem>();
    for (const tr of ordered) {
      const sides = sidesOf(tr.detail, myId);
      if (!sides) continue;
      for (const a of pick(sides) ?? []) {
        const cur = seen.get(a.assetId);
        if (cur) { cur.count++; if (!cur.rap && a.recentAveragePrice) cur.rap = a.recentAveragePrice; }
        else seen.set(a.assetId, { assetId: a.assetId, name: a.name || `#${a.assetId}`, count: 1, rap: a.recentAveragePrice ?? 0, lastAt: tr.created });
      }
    }
    return [...seen.values()].slice(0, cap);
  };
  return { gave: fold((s) => s.mine.userAssets), got: fold((s) => s.theirs.userAssets) };
}
