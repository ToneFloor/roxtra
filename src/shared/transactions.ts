// Pure transaction maths + CSV. No DOM, no network. Row shape: see docs/port/specs/transactions.md.

export type RawTx = {
  id?: number | null; idHash?: string | null; transactionType: string; created: string;
  isPending?: boolean | null;
  agent?: { id?: number; type?: string; name?: string | null } | null;
  details?: { id?: number | null; name?: string | null; type?: string | null; status?: string | null;
    place?: { placeId?: number | null; universeId?: number | null; name?: string | null } | null } | null;
  currency?: { amount?: number; type?: string } | null;
  transactionSubtype?: string | null;
};

export type Tx = {
  key: string;
  at: number;            // ms since epoch
  type: string;
  subtype: string;
  name: string;          // item / product name, "" if unknown
  itemId: number | null;
  itemType: string;
  counterparty: string;
  place: string;
  /** Signed Robux: negative = Robux left the account, positive = Robux came in. */
  amount: number;
  currency: string;
  pending: boolean;
};

/** Types where Robux always leave the account. Types in IN are always incoming. Others: the sign decides. */
const OUT = new Set(["Purchase", "AdSpend", "DevEx", "IndividualToGroup", "RobloxSelectTransfer"]);
const IN = new Set([
  "Sale", "AffiliateSale", "AffiliatePayout", "GroupPayout", "CurrencyPurchase", "PremiumStipend",
  "EngagementPayout", "GroupEngagementPayout", "CSAdjustment", "AdsRevsharePayout", "GroupAdsRevsharePayout",
  "SubscriptionsRevsharePayout", "GroupSubscriptionsRevsharePayout", "PublishingAdvanceRebates",
  "LicensingPayment", "PrivateServerEngagementPayout",
]);
export const TX_TYPES = [...OUT, ...IN, "TradeRobux", "CurrencyTransfer"];

export function signedAmount(type: string, raw: number): number {
  if (OUT.has(type)) return -Math.abs(raw);
  if (IN.has(type)) return Math.abs(raw);
  return raw;
}

export function normalise(r: RawTx): Tx | null {
  if (!r || typeof r.transactionType !== "string") return null;
  const at = Date.parse(r.created);
  const raw = r.currency?.amount;
  if (!Number.isFinite(at) || typeof raw !== "number" || !Number.isFinite(raw)) return null;
  const d = r.details ?? {};
  const key = r.idHash || (r.id != null ? String(r.id) : `${r.transactionType}|${r.created}|${d.id ?? ""}|${raw}`);
  return {
    key, at, type: r.transactionType, subtype: r.transactionSubtype ?? "",
    name: d.name ?? "", itemId: typeof d.id === "number" ? d.id : null, itemType: d.type ?? "",
    counterparty: r.agent?.name ?? "", place: d.place?.name ?? "",
    amount: signedAmount(r.transactionType, raw), currency: r.currency?.type ?? "", pending: !!r.isPending,
  };
}

export function firstTransaction(row: RawTx, seen: Set<string | number>): boolean {
  const id = row.idHash || row.id;
  if (id == null) return true; // timestamps and amounts can match on different sales
  if (seen.has(id)) return false;
  seen.add(id);
  return true;
}

export function normaliseAll(list: RawTx[]): Tx[] {
  const seen = new Set<string | number>(); const out: Tx[] = [];
  for (const r of list) {
    const t = normalise(r);
    if (t && firstTransaction(r, seen)) out.push(t);
  }
  return out.sort((a, b) => b.at - a.at);
}

