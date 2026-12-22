// Member check: repeated display names and near-identical pictures. A hint, never proof.
// Adapted from RoValra (GPL-3.0) features/groups/Antibots.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra. Same weights as its scan.
import type { Member } from "./members";

export type Suspect = Member & { readonly score: number; readonly sameName: number; readonly sameLook: number };
const step = (n: number, table: readonly (readonly [number, number])[]) => table.find(([from]) => n >= from)?.[1] ?? 0;
const NAME = [[25, 60], [10, 50], [4, 35], [2, 20]] as const, LOOK = [[10, 40], [5, 30], [3, 15], [2, 10]] as const;
/** `looks`: groups of user ids with nearly the same picture. Highest score first. */
export function suspects(members: readonly Member[], looks: readonly (readonly number[])[], min = 20): Suspect[] {
  const names = new Map<string, number>(), look = new Map(looks.flatMap((g) => g.map((x) => [x, g.length] as const)));
  for (const m of members) names.set(m.displayName, (names.get(m.displayName) ?? 0) + 1);
  return members.map((m) => { const sameName = names.get(m.displayName) ?? 0, sameLook = look.get(m.userId) ?? 0; return { ...m, sameName, sameLook, score: Math.min(100, step(sameName, NAME) + step(sameLook, LOOK)) }; })
    .filter((m) => m.score >= min).sort((a, b) => b.score - a.score || a.userId - b.userId);
}
export const reason = (s: Suspect): string => [s.sameName > 1 ? `display name used by ${s.sameName} members` : "", s.sameLook > 1 ? `avatar near-identical to ${s.sameLook - 1} other${s.sameLook > 2 ? "s" : ""}` : ""].filter(Boolean).join("; ");
