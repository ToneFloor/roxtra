// Limiteds and what they are worth, copy by copy. No DOM, no requests.
import { demandLabel, flagsOf, itemWorth, trendLabel, type RolimonsItem, type Worth } from "../rolimons/table";

export type Collectible = { assetId: number; userAssetId: number | null; name: string; serial: number | null; rap: number | null; stock: number | null; held: boolean };
const above0 = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);

/** One page of `assets/collectibles`. Bad rows are skipped; null when the answer is no page at all. */
export function parseCollectibles(json: unknown): { rows: Collectible[]; next: string | null } | null {
  const j = json as { data?: unknown; nextPageCursor?: unknown } | null;
  if (!Array.isArray(j?.data)) return null;
  const rows = (j.data as (Record<string, unknown> | null)[]).flatMap((r): Collectible[] => {
    const assetId = above0(r?.assetId);
    return !r || !assetId || !Number.isSafeInteger(assetId) ? [] : [{
      assetId, userAssetId: above0(r.userAssetId), name: typeof r.name === "string" ? r.name : `Item ${assetId}`, serial: above0(r.serialNumber),
      rap: above0(r.recentAveragePrice), stock: above0(r.assetStock), held: r.isOnHold === true,
    }];
  });
  return { rows, next: typeof j.nextPageCursor === "string" && j.nextPageCursor ? j.nextPageCursor : null };
}

export type Valued = Collectible & {
  /** Rolimons' value, else its RAP, else Roblox's RAP, else 0. */
  value: number; source: Worth["source"];
  /** null: Rolimons doesn't value it. */
  rolValue: number | null;
  demand: string | null; trend: string | null; flags: string[];
};
export const valueRows = (rows: readonly Collectible[], rol: ReadonlyMap<number, RolimonsItem>): Valued[] => rows.map((r) => {
  const it = rol.get(r.assetId), w = itemWorth(it, r.rap);
  return { ...r, value: w.amount, source: w.source, rolValue: it?.value ?? null, demand: demandLabel(it?.demand ?? null), trend: trendLabel(it?.trend ?? null), flags: flagsOf(it) };
});

/** valued: copies Rolimons values. unpriced: copies without a value and without RAP. */
export type ValueTotals = { count: number; value: number; rap: number; valued: number; unpriced: number; projected: number };
export function valueTotals(rows: readonly Valued[]): ValueTotals {
  const t: ValueTotals = { count: rows.length, value: 0, rap: 0, valued: 0, unpriced: 0, projected: 0 };
  for (const r of rows) {
    t.value += r.value; t.rap += r.rap ?? 0;
    if (r.rolValue) t.valued++;
    if (!r.value) t.unpriced++;
    if (r.flags.includes("Projected")) t.projected++;
  }
  return t;
}

export type ValueSort = "value" | "rap" | "name";
/** Rows without the number go last, both ways. */
export function sortValued<T extends { name: string; value?: number | null; rap?: number | null }>(rows: readonly T[], key: ValueSort, dir: "desc" | "asc" = key === "name" ? "asc" : "desc"): T[] {
  const m = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (key === "name") return m * a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
    const x = a[key] || 0, y = b[key] || 0;
    return !x !== !y ? (x ? -1 : 1) : m * (x - y);
  });
}

/** Copies of one item are one entry, shown with the lowest serial. */
export function bestItems(rows: readonly Valued[], n = 5): { row: Valued; copies: number }[] {
  const by = new Map<number, { row: Valued; copies: number }>();
  for (const r of rows) {
    if (!r.value) continue;
    const e = by.get(r.assetId);
    if (!e) by.set(r.assetId, { row: r, copies: 1 });
    else { e.copies++; if ((r.serial ?? Infinity) < (e.row.serial ?? Infinity)) e.row = r; }
  }
  return [...by.values()].sort((a, b) => b.row.value - a.row.value || a.row.assetId - b.row.assetId).slice(0, Math.max(0, n));
}

/** The shape kept in sessionStorage under `rx.lim.<uid>`. */
export type SlimRow = [number, number | null, number | null, number | null, string, number | null, 0 | 1];
export const slim = (r: Collectible): SlimRow => [r.assetId, r.userAssetId, r.serial, r.rap, r.name, r.stock, r.held ? 1 : 0];
export const unslim = (s: SlimRow): Collectible => ({ assetId: s[0], userAssetId: s[1], serial: s[2], rap: s[3], name: s[4], stock: s[5], held: s[6] === 1 });
