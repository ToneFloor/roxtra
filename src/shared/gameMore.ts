// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-210.js:5150-5225 (Hidden Badges: earned badges of this experience's places that its badge list does not show), 26688-26716 (OrganizableTabs saved order)
// Pure helpers of content/gameMore.ts (tested by test/unit/gameoverview.test.mjs).

/** Tab ids in the saved order; tabs the save does not know keep their page order after the known ones; unknown saved ids are ignored. */
export function orderTabs(current: readonly string[], saved: readonly unknown[]): string[] {
  const known = saved.filter((id): id is string => typeof id === "string" && current.includes(id));
  return [...new Set([...known, ...current])];
}

export type HiddenBadge = { id: number; name: string; enabled: boolean };
/**
 * Your badges (`badges/v1/users/{uid}/badges` rows: id, name/displayName, enabled, awarder {id,type}) whose awarder is one of this
 * experience's places but which the experience's badge list (`badges/v1/universes/{id}/badges` rows) does not show.
 */
export function hiddenBadges(mine: readonly unknown[], listed: readonly unknown[], places: ReadonlySet<number>): HiddenBadge[] {
  const shown = new Set(listed.map((b) => (b as { id?: unknown })?.id).filter((x): x is number => typeof x === "number"));
  const out: HiddenBadge[] = [];
  const seen = new Set<number>();
  for (const raw of mine) {
    const b = raw as { id?: unknown; name?: unknown; displayName?: unknown; enabled?: unknown; awarder?: { id?: unknown; type?: unknown } } | null;
    const id = b?.id, aw = b?.awarder;
    if (typeof id !== "number" || seen.has(id) || shown.has(id)) continue;
    if (!aw || (aw.type !== undefined && aw.type !== "Place") || typeof aw.id !== "number" || !places.has(aw.id)) continue;
    seen.add(id);
    out.push({ id, name: String(b?.displayName || b?.name || `Badge ${id}`), enabled: b?.enabled !== false });
  }
  return out;
}

/** 237 -> "3:57". */
export const songTime = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
