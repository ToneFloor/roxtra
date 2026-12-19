// Pure helpers for ROXTRA's Rolimons-style value UI: limiteds totals (profile card, inventory page and panel), sorting, the
// "best items" strip, the trade card's win/loss bar, and number formatting (K/M with the exact amount for tooltips).
// No DOM, no network: verified by test/unit/values.test.mjs. Values come from the Rolimons cache (shared/rolimons.ts), RAP from Roblox.
import { demandLabel, itemWorth, trendLabel, type RolimonsItem, type Worth } from "./rolimons";

/** Short amount for tight places: 999, 1.23K, 12.3K, 123K, 1.23M, 12.3M, 1.23B. The exact amount goes in the tooltip (`exact`). */
export function abbr(n: number): string {
  const a = Math.round(Math.abs(n)), s = n < 0 && a ? "-" : "";
  if (a < 1000) return s + a;
  for (const [d, u] of [[1e9, "B"], [1e6, "M"], [1e3, "K"]] as const) {
    if (a < d) continue;
    const v = a / d;
    // truncate, never round up into the next unit's range ("1000K"); integer maths so 4,560 is 4.56K, not 4.55K
    const t = v >= 100 ? Math.floor(v) : v >= 10 ? Math.floor((a * 10) / d) / 10 : Math.floor((a * 100) / d) / 100;
    return s + t + u;
  }
  return s + a;
}
/** "R$ 1,234,567" */
export const exact = (n: number): string => `R$ ${Math.round(n).toLocaleString("en-US")}`;

// ── Collectibles (inventory.roblox.com/v1/users/<id>/assets/collectibles) ──
export type Collectible = { assetId: number; userAssetId: number | null; name: string; serial: number | null; rap: number | null; stock: number | null; held: boolean };
const pos = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
/** One page of the collectibles list. Malformed rows are skipped; a page that is not shaped like one gives null. */
export function parseCollectibles(json: unknown): { rows: Collectible[]; next: string | null } | null {
  const j = json as { data?: unknown; nextPageCursor?: unknown } | null;
  if (!j || !Array.isArray(j.data)) return null;
  const rows: Collectible[] = [];
  for (const r of j.data as Record<string, unknown>[]) {
    const assetId = pos(r?.assetId);
    if (!assetId || !Number.isSafeInteger(assetId)) continue;
    rows.push({ assetId, userAssetId: pos(r.userAssetId), name: typeof r.name === "string" ? r.name : `Item ${assetId}`, serial: pos(r.serialNumber),
      rap: pos(r.recentAveragePrice), stock: pos(r.assetStock), held: r.isOnHold === true });
  }
  return { rows, next: typeof j.nextPageCursor === "string" && j.nextPageCursor ? j.nextPageCursor : null };
}

export type Valued = Collectible & {
  /** Worth on the Value basis: Rolimons Value, else Rolimons' RAP, else Roblox's RAP, else 0. */
  value: number; source: Worth["source"];
  /** Rolimons' own Value (null = Rolimons does not value it). */
  rolValue: number | null;
  demand: string | null; trend: string | null; flags: string[];
};
export function valueRows(rows: Collectible[], rol: Map<number, RolimonsItem>): Valued[] {
  return rows.map((r) => {
    const it = rol.get(r.assetId);
    const w = itemWorth(it, r.rap);
    const flags = it ? [it.projected && "Projected", it.rare && "Rare", it.hyped && "Hyped"].filter((x): x is string => !!x) : [];
    return { ...r, value: w.amount, source: w.source, rolValue: it?.value ?? null, demand: it ? demandLabel(it.demand) : null, trend: it ? trendLabel(it.trend) : null, flags };
  });
}

export type ValueTotals = { count: number; value: number; rap: number; valued: number; unpriced: number; projected: number };
/** Summed per copy (two copies count twice). `valued` = copies Rolimons values; `unpriced` = copies with no Value and no RAP. */
export function valueTotals(rows: Valued[]): ValueTotals {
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
/** New array, stable. Rows without the number go last in both directions. */
export function sortValued<T extends { name: string; value?: number | null; rap?: number | null }>(rows: T[], key: ValueSort, dir: "desc" | "asc" = key === "name" ? "asc" : "desc"): T[] {
  const idx = new Map(rows.map((r, i) => [r, i]));
  const m = dir === "asc" ? 1 : -1;
  return rows.slice().sort((a, b) => {
    if (key === "name") return m * a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) || idx.get(a)! - idx.get(b)!;
    const x = (key === "value" ? a.value : a.rap) || 0, y = (key === "value" ? b.value : b.rap) || 0;
    if (!x !== !y) return x ? -1 : 1;
    return m * (x - y) || idx.get(a)! - idx.get(b)!;
  });
}

/** The best `n` distinct items by Value (copies of one item are one entry with a count). Unpriced items never make the strip. */
export function bestItems(rows: Valued[], n = 5): { row: Valued; copies: number }[] {
  const by = new Map<number, { row: Valued; copies: number }>();
  for (const r of rows) {
    if (!r.value) continue;
    const e = by.get(r.assetId);
    if (e) { e.copies++; if ((r.serial ?? Infinity) < (e.row.serial ?? Infinity)) e.row = r; } else by.set(r.assetId, { row: r, copies: 1 });
  }
  return [...by.values()].sort((a, b) => b.row.value - a.row.value || a.row.assetId - b.row.assetId).slice(0, Math.max(0, n));
}

/** Widths (percent, summing to 100) of the trade bar: what you give vs what you get. Nothing on either side = 50/50. */
export function barSplit(gave: number, got: number): { give: number; get: number } {
  const g = Math.max(0, gave || 0), r = Math.max(0, got || 0);
  if (g + r <= 0) return { give: 50, get: 50 };
  const give = Math.round((g / (g + r)) * 1000) / 10;
  return { give, get: Math.round((100 - give) * 10) / 10 };
}

/** Cached collectibles of one user (sessionStorage). Rows are kept slim: [assetId, userAssetId, serial, rap, name, stock, held]. */
export type SlimRow = [number, number | null, number | null, number | null, string, number | null, 0 | 1];
export const slim = (r: Collectible): SlimRow => [r.assetId, r.userAssetId, r.serial, r.rap, r.name, r.stock, r.held ? 1 : 0];
export const unslim = (s: SlimRow): Collectible => ({ assetId: s[0], userAssetId: s[1], serial: s[2], rap: s[3], name: s[4], stock: s[5], held: s[6] === 1 });
