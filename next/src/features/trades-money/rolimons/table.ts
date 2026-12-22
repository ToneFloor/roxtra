// Rolimons' public item table: reading its rows, and what an item is worth. Facts: docs/port/specs/rolimons.md.
// A row: [name, acronym, rap, value, default_value, demand, trend, projected, hyped, rare, limitedVersion]. -1 means "not set".

export const SITE = "https://www.rolimons.com/";
export const itemLink = (assetId: number): string => `${SITE}item/${assetId}`;
export const playerLink = (userId: number): string => `${SITE}player/${userId}`;

export type RolimonsItem = {
  assetId: number; name: string; acronym: string; rap: number;
  /** Rolimons' own value; null: it doesn't value this item. */
  value: number | null;
  /** The value, else Rolimons' RAP. */
  defaultValue: number;
  /** 0 to 4; null: not set. */
  demand: number | null; trend: number | null;
  projected: boolean; hyped: boolean; rare: boolean;
  /** 1 Limited, 2 Limited U. */
  version: number;
};
const DEMAND = ["Terrible", "Low", "Normal", "High", "Amazing"], TREND = ["Lowering", "Unstable", "Stable", "Raising", "Fluctuating"];
export const demandLabel = (n: number | null): string | null => (n === null ? null : DEMAND[n] ?? null);
export const trendLabel = (n: number | null): string | null => (n === null ? null : TREND[n] ?? null);

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const above0 = (v: unknown): number => (num(v) && v > 0 ? v : 0);
const level = (v: unknown): number | null => (num(v) && Number.isInteger(v) && v >= 0 && v <= 4 ? v : null);

/** null when the row looks different from what we know: a changed table must not give wrong numbers. */
export function parseRolimonsRow(assetId: number, r: unknown): RolimonsItem | null {
  if (!Number.isInteger(assetId) || assetId <= 0 || !Array.isArray(r) || r.length < 10 || typeof r[0] !== "string" || ![r[2], r[3], r[4]].every(num)) return null;
  return {
    assetId, name: r[0], acronym: typeof r[1] === "string" ? r[1] : "", rap: above0(r[2]), value: above0(r[3]) || null, defaultValue: above0(r[4]),
    demand: level(r[5]), trend: level(r[6]), projected: r[7] === 1, hyped: r[8] === 1, rare: r[9] === 1, version: r[10] === 2 ? 2 : 1,
  };
}
export function parseRolimonsRows(rows: unknown): Map<number, RolimonsItem> {
  const out = new Map<number, RolimonsItem>();
  for (const [id, row] of Object.entries(rows !== null && typeof rows === "object" ? rows : {})) { const it = parseRolimonsRow(Number(id), row); if (it) out.set(it.assetId, it); }
  return out;
}

export type Basis = "rap" | "value";
export const parseBasis = (v: unknown): Basis => (v === "rap" ? "rap" : "value");
export type Worth = { amount: number; source: "value" | "default" | "rap" | "none" };
/** Rolimons' value, else its default, else the RAP Roblox gave, else unknown ("none"). */
export function itemWorth(it: RolimonsItem | null | undefined, robloxRap: number | null | undefined): Worth {
  if (it?.value) return { amount: it.value, source: "value" };
  if (it?.defaultValue) return { amount: it.defaultValue, source: "default" };
  const rap = above0(robloxRap);
  return { amount: rap, source: rap ? "rap" : "none" };
}
/** The colour of each mark, the same on every page. */
export const FLAG_TONE: Readonly<Record<string, "warn" | "bad">> = { Projected: "bad", Rare: "warn", Hyped: "warn" };
export const flagsOf = (it: RolimonsItem | null | undefined): string[] => (it ? [it.projected && "Projected", it.rare && "Rare", it.hyped && "Hyped"].filter((x) => x !== false) : []);

export function ageLabel(now: number, at: number): string {
  const min = Math.floor((now - at) / 60_000), hours = Math.floor(min / 60);
  return !(at > 0) || min < 1 ? "just now" : min < 60 ? `${min} min ago` : hours < 48 ? `${hours} h ago` : `${Math.floor(hours / 24)} d ago`;
}
/** The credit, in three parts so that the middle one can be a link. */
export const creditParts = (now: number, at: number, stale: boolean): [string, string, string] =>
  ["Values from ", "Rolimons", `, updated ${ageLabel(now, at)}${stale ? " (Rolimons could not be reached, showing older values)" : ""}`];

export type RolimonsPlayer = { value: number; rap: number };
/** null: nothing to show (private, terminated, no limiteds, or a failed answer). */
export function parseRolimonsPlayer(json: unknown): RolimonsPlayer | null {
  const j = json as { success?: unknown; value?: unknown; rap?: unknown; privacy_enabled?: unknown; terminated?: unknown } | null;
  if (j?.success !== true || j.privacy_enabled === true || j.terminated === true) return null;
  const value = above0(j.value), rap = above0(j.rap);
  return value || rap ? { value, rap } : null;
}
