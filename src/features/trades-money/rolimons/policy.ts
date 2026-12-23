// When the worker may ask Rolimons, and what it accepts as an answer. Far below their limit: once per 10 minutes, after an error once more
// a minute later (then 2, 4, 8 and 10), and a 30 minute pause after a refusal.

export const TABLE_URL = "https://api.rolimons.com/items/v2/itemdetails";
export const PLAYER_URL = "https://api.rolimons.com/players/v1/playerinfo/";
export const ROLIMONS_TTL_MS = 10 * 60_000, ROLIMONS_BACKOFF_MS = 30 * 60_000;

/** `fetchedAt`: last known to be current. `lastAttempt`: of any outcome, so a broken server isn't asked faster. `fails`: errors in a row. Stored: keep the shape. */
export type RolMeta = { etag: string | null; fetchedAt: number; lastAttempt: number; backoffUntil: number; failed: boolean; fails?: number };
export const emptyRolMeta = (): RolMeta => ({ etag: null, fetchedAt: 0, lastAttempt: 0, backoffUntil: 0, failed: false });
export function planRolFetch(m: RolMeta, now: number): "serve" | "fetch" {
  const least = m.fails ? Math.min(ROLIMONS_TTL_MS, 60_000 * 2 ** (m.fails - 1)) : ROLIMONS_TTL_MS, gap = now - m.lastAttempt; // below 0 when the clock was set back: one try, then it is right again
  return now < m.backoffUntil || (m.lastAttempt > 0 && gap >= 0 && gap < least) ? "serve" : "fetch";
}

export type RolOutcome = { kind: "ok"; etag: string | null } | { kind: "notModified" } | { kind: "blocked"; retryAfterSec?: number } | { kind: "error" };
export function classifyRolStatus(status: number, etag: string | null = null, retryAfterSec = 0): RolOutcome {
  return status === 200 ? { kind: "ok", etag } : status === 304 ? { kind: "notModified" } : status === 429 || status === 403 ? { kind: "blocked", retryAfterSec } : { kind: "error" };
}
export function rolMetaAfter(m: RolMeta, now: number, o: RolOutcome): RolMeta {
  const next = { ...m, lastAttempt: now, fails: o.kind === "error" ? (m.fails ?? 0) + 1 : 0 };
  if (o.kind === "ok" || o.kind === "notModified") return { ...next, etag: o.kind === "ok" ? o.etag : m.etag, fetchedAt: now, backoffUntil: 0, failed: false };
  return { ...next, failed: true, backoffUntil: o.kind === "blocked" ? now + Math.max(ROLIMONS_BACKOFF_MS, (o.retryAfterSec ?? 0) * 1000) : m.backoffUntil };
}

/** Lots of room for the real table (a few thousand rows), none for one that would fill the disk. */
export const ROL_TABLE_LIMITS = { rows: 50_000, cells: 32, cellChars: 200, bytes: 8 * 1024 * 1024 } as const;
/** The rows when every one is `asset id -> [plain cells]` within the limits, else null: a bad table is never stored. */
export function checkRolimonsItems(items: unknown): Record<string, unknown[]> | null {
  if (!items || typeof items !== "object" || Array.isArray(items)) return null;
  const rows = Object.entries(items);
  if (!rows.length || rows.length > ROL_TABLE_LIMITS.rows) return null;
  let bytes = 0;
  for (const [id, row] of rows) {
    if (!/^[1-9]\d{0,17}$/.test(id) || !Array.isArray(row) || row.length > ROL_TABLE_LIMITS.cells) return null;
    bytes += id.length + 4;
    for (const c of row) {
      if (typeof c === "string" ? c.length > ROL_TABLE_LIMITS.cellChars : typeof c === "number" ? !Number.isFinite(c) : c !== null && typeof c !== "boolean") return null;
      bytes += typeof c === "string" ? c.length + 3 : 12;
    }
    if (bytes > ROL_TABLE_LIMITS.bytes) return null;
  }
  return items as Record<string, unknown[]>;
}
export function isRolimonsTable(json: unknown): json is { success: true; items: Record<string, unknown[]> } {
  const j = json as { success?: unknown; items?: unknown } | null;
  return j?.success === true && !!j.items && typeof j.items === "object" && !Array.isArray(j.items);
}
