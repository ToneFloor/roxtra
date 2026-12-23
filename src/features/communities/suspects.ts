// "Check members": who shares a display name or a look with others, and how much that weighs. A hint, never proof.
import type { Member } from "./members";

export type Suspect = Member & { /** 0 to 100 */ readonly score: number; /** Members with this name, this one included. */ readonly sameName: number; /** Size of the picture group, this one included; 0: in none. */ readonly sameLook: number };

/** Every doubling of a group adds the same weight, up to 32 alike: among 100 to 500 members that is no chance any more.
 *  One signal ends at 50: a shared name or a shared look is half of the story, both together make 100. */
const points = (alike: number): number => (alike < 2 ? 0 : Math.round(Math.min(1, Math.log2(alike) / 5) * 50));
/** Three alike in one way, or a pair alike in both. A chance pair stays out. */
const MIN = points(3);
/** A badge warns from eight alike in one way. Bad takes both signals: one at its full weight and four alike in the other, or as much. */
export const WARN = points(8), BAD = points(32) + points(4);

export function suspects(members: readonly Member[], looks: readonly (readonly number[])[], min = MIN): Suspect[] {
  const names = new Map<string, number>(), look = new Map<number, number>();
  for (const m of members) names.set(m.displayName, (names.get(m.displayName) ?? 0) + 1);
  for (const group of looks) if (group.length > 1) for (const id of group) look.set(id, Math.max(look.get(id) ?? 0, group.length));
  return members.map((m) => {
    const sameName = names.get(m.displayName)!, sameLook = look.get(m.userId) ?? 0;
    return { ...m, score: points(sameName) + points(sameLook), sameName, sameLook };
  }).filter((s) => s.score > 0 && s.score >= min).sort((a, b) => b.score - a.score || a.userId - b.userId);
}

export const reason = (s: Suspect): string => [
  s.sameName > 1 && `display name used by ${s.sameName} members`,
  s.sameLook > 1 && `avatar near-identical to ${s.sameLook - 1} ${s.sameLook === 2 ? "other" : "others"}`,
].filter(Boolean).join("; ");
