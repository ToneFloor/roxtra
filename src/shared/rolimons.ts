// Pure Rolimons helpers: parse the item table, labels, value-or-RAP choice, and the fetch policy. No DOM, no network, no chrome.*.
// Verified by test/unit/rolimons.test.mjs. Facts about the API: docs/port/specs/rolimons.md.
//
// GET https://api.rolimons.com/items/v2/itemdetails -> { success, item_count, items: { "<assetId>": row } }
// row (11 values, observed 2026-12-15): [name, acronym, rap, value, default_value, demand, trend, projected, hyped, rare, limitedVersion]
//   value = -1 when Rolimons does not value the item; default_value = value when valued, else Rolimons' RAP.
//   demand -1 unassigned, 0 Terrible .. 4 Amazing; trend -1 unassigned, 0 Lowering .. 4 Fluctuating; projected/hyped/rare 1 = yes, -1 = no.

export const ROLIMONS_URL = "https://api.rolimons.com/items/v2/itemdetails";
export const ROLIMONS_SITE = "https://www.rolimons.com/";
export const rolimonsItemLink = (assetId: number) => `https://www.rolimons.com/item/${assetId}`;

/** Unofficial limit is 10 requests / minute (docs/port/specs/rolimons.md); the policy stays far below it. */
export const ROLIMONS_TTL_MS = 10 * 60_000;
export const ROLIMONS_BACKOFF_MS = 30 * 60_000;

export type RolimonsItem = {
  assetId: number; name: string; acronym: string;
  rap: number;
  /** Rolimons' own value; null = not valued. */
  value: number | null;
  /** Rolimons default_value: the value when valued, else its RAP. */
  defaultValue: number;
  /** 0..4, null = unassigned. */
  demand: number | null; trend: number | null;
  projected: boolean; hyped: boolean; rare: boolean;
  /** 1 = Limited, 2 = Limited U. */
  version: number;
};

export const DEMAND_LABELS = ["Terrible", "Low", "Normal", "High", "Amazing"] as const;
export const TREND_LABELS = ["Lowering", "Unstable", "Stable", "Raising", "Fluctuating"] as const;
export const demandLabel = (n: number | null): string | null => (n !== null && n >= 0 && n < DEMAND_LABELS.length ? DEMAND_LABELS[n] : null);
export const trendLabel = (n: number | null): string | null => (n !== null && n >= 0 && n < TREND_LABELS.length ? TREND_LABELS[n] : null);

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const pos = (v: unknown) => (isNum(v) && v > 0 ? v : 0);
const lvl = (v: unknown, max: number): number | null => (isNum(v) && Number.isInteger(v) && v >= 0 && v <= max ? v : null);

/** One table row. null when the row is not shaped like a Rolimons row (a changed API must not produce wrong numbers). */
export function parseRolimonsRow(assetId: number, row: unknown): RolimonsItem | null {
  if (!Number.isInteger(assetId) || assetId <= 0 || !Array.isArray(row) || row.length < 10) return null;
  if (typeof row[0] !== "string" || !isNum(row[2]) || !isNum(row[3]) || !isNum(row[4])) return null;
  const value = pos(row[3]) || null;
  return {
    assetId, name: row[0], acronym: typeof row[1] === "string" ? row[1] : "",
    rap: pos(row[2]), value, defaultValue: pos(row[4]),
    demand: lvl(row[5], 4), trend: lvl(row[6], 4),
    projected: row[7] === 1, hyped: row[8] === 1, rare: row[9] === 1,
    version: row[10] === 2 ? 2 : 1,
  };
}

/** `items` object of the response (or any subset of it) -> typed rows. Malformed rows are skipped. */
export function parseRolimonsRows(items: unknown): Map<number, RolimonsItem> {
  const out = new Map<number, RolimonsItem>();
  if (!items || typeof items !== "object") return out;
  for (const [k, row] of Object.entries(items as Record<string, unknown>)) {
    const it = parseRolimonsRow(Number(k), row);
    if (it) out.set(it.assetId, it);
  }
  return out;
}

/** Is this a whole-table response worth storing? */
export function isRolimonsTable(json: unknown): json is { success: true; items: Record<string, unknown[]> } {
  const j = json as { success?: unknown; items?: unknown } | null;
  return !!j && j.success === true && !!j.items && typeof j.items === "object" && !Array.isArray(j.items);
}

export type Basis = "rap" | "value";
export type Worth = { amount: number; source: "value" | "default" | "rap" | "none" };

