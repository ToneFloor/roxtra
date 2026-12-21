// Users by name or id, the communities they are in, and community search.
import { type Fetch, requestError } from "../../worker/roblox";
import { isFail, isObj, type Obj, pool, posInt, qs } from "../../worker/value";
import { ids, maybeId, size } from "../args";
import { get, me, num, str, wrong } from "../kit";
import { rowsOf, signedIn } from "./shared";

const USERS = "https://users.roblox.com/v1", GROUPS = "https://groups.roblox.com/v1";
const o = (v: unknown): Obj => isObj(v) ? v : {};
const person = (u: Obj): Obj => ({ id: u.id, name: u.name, displayName: u.displayName });

async function byNames(p: Obj, f: Fetch) {
  const names = Array.isArray(p.usernames) ? p.usernames.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()) : [];
  if (!names.length) wrong("usernames must be a non-empty array of strings.");
  const users: Obj[] = [];
  for (let i = 0; i < names.length; i += 100) users.push(...rowsOf(await get(`${USERS}/usernames/users`, f, { method: "POST", body: { usernames: names.slice(i, i + 100), excludeBannedUsers: p.excludeBannedUsers === true } }))
    .map((u) => ({ ...person(u), requestedUsername: u.requestedUsername, hasVerifiedBadge: u.hasVerifiedBadge === true })));
  const found = new Set(users.flatMap((u) => [str(u.requestedUsername), str(u.name)].map((x) => x.toLowerCase()))), notFound = names.filter((n) => !found.has(n.toLowerCase()));
  return { count: users.length, users, ...(notFound.length ? { notFound } : {}) };
}

async function user(p: Obj, f: Fetch): Promise<Obj> {
  const id = maybeId(p, "userId");
  let who: Obj;
  if (!id) who = { ...await signedIn(f), authenticated: true };
  else { const d = o(await get(`${USERS}/users/${id}`, f)); who = p.full === true ? d : { ...person(d), isBanned: d.isBanned === true, hasVerifiedBadge: d.hasVerifiedBadge === true, created: d.created ?? null }; }
  const real = posInt(who.id);
  return p.includeGroups === true && real ? { ...who, groups: (await groupsOf(real, {}, f)).groups } : who;
}

async function groupsOf(userId: number, p: Obj, f: Fetch) {
  const groupId = maybeId(p, "groupId"), min = num(p.minRank);
  const rows = rowsOf(await get(`${GROUPS}/users/${userId}/groups/roles`, f)).filter((r) => (!groupId || o(r.group).id === groupId) && (min === null || Number(o(r.role).rank) >= min));
  const groups = p.full === true ? rows : rows.map((r) => {
    const g = o(r.group), owner = o(g.owner), role = o(r.role);
    return { groupId: g.id, name: g.name, memberCount: g.memberCount ?? null, ownerId: owner.userId ?? owner.id ?? null, ownerName: owner.username ?? owner.name ?? null, roleId: role.id, roleName: role.name, rank: role.rank };
  });
  return { userId, count: groups.length, groups };
}
async function groups(p: Obj, f: Fetch) {
  if (p.userIds === undefined) return groupsOf(maybeId(p, "userId") ?? await me(f), p, f);
  if (p.userId !== undefined || !Array.isArray(p.userIds)) wrong("Give one userId or up to 100 userIds.");
  const list = (p.userIds as unknown[]).length ? ids(p, "userIds") : []; // an empty list is nobody, never the signed-in user
  const results = await pool(list, 4, async (id): Promise<Obj> => { try { return await groupsOf(id, p, f); } catch (e) { return { userId: id, ...(isFail(e) ? e : requestError(e)) }; } });
  return { count: results.length, results };
}

async function groupSearch(p: Obj, f: Fetch) {
  const keyword = str(p.keyword).trim() || wrong("keyword is required.");
  const d = o(await get(`${GROUPS}/groups/search${qs({ keyword, limit: size(p), cursor: p.cursor })}`, f)), rows = rowsOf(d);
  const found = p.full === true ? rows : rows.map((g) => ({ id: g.id, name: g.name, memberCount: g.memberCount ?? null, publicEntryAllowed: g.publicEntryAllowed === true }));
  return { keyword, count: found.length, ...(num(d.totalResults) === null ? {} : { totalResults: d.totalResults }), groups: found, ...(str(d.nextPageCursor) ? { nextCursor: d.nextPageCursor } : {}) };
}
export const users = { "users.byNames": byNames, "users.get": user, "users.groups": groups, "users.groupSearch": groupSearch };
