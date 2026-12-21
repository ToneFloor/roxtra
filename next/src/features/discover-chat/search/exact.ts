// The account with exactly this username, banned ones too.
import { read, type Life } from "../../../core/net";
import { must } from "../net";
import { rowsOf } from "../notify/model";
import { parseUsernameLookup, parseUserReply, type Account } from "./people";

/** `banned: null`: Roblox did not say. null: nobody has this name. Rejects when it could not be asked. */
export type Found = Account & { banned: boolean | null };
const HOST = "https://users.roblox.com/v1", KEEP = { maxAge: 300_000, retry: false } as const;
export async function findAccount(life: Life, username: string): Promise<Found | null> {
  const a = await read(life, `${HOST}/usernames/users`, { ...KEEP, body: { usernames: [username], excludeBannedUsers: false }, parse: (v) => { must(rowsOf(v), "username lookup"); return parseUsernameLookup(v, username); } });
  if (!a) return null;
  const more = await read(life, `${HOST}/users/${a.id}`, { ...KEEP, parse: (v) => must(parseUserReply(v, a.id), "account") }).catch(() => null);
  return { ...a, banned: more && more.banned };
}
