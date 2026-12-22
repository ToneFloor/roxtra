// The requests behind the community hover card. Loaded with the first card.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:177938-178160 (Quick Previews, group branch: which endpoints and fields).
import { thumb } from "../../core/lookups";
import { read, type Life } from "../../core/net";
import { groupModel, type GroupCard } from "./public";

export async function loadGroup(life: Life, groupId: number): Promise<GroupCard | null> {
  const ask = (url: string) => read(life, url, { keep: true, maxAge: 600_000, parse: (raw) => raw }), extra = (url: string) => ask(url).catch(() => undefined); // visits and date may be missing
  const [info, games, v2] = await Promise.all([ask(`https://groups.roblox.com/v1/groups/${groupId}`), extra(`https://games.roblox.com/v2/groups/${groupId}/games?accessFilter=2&limit=100&sortOrder=Desc`), extra(`https://groups.roblox.com/v2/groups?groupIds=${groupId}`)]);
  return groupModel(groupId, info, games, v2);
}
export const groupIcon = (life: Life, groupId: number): Promise<string | null> => thumb(life, "groups/icons", groupId).catch(() => null);
