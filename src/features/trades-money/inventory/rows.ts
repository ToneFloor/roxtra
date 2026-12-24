// The rows of the inventory panel: reading, prices, search, sort, the hidden items and the CSV. No DOM, no requests.
import { byName } from "../../../core/format";
import { csv } from "../money/csv";
import type { Order } from "./categories";

export type RawInv = {
  userAssetId?: number | null; assetId?: number | null; assetName?: string | null; name?: string | null; serialNumber?: number | null;
  created?: string | null; updated?: string | null; recentAveragePrice?: number | null; assetStock?: number | null; isOnHold?: boolean | null;
};
export type Detail = {
  price?: number | null; lowestPrice?: number | null; lowestResalePrice?: number | null; priceStatus?: string | null; isOffSale?: boolean | null;
  itemRestrictions?: string[] | null; creatorName?: string | null;
};
export type RawFav = Detail & { id?: number | null; name?: string | null; itemCreatedUtc?: string | null };

export type Row = {
  /** One per copy you own, or one per favourite. */
  key: string;
  assetId: number; userAssetId: number | null; name: string;
  /** Inventory: when this copy was acquired. Favourites: when the item was made. */
  at: number | null;
  serial: number | null; stock: number | null; rap: number | null;
  /** Limiteds: the lowest resale price. null: not known, or not for sale (then offSale is true). */
  price: number | null; offSale: boolean;
  limited: boolean; held: boolean; creator: string;
  /** Rolimons' value, only in the Limiteds list. */
  value?: number | null;
  order: number;
};

export const isLimitedFlags = (r?: readonly string[] | null): boolean => !!r?.some((x) => ["Limited", "LimitedUnique", "Collectible"].includes(x));
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
/** For Roblox, serial 0 and resale price 0 mean "none". */
const above0 = (v: unknown): number | null => (num(v) ?? 0) > 0 ? (v as number) : null;
const time = (v: unknown): number | null => (typeof v === "string" ? num(Date.parse(v)) : null);

/** `created` is when the copy was made; `updated` moves when a Limited changes hands. */
export function acquiredAt(created?: string | null, updated?: string | null): number | null {
  const c = time(created), u = time(updated);
  return c === null || (u !== null && u > c) ? u : c;
}

function unique<T>(list: readonly T[], start: number, make: (raw: T) => Omit<Row, "order"> | null): Row[] {
  const by = new Map<string, Row>();
  for (const raw of list ?? []) { const r = make(raw); if (r && !by.has(r.key)) by.set(r.key, { ...r, order: start + by.size }); }
  return [...by.values()];
}
const named = (name: unknown, id: number) => String(name ?? "").trim() || `Item ${id}`;

export const normaliseInventory = (list: readonly RawInv[], limited = false, start = 0): Row[] => unique(list, start, (r) => {
  const assetId = above0(r?.assetId), copy = num(r?.userAssetId);
  return assetId === null ? null : {
    key: copy !== null ? `u${copy}` : `a${assetId}`, assetId, userAssetId: copy, name: named(r.assetName ?? r.name, assetId), at: acquiredAt(r.created, r.updated),
    serial: above0(r.serialNumber), stock: num(r.assetStock), rap: num(r.recentAveragePrice), price: null, offSale: false, limited, held: !!r.isOnHold, creator: "",
  };
});

/** What nobody sells comes back with price 0, so the flag decides. An off-sale Limited can still be resold; without resellers its lowest price is an old one, or 0. */
function priceOf(d: Detail, limited: boolean): Pick<Row, "price" | "offSale"> {
  const off = d.isOffSale === true || /off\s*sale|no\s*resellers/i.test(d.priceStatus ?? "");
  const none = limited && (d.lowestResalePrice === 0 || /no\s*resellers/i.test(d.priceStatus ?? ""));
  const resale = limited ? above0(d.lowestResalePrice) ?? (none ? null : above0(d.lowestPrice)) : null;
  const gone = off || (none && !above0(d.price) && !/^free$/i.test(d.priceStatus ?? ""));
  const price = resale ?? (gone ? null : num(d.price) ?? (limited ? null : num(d.lowestPrice)));
  return { price, offSale: price === null && (off || none) };
}
export const normaliseFavorites = (list: readonly RawFav[], start = 0): Row[] => unique(list, start, (r) => {
  const assetId = above0(r?.id);
  if (assetId === null) return null;
  const limited = isLimitedFlags(r.itemRestrictions);
  return { key: `a${assetId}`, assetId, userAssetId: null, name: named(r.name, assetId), at: time(r.itemCreatedUtc), serial: null, stock: null, rap: null, ...priceOf(r, limited), limited, held: false, creator: r.creatorName ?? "" };
});
/** New rows. Where the catalog says nothing about the price, a row keeps what it had: unknown, not "off sale". */
export const mergeDetails = (rows: readonly Row[], details: ReadonlyMap<number, Detail>): Row[] => rows.map((r) => {
  const d = details.get(r.assetId);
  if (!d) return r;
  const limited = r.limited || isLimitedFlags(d.itemRestrictions), now = priceOf(d, limited);
  return { ...r, limited, ...(now.price !== null || now.offSale ? now : {}), creator: r.creator || (d.creatorName ?? "") };
});

