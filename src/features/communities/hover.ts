// The requests behind a community's hover card. Loaded with the first card, through public.ts.
import { group, rows, thumb } from "../../core/lookups";
import { ApiError, read, sleep, type Life } from "../../core/net";
import { groupModel, type GroupCard } from "./public";

const KEPT = { keep: true, maxAge: 5 * 60_000 }; // members and visits move slowly
const LATE = 1200; // ms: the date may have to wait a second for its turn (lookups.ts), then it still makes the card

/** null: Roblox's answer is no community. Rejects when that request fails; games and date may fail or come late, then their field is null. */
export async function loadGroup(life: Life, groupId: number): Promise<GroupCard | null> {
  let games: unknown, created: unknown;
  const main = read(life, `https://groups.roblox.com/v1/groups/${groupId}`, { ...KEPT, parse: (v) => { if (!groupModel(groupId, v)) throw new Error("No community in the answer"); return v; } }); // thrown, so it is not kept
  const extras = Promise.all([
    read(life, `https://games.roblox.com/v2/groups/${groupId}/games?accessFilter=2&limit=100&sortOrder=Desc`, { ...KEPT, parse: (v) => { rows(v); return v; } }).then((v) => { games = v; }, () => {}),
    group(life, groupId).then((g) => { created = g?.["created"]; }, () => {}),
  ]);
  let info: unknown;
  try { info = await main; } catch (e) { if (e instanceof ApiError || life.signal.aborted) throw e; return null; }
  await Promise.race([extras, sleep(life, LATE)]);
  return groupModel(groupId, info, games, created);
}
export const groupIcon = (life: Life, groupId: number): Promise<string | null> => thumb(life, "groups/icons", groupId).catch(() => null);
