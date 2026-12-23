// The requests behind the community hover card. Loaded with the first card.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:177938-178160 (Quick Previews, group branch: which endpoints and fields).
import { group, thumb } from "../../core/lookups";
import { read, sleep, type Life } from "../../core/net";
import { groupModel, type GroupCard } from "./public";

export async function loadGroup(life: Life, groupId: number): Promise<GroupCard | null> {
  const ask = (url: string) => read(life, url, { keep: true, maxAge: 600_000, parse: (raw) => raw });
  const games = ask(`https://games.roblox.com/v2/groups/${groupId}/games?accessFilter=2&limit=100&sortOrder=Desc`).catch(() => null), row = group(life, groupId).catch(() => null);
  const info = await ask(`https://groups.roblox.com/v1/groups/${groupId}`), late = sleep(life, 1200).then(() => null); // the card does not wait long for the visits and the date
  return groupModel(groupId, info, await Promise.race([games, late]), (await Promise.race([row, late]))?.["created"]);
}
export const groupIcon = (life: Life, groupId: number): Promise<string | null> => thumb(life, "groups/icons", groupId).catch(() => null);
