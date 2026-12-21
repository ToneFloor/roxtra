// One row of Roblox's transaction records, checked and signed.

export type RawTx = {
  id?: number | null; idHash?: string | null; transactionType: string; created: string; isPending?: boolean | null;
  agent?: { id?: number; type?: string; name?: string | null } | null;
  details?: { id?: number | null; name?: string | null; type?: string | null; status?: string | null; place?: { placeId?: number | null; universeId?: number | null; name?: string | null } | null } | null;
  currency?: { amount?: number; type?: string } | null; transactionSubtype?: string | null;
};
export type Tx = {
  key: string; at: number; type: string; subtype: string; name: string; itemId: number | null; itemType: string; counterparty: string; place: string;
  /** Below 0: it left the account. */
  amount: number; currency: string; pending: boolean;
};

const OUT = new Set("Purchase AdSpend DevEx IndividualToGroup RobloxSelectTransfer".split(" "));
const IN = new Set("Sale AffiliateSale AffiliatePayout GroupPayout CurrencyPurchase PremiumStipend EngagementPayout GroupEngagementPayout CSAdjustment AdsRevsharePayout GroupAdsRevsharePayout SubscriptionsRevsharePayout GroupSubscriptionsRevsharePayout PublishingAdvanceRebates LicensingPayment PrivateServerEngagementPayout".split(" "));
export const TX_TYPES: readonly string[] = [...OUT, ...IN, "TradeRobux", "CurrencyTransfer"];
/** Roblox sends some purchases without a minus. For types that go both ways its own sign counts. */
export const signedAmount = (type: string, n: number): number => (OUT.has(type) ? -Math.abs(n) : IN.has(type) ? Math.abs(n) : n);

export function normalise(r: RawTx): Tx | null {
  const at = Date.parse(r?.created), n = r?.currency?.amount;
  if (typeof r?.transactionType !== "string" || !Number.isFinite(at) || typeof n !== "number" || !Number.isFinite(n)) return null;
  const d = r.details;
  return {
    key: r.idHash || String(r.id ?? `${r.transactionType}|${r.created}|${d?.id ?? ""}|${n}`), at, type: r.transactionType, subtype: r.transactionSubtype ?? "",
    name: d?.name ?? "", itemId: typeof d?.id === "number" ? d.id : null, itemType: d?.type ?? "", counterparty: r.agent?.name ?? "", place: d?.place?.name ?? "",
    amount: signedAmount(r.transactionType, n), currency: r.currency?.type ?? "", pending: !!r.isPending,
  };
}
/** Two sales can share time and amount, so only Roblox's own id says that a row came twice. */
export function firstTransaction(r: RawTx, seen: Set<string | number>): boolean {
  const id = r.idHash || r.id;
  if (id === null || id === undefined) return true;
  return !seen.has(id) && !!seen.add(id);
}
/** Newest first, without doubles. */
export function normaliseAll(list: readonly RawTx[]): Tx[] {
  const seen = new Set<string | number>();
  return list.flatMap((r) => { const t = normalise(r); return t && firstTransaction(r, seen) ? [t] : []; }).sort((a, b) => b.at - a.at);
}
