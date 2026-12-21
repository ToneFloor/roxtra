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

const OUT = " Purchase AdSpend DevEx IndividualToGroup RobloxSelectTransfer ";
const IN = " Sale AffiliateSale AffiliatePayout GroupPayout PremiumStipend EngagementPayout GroupEngagementPayout AdsRevsharePayout GroupAdsRevsharePayout SubscriptionsRevsharePayout GroupSubscriptionsRevsharePayout PublishingAdvanceRebates LicensingPayment PrivateServerEngagementPayout ";
/** A purchase is always spent and a sale always earned, whatever sign Roblox sends. For the rest, like adjustments and bought Robux, its own sign counts. */
export const signedAmount = (type: string, n: number): number => (OUT.includes(` ${type} `) ? -Math.abs(n) : IN.includes(` ${type} `) ? Math.abs(n) : n);

export function normalise(r: RawTx): Tx | null {
  const at = Date.parse(r?.created), n = r?.currency?.amount;
  if (typeof r?.transactionType !== "string" || !Number.isFinite(at) || typeof n !== "number" || !Number.isFinite(n)) return null;
  const d = r.details;
  return {
    key: r.idHash || String(r.id || `${r.transactionType}|${r.created}|${d?.id ?? ""}|${n}`), at, type: r.transactionType, subtype: r.transactionSubtype ?? "",
    name: d?.name ?? "", itemId: typeof d?.id === "number" ? d.id : null, itemType: d?.type ?? "", counterparty: r.agent?.name ?? "", place: d?.place?.name ?? "",
    amount: signedAmount(r.transactionType, n), currency: r.currency?.type ?? "", pending: !!r.isPending,
  };
}
/** Two sales can share time and amount, so only Roblox's own id says that a row came twice. */
export function firstTransaction(r: RawTx, seen: Set<string | number>): boolean {
  const id = r.idHash || r.id; // 0 is no id
  if (!id) return true;
  return !seen.has(id) && !!seen.add(id);
}
/** Newest first, without doubles. */
export function normaliseAll(list: readonly RawTx[]): Tx[] {
  const seen = new Set<string | number>(), keys = new Map<string, number>();
  return list.flatMap((r) => {
    const t = normalise(r);
    if (!t || !firstTransaction(r, seen)) return [];
    const n = (keys.get(t.key) ?? 0) + 1; // rows without an id can look the same: each still needs its own key
    keys.set(t.key, n);
    return [n > 1 ? { ...t, key: `${t.key}#${n}` } : t];
  }).sort((a, b) => b.at - a.at);
}
