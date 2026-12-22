// roxtra_friends.
import type { Fetch } from "../../worker/roblox";
import { clampLimit, isObj, type Obj, posInt, qs } from "../../worker/value";
import { cursor, ids, maybeId, oneOf, size, text } from "../args";
import { call, get, idOf, me, req, sent, stop, type Tools, unsent, wrong } from "../kit";

const FR = "https://friends.roblox.com/v1", USERS = "https://users.roblox.com/v1/users", BLOCK = "https://apis.roblox.com/user-blocking-api/v1/users", TAG = "https://contacts.roblox.com/v1/user";
const user = async (p: Obj, f: Fetch): Promise<number> => maybeId(p, "userId") ?? me(f);
const page = (p: Obj, max?: number): string => qs({ limit: size(p, 25, max), cursor: cursor(p) });
/** A write on one user. */
const to = (path: (id: number) => string, body?: unknown) => call((p) => req("POST", path(idOf(p, "userId")), body));

/** Roblox leaves the names out of its friend lists. One lookup per 100 people; without it the ids stay, with a note. */
async function named(url: string, f: Fetch): Promise<unknown> {
  const d = await get(url, f), rows = (isObj(d) ? [d.data, d.PageItems].find(Array.isArray) ?? [] : []).filter(isObj) as Obj[];
  const who = (x: Obj) => posInt(x.id) ?? posInt(x.userId) ?? posInt(x.senderId), want = [...new Set(rows.filter((x) => !x.name).map(who))].filter((x) => x !== null), found = new Map<unknown, Obj>();
  try {
    for (let i = 0; i < want.length; i += 100) {
      const u = await get(USERS, f, { method: "POST", body: { userIds: want.slice(i, i + 100), excludeBannedUsers: false } });
      for (const x of isObj(u) && Array.isArray(u.data) ? u.data as unknown[] : []) if (isObj(x) && x.name) found.set(x.id, x);
    }
  } catch { /* the note says what is missing */ }
  for (const x of rows) { const u = found.get(who(x)); if (u) { x.name = u.name; x.displayName = u.displayName; } }
  const missing = want.filter((x) => !found.has(x)).length;
  return missing ? { ...d as Obj, note: `Names are missing for ${missing} of ${rows.length} users: Roblox did not return them. The ids are right.` } : d ?? {};
}
const people = (kind: "followers" | "followings") => async (p: Obj, f: Fetch) => {
  const base = `${FR}/users/${await user(p, f)}/${kind}`;
  return p.countOnly === true ? get(`${base}/count`, f) : named(base + page(p), f);
};

export const friends: Tools[string] = {
  list: async (p, f) => named(`${FR}/users/${await user(p, f)}/friends`, f),
  online: async (p, f) => named(`${FR}/users/${await user(p, f)}/friends/online`, f),
  requests: (p, f) => named(`${FR}/my/friends/requests${page(p)}`, f),
  request_count: call(() => req("GET", `${FR}/user/friend-requests/count`)),
  send_request: to((id) => `${FR}/users/${id}/request-friendship`, { friendshipOriginSourceType: "UserProfile" }), // what Roblox's profile page sends
  accept: to((id) => `${FR}/users/${id}/accept-friend-request`, {}),
  decline: to((id) => `${FR}/users/${id}/decline-friend-request`, {}),
  unfriend: to((id) => `${FR}/users/${id}/unfriend`, {}),
  follow: to((id) => `${FR}/users/${id}/follow`, {}),
  unfollow: to((id) => `${FR}/users/${id}/unfollow`, {}),
  status: call(async (p, f) => req("GET", `${FR}/users/${await me(f)}/friends/statuses${qs({ userIds: ids(p, "userIds").join(",") })}`)),
  followers: people("followers"), followings: people("followings"),
  trusted(p, f) {
    const kind = oneOf(p, "kind", ["candidates", "requests", "count", "status"] as const);
    if (kind === "status") return get(`${FR}/my/trusted-friends/${idOf(p, "userId")}/status`, f);
    if (p.userId !== undefined) wrong("userId goes only with kind status: the other kinds are always about your own account.");
    return kind === "count" ? get(`${FR}/user/trusted-friend-requests/count`, f) : named(`${FR}/my/trusted-friends/${kind}${page(p, 50)}`, f); // 100 answers 400
  },
  block: to((id) => `${BLOCK}/${id}/block-user`, {}),
  unblock: to((id) => `${BLOCK}/${id}/unblock-user`),
  blocked: call((p) => req("GET", `${BLOCK}/get-blocked-users${qs({ count: clampLimit(p.limit, 50, 50), cursor: cursor(p) })}`)),
  block_check: call(async (p, f) => req("POST", `${BLOCK}/batch-check-reciprocal-block`, { userIds: ids(p, "userIds"), requesterUserId: await me(f) })),
  alias_get: call((p) => req("POST", `${TAG}/get-tags`, { targetUserIds: ids(p, "userIds") })),
  async alias_set(p, f) {
    const alias = text(p, "alias", 20, 0), r = req("POST", `${TAG}/tag`, { targetUserId: idOf(p, "userId"), userTag: alias });
    if (p.dryRun === true) return unsent(r);
    if (alias) { // Roblox's own check of words and length; an empty alias clears it
      const v = await get(`${TAG}/tag/validate${qs({ alias })}`, f);
      if (isObj(v) && typeof v.status === "string" && v.status !== "Success") stop("invalid_alias", `Roblox refused the alias (${v.status}).`, v);
    }
    return sent(r, p, f);
  },
};