/** Every word must be in the name, creator, id or serial. */
export type Filter = { text?: string; limitedOnly?: boolean; showArchived?: boolean; archived?: ReadonlySet<number> };
export function filterRows(rows: readonly Row[], f: Filter): Row[] {
  const words = (f.text ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((r) => {
    if ((f.limitedOnly && !r.limited) || (!f.showArchived && f.archived?.has(r.assetId))) return false;
    const all = words.length ? `${r.name} ${r.creator} ${r.assetId} ${r.serial !== null ? `#${r.serial}` : ""}`.toLowerCase() : "";
    return words.every((w) => all.includes(w));
  });
}

export type SortKey = "api" | "newest" | "oldest" | "name" | "priceAsc" | "priceDesc" | "rapDesc" | "valueDesc";
export const SORT_KEYS: SortKey[] = ["api", "newest", "oldest", "name", "priceAsc", "priceDesc", "rapDesc", "valueDesc"];
/** Roblox must start at the other end for "oldest", else it is only the oldest of the loaded pages. */
export const serverOrder = (s: SortKey): Order => (s === "oldest" ? "Asc" : "Desc");
/** New list. Rows without the number go last, both ways. */
export function sortRows(rows: readonly Row[], key: SortKey): Row[] {
  const by = (get: (r: Row) => number | null | undefined, dir: number) => (a: Row, b: Row) => {
    const x = get(a) ?? null, y = get(b) ?? null;
    return x === null || y === null ? Number(x === null) - Number(y === null) : (x - y) * dir;
  };
  const cmp: Record<SortKey, (a: Row, b: Row) => number> = {
    api: () => 0, newest: by((r) => r.at, -1), oldest: by((r) => r.at, 1), priceAsc: by((r) => r.price, 1), priceDesc: by((r) => r.price, -1),
    rapDesc: by((r) => r.rap, -1), valueDesc: by((r) => r.value || null, -1), name: (a, b) => byName(a.name, b.name),
  };
  return [...rows].sort((a, b) => cmp[key](a, b) || a.order - b.order);
}

/** Two copies count twice. rapCount: how many rows had a RAP. */
export type Totals = { count: number; limited: number; rap: number; rapCount: number };
export function totals(rows: readonly Row[]): Totals {
  const priced = rows.filter((r) => r.rap !== null);
  return { count: rows.length, limited: rows.filter((r) => r.limited).length, rap: priced.reduce((s, r) => s + (r.rap ?? 0), 0), rapCount: priced.length };
}

/** Items hidden on this device, per account. */
export const ARCHIVE_CAP = 5000;
export const parseArchive = (v: unknown): number[] => [...new Set(Array.isArray(v) ? v.filter((x): x is number => Number.isSafeInteger(x) && x > 0) : [])];

export const CSV_HEADER = ["Name", "Asset ID", "User asset ID", "Serial", "Stock", "Date (UTC)", "Price (Robux)", "RAP", "Limited", "On hold", "Creator", "Archived"];
export const toCsv = (rows: readonly Row[], archived: ReadonlySet<number> = new Set()): string => csv([CSV_HEADER, ...rows.map((r) =>
  [r.name, r.assetId, r.userAssetId, r.serial, r.stock, r.at !== null ? new Date(r.at).toISOString() : "", r.price, r.rap, r.limited, r.held, r.creator, archived.has(r.assetId)])]);
