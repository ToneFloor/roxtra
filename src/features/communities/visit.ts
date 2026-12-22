// Which visit of a profile counts. In its own file: it is all the worker needs of the banned pages.
export type Visit = { readonly uid: number; readonly t: number };
/** Roblox answers a banned player's profile with a redirect to /request-error, which has no id in it. The worker saw the address just before.
 *  Only a visit of the last 20 seconds counts: an older one belongs to another error. */
export function freshVisit(v: unknown, now: number, maxAge = 20_000): number {
  const { uid, t } = (v ?? {}) as { uid?: unknown; t?: unknown };
  if (typeof uid !== "number" || !Number.isSafeInteger(uid) || uid <= 0 || typeof t !== "number") return 0;
  return now >= t && now - t <= maxAge ? uid : 0;
}