/**
 * Worth of one item on the Value basis: Rolimons' value when it has one, else Rolimons' default_value (its RAP),
 * else Roblox's RAP from the trade (item not in the table), else nothing (0, counted as unknown).
 */
export function itemWorth(it: RolimonsItem | undefined | null, tradeRap: number | null | undefined): Worth {
  if (it?.value) return { amount: it.value, source: "value" };
  if (it && it.defaultValue > 0) return { amount: it.defaultValue, source: "default" };
  const r = pos(tradeRap);
  return r > 0 ? { amount: r, source: "rap" } : { amount: 0, source: "none" };
}

export const parseBasis = (v: unknown): Basis => (v === "rap" ? "rap" : "value");

// ── Display text ─────────────────────────────────────────────────────────────
export function ageLabel(now: number, at: number): string {
  const min = Math.floor((now - at) / 60_000);
  if (!(at > 0) || min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  return h < 48 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`;
}
/** The credit line as [lead, link text, tail] so the UI can link the middle part. */
export const creditParts = (now: number, fetchedAt: number, stale: boolean): [string, string, string] =>
  ["Values from ", "Rolimons", `, updated ${ageLabel(now, fetchedAt)}` + (stale ? " (Rolimons could not be reached, showing older values)" : "")];

// ── Fetch policy (used by the background worker; pure so it can be tested) ───
export type RolMeta = {
  etag: string | null;
  /** Last time the stored table was confirmed current (a 200, or a 304). 0 = never. */
  fetchedAt: number;
  /** Last network attempt of any outcome. The 10-minute gap counts from here, so a failing endpoint is not retried faster. */
  lastAttempt: number;
  backoffUntil: number;
  /** The last attempt failed, so what is served may be old. */
  failed: boolean;
};
export const emptyRolMeta = (): RolMeta => ({ etag: null, fetchedAt: 0, lastAttempt: 0, backoffUntil: 0, failed: false });

/** "fetch" only when the last attempt is 10+ minutes old and no back-off is running. A clock that moved backwards allows one attempt, which then resets the clock. */
export function planRolFetch(m: RolMeta, now: number): "serve" | "fetch" {
  if (now < m.backoffUntil) return "serve";
  const gap = now - m.lastAttempt;
  return m.lastAttempt > 0 && gap >= 0 && gap < ROLIMONS_TTL_MS ? "serve" : "fetch";
}

export type RolOutcome = { kind: "ok"; etag: string | null } | { kind: "notModified" } | { kind: "blocked"; retryAfterSec?: number } | { kind: "error" };
export function classifyRolStatus(status: number, etag: string | null = null, retryAfterSec = 0): RolOutcome {
  if (status === 200) return { kind: "ok", etag };
  if (status === 304) return { kind: "notModified" };
  if (status === 429 || status === 403) return { kind: "blocked", retryAfterSec };
  return { kind: "error" };
}

export function rolMetaAfter(m: RolMeta, now: number, o: RolOutcome): RolMeta {
  switch (o.kind) {
    case "ok": return { etag: o.etag, fetchedAt: now, lastAttempt: now, backoffUntil: 0, failed: false };
    case "notModified": return { ...m, fetchedAt: now, lastAttempt: now, backoffUntil: 0, failed: false };
    case "blocked": return { ...m, lastAttempt: now, backoffUntil: now + Math.max(ROLIMONS_BACKOFF_MS, (o.retryAfterSec ?? 0) * 1000), failed: true };
    default: return { ...m, lastAttempt: now, failed: true };
  }
}

// ── One player (profile pill) ────────────────────────────────────────────────
// GET https://api.rolimons.com/players/v1/playerinfo/<userId> -> { success, name, value, rap, rank, privacy_enabled, terminated, ... } (recorded in test/fixtures/rolimons-player.json)
export const ROLIMONS_PLAYER_URL = "https://api.rolimons.com/players/v1/playerinfo/";
export const rolimonsPlayerLink = (userId: number) => `https://www.rolimons.com/player/${userId}`;
export type RolimonsPlayer = { value: number; rap: number };
/** null = nothing worth showing: failed, private inventory, terminated, or no limiteds at all. */
export function parseRolimonsPlayer(json: unknown): RolimonsPlayer | null {
  const j = json as { success?: unknown; value?: unknown; rap?: unknown; privacy_enabled?: unknown; terminated?: unknown } | null;
  if (!j || j.success !== true || j.privacy_enabled === true || j.terminated === true) return null;
  const value = pos(j.value), rap = pos(j.rap);
  return value > 0 || rap > 0 ? { value, rap } : null;
}
