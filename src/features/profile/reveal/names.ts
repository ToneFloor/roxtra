// Who is behind a card, from Roblox's answer for that id. Nothing is shown for an account Roblox has no real name for.
import { noRealName } from "../person";
import { id, obj, parsePeople, type Person } from "../parse.shared";
import type { Hit } from "./find";

export const parseReal = (v: unknown): Map<number, Person> => new Map(parsePeople(v).filter((p) => !noRealName(p.name) && !noRealName(p.displayName)).map((p) => [p.id, p]));
/** GET users.roblox.com/v1/users/{id}. null unless it is about that id and says whether it is banned. */
export function parseUser(v: unknown, uid: number): (Person & { banned: boolean }) | null {
  const o = obj(v), p = id(o?.["id"]) === uid && typeof o?.["isBanned"] === "boolean" ? parseReal({ data: [o] }).get(uid) : undefined;
  return p ? { ...p, banned: o?.["isBanned"] === true } : null;
}
/** The grey picture alone is no proof: a normal friend with a moderated avatar has it too, but then Roblox still shows the real name. */
export function isGone(why: Hit["why"], shown: string, p: Person): boolean {
  const t = shown.trim().toLowerCase().replace(/^@/, "");
  return why !== "maybe" || (t !== p.displayName.toLowerCase() && t !== p.name.toLowerCase());
}