const pad = (n: number) => String(n).padStart(2, "0");
/** YYYY-MM-DD. utc=false uses the browser's local day (what the user sees on Roblox). */
export function dayKey(ms: number, utc = false): string {
  const d = new Date(ms);
  return utc ? `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
    : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export type Filter = { from?: string; to?: string; text?: string; type?: string; utc?: boolean };

/** from/to are inclusive YYYY-MM-DD; text is case-insensitive, every word must match somewhere. */
export function filterTx(txs: Tx[], f: Filter): Tx[] {
  const words = (f.text ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const from = f.from || ""; const to = f.to || "";
  return txs.filter((t) => {
    if (f.type && f.type !== "all" && t.type !== f.type) return false;
    if (from || to) {
      const day = dayKey(t.at, f.utc);
      if (from && day < from) return false;
      if (to && day > to) return false;
    }
    if (words.length) {
      const hay = `${t.name} ${t.counterparty} ${t.place} ${t.type} ${t.subtype} ${t.itemType}`.toLowerCase();
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

export type Totals = { count: number; spent: number; earned: number; net: number; pending: number };
export function grandTotals(txs: Tx[]): Totals {
  const o: Totals = { count: 0, spent: 0, earned: 0, net: 0, pending: 0 };
  for (const t of txs) {
    o.count++; o.net += t.amount;
    if (t.amount < 0) o.spent += -t.amount; else o.earned += t.amount;
    if (t.pending) o.pending++;
  }
  return o;
}

export type Bucket = { key: string; count: number; spent: number; earned: number; net: number };
function bucketBy(txs: Tx[], keyOf: (t: Tx) => string): Bucket[] {
  const m = new Map<string, Bucket>();
  for (const t of txs) {
    const k = keyOf(t);
    let b = m.get(k);
    if (!b) m.set(k, (b = { key: k, count: 0, spent: 0, earned: 0, net: 0 }));
    b.count++; b.net += t.amount;
    if (t.amount < 0) b.spent += -t.amount; else b.earned += t.amount;
  }
  return [...m.values()];
}
/** Only days that have transactions, oldest first. */
export const totalsByDay = (txs: Tx[], utc = false): Bucket[] =>
  bucketBy(txs, (t) => dayKey(t.at, utc)).sort((a, b) => a.key.localeCompare(b.key));
/** YYYY-MM buckets, oldest first. */
export const totalsByMonth = (txs: Tx[], utc = false): Bucket[] =>
  bucketBy(txs, (t) => dayKey(t.at, utc).slice(0, 7)).sort((a, b) => a.key.localeCompare(b.key));
/** Per item (by id when known, else by name; unnamed rows group as "(unknown)"), biggest spend first. */
export function totalsByItem(txs: Tx[]): (Bucket & { name: string })[] {
  const names = new Map<string, string>();
  const bs = bucketBy(txs, (t) => {
    const k = t.itemId != null ? `#${t.itemId}` : t.name ? `n:${t.name}` : "?";
    if (!names.has(k)) names.set(k, t.name || (t.itemId != null ? `Item ${t.itemId}` : "(unknown)"));
    return k;
  });
  return bs.map((b) => ({ ...b, name: names.get(b.key)! }))
    .sort((a, b) => b.spent - a.spent || b.earned - a.earned || a.name.localeCompare(b.name));
}

// ── CSV ──────────────────────────────────────────────────────────────────────
/**
 * One CSV cell. Numbers/booleans are written as-is (a negative number is data, not a formula).
 * Strings starting with = + - @ (or tab / CR) get a leading ' so spreadsheets never run them as formulas,
 * then are quoted when they contain a comma, quote, CR or LF (quotes doubled).
 */
export function csvCell(v: string | number | boolean | null | undefined): string {
  if (v == null) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  if (typeof v === "boolean") return v ? "true" : "false";
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const CSV_HEADER = ["Date (UTC)", "Type", "Subtype", "Name", "Item ID", "Item type", "Counterparty", "Place", "Robux", "Currency", "Pending", "Id"];

/** RFC 4180-style, CRLF line ends, header row first. */
export function toCsv(txs: Tx[]): string {
  const rows = txs.map((t) => [
    new Date(t.at).toISOString(), t.type, t.subtype, t.name, t.itemId, t.itemType, t.counterparty, t.place,
    t.amount, t.currency, t.pending, t.key,
  ]);
  return [CSV_HEADER, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
