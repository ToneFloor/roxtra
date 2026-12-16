// Content-script side of the Rolimons lookup: ask the background worker (src/background/rolimons.ts) for some asset ids.
// Roblox pages cannot fetch api.rolimons.com themselves. One message per call; the worker decides whether any network is needed.
import { parseRolimonsRows, type RolimonsItem, type RolimonsPlayer } from "./rolimons";

export type RolimonsResult = { items: Map<number, RolimonsItem>; fetchedAt: number; stale: boolean };

/** null = Rolimons data is not available at all (no stored copy and the fetch failed, or the worker did not answer). */
export async function getRolimons(ids: number[]): Promise<RolimonsResult | null> {
  const want = [...new Set(ids.filter((n) => Number.isInteger(n) && n > 0))];
  if (!want.length) return null;
  try {
    const r = (await chrome.runtime.sendMessage({ type: "rx-rolimons", ids: want })) as
      { ok?: boolean; rows?: Record<string, unknown>; fetchedAt?: number; stale?: boolean } | undefined;
    if (!r?.ok) return null;
    return { items: parseRolimonsRows(r.rows), fetchedAt: Number(r.fetchedAt) || 0, stale: !!r.stale };
  } catch { return null; }
}

/** The player's Rolimons value and RAP, or null for any reason there is nothing to show. */
export async function getRolimonsPlayer(userId: number): Promise<RolimonsPlayer | null> {
  try {
    const r = (await chrome.runtime.sendMessage({ type: "rx-rolimons-player", id: userId })) as { ok?: boolean; player?: RolimonsPlayer | null } | undefined;
    return r?.ok ? (r.player ?? null) : null;
  } catch { return null; }
}
