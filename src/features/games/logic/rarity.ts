// How hard a badge is to win, in Roblox's words. A file of its own because public.ts gives it to other areas and may run nothing at import; badges.ts does.
/** Each word counts from this percentage up. */
const RARITY: readonly (readonly [number, string])[] = [[90, "Freebie"], [80, "Cake Walk"], [50, "Easy"], [30, "Moderate"], [20, "Challenging"], [10, "Hard"], [5, "Extreme"], [1, "Insane"]];
export const rarityLabel = (pct: number): string => RARITY.find(([from]) => pct >= from)?.[1] ?? "Impossible";
