// A community's money and history, an asset's details, and user lookups that include banned accounts. Reads only.
import { parseRevenue } from "../../../communities/public";
import type { Fetch } from "../../worker/roblox";
import { clampLimit, isFail, isObj, type Obj, pool, posInt, qs } from "../../worker/value";
import { maybeId, size } from "../args";
import { rowsOf } from "../cloud/shared";
import { transactions } from "../economy/read";
import { ask, get, idList, idOf, more, num, objectOf, pages, str, wrong } from "../kit";

const ECONOMY = "https://economy.roblox.com", GROUPS = "https://groups.roblox.com/v1", USERS = "https://users.roblox.com/v1", DEVELOP = "https://develop.roblox.com/v1";
const PATIENT = { patience: 10_000 };
const o = (v: unknown): Obj => isObj(v) ? v : {};
const why = (r: { ok: boolean; error?: string; details?: unknown }) => { const s = o(r.details).status; return s ? `Roblox answered ${String(s)}.` : r.error ?? "Unknown error."; };
const word = (p: Obj, key: string, max: number, like: string): string => { const v = str(p[key]); return !v || (/^[A-Za-z]+$/.test(v) && v.length > 1 && v.length <= max) ? v : wrong(`${key} must be a word like ${like}.`); };
/** At most 200 rows an answer, so a chat is not flooded. */
const pageCount = (p: Obj, each: number): number => Math.min(clampLimit(p.pages, 1, 5), Math.ceil(200 / each));

async function asset(p: Obj, f: Fetch) {
  const assetId = idOf(p, "assetId"), kind = p.versions === "saved" || p.versions === "published" ? p.versions : null;
  const [d, versions] = await Promise.all([get(`${ECONOMY}/v2/assets/${assetId}/details`, f).then(o),
    kind && pages(`${DEVELOP}/assets/${assetId}/${kind}-versions?limit=${size(p)}&sortOrder=Desc`, f, 1, str(p.cursor)).catch((e: unknown) => { if (isFail(e)) return e.error; throw e; })]);
  const creator = o(d.Creator);
  return {
    assetId, name: d.Name ?? null, assetTypeId: d.AssetTypeId ?? null, productType: d.ProductType ?? null, creator: { type: creator.CreatorType ?? null, id: creator.CreatorTargetId ?? null, name: creator.Name ?? null },
    created: d.Created ?? null, updated: d.Updated ?? null, price: d.PriceInRobux ?? null, isForSale: d.IsForSale === true, sales: num(d.Sales), isLimited: d.IsLimited === true || d.IsLimitedUnique === true,
    ...(typeof versions === "string" ? { versionsError: versions } : versions ? {
      versions: versions.rows.map((v) => ({ version: v.assetVersionNumber ?? null, created: v.created ?? null, creatorType: v.creatorType ?? null, creatorId: v.creatorTargetId ?? null, ...(v.isPublished === undefined ? {} : { published: v.isPublished }) })),
      ...(versions.nextCursor ? { versionsNextCursor: versions.nextCursor } : {}),
    } : {}),
  };
}

async function groupRevenue(p: Obj, f: Fetch) {
  const groupId = idOf(p, "groupId"), period = ["day", "week", "month", "year"].includes(str(p.period)) ? str(p.period) : "month";
  const [funds, sums] = await Promise.all([ask(`${ECONOMY}/v1/groups/${groupId}/currency`, f, PATIENT), ask(`${ECONOMY}/v1/groups/${groupId}/revenue/summary/${period}`, f, PATIENT)]);
  if (!funds.ok && !sums.ok) throw o(sums.details).status === 429 ? sums : funds;
  const r = sums.ok && isObj(sums.data) ? parseRevenue(sums.data) : null;
  return { groupId, period, funds: num(objectOf(funds).robux), ...(r ? { pendingRobux: r.pending, totalRobux: r.total, lines: r.lines } : { revenueError: sums.ok ? "Roblox did not return a summary." : why(sums) }) };
}
async function groupTransactions(p: Obj, f: Fetch) {
  const groupId = idOf(p, "groupId"), type = word(p, "transactionType", 40, "Sale, Purchase, GroupPayout, AdSpend, EngagementPayout") || "Sale", limit = size(p);
  const got = await pages(`https://apis.roblox.com/transaction-records/v1/groups/${groupId}/transactions?transactionType=${type}&limit=${limit}&sortOrder=Desc`, f, pageCount(p, limit), str(p.cursor));
  const { tx, unreadable } = transactions(got.rows);
  return {
    groupId, transactionType: type, count: tx.length, totalRobux: tx.reduce((n, t) => n + t.amount, 0), ...(unreadable ? { unreadable } : {}),
    transactions: tx.map((t) => ({ at: new Date(t.at).toISOString(), type: t.type, name: t.name, itemId: t.itemId, itemType: t.itemType, counterparty: t.counterparty, place: t.place, amount: t.amount, pending: t.pending })),
    ...more(got), ...(got.rateLimited ? { note: "Roblox throttled this endpoint. Results are partial: wait about a minute and continue with nextCursor." } : {}),
  };
}
const short = (v: unknown): unknown => { const s = typeof v === "string" ? v : JSON.stringify(v); return s && s.length > 300 ? s.slice(0, 300) + "…" : s; };
async function auditLog(p: Obj, f: Fetch) {
  const groupId = idOf(p, "groupId"), limit = size(p, 50), q = qs({ sortOrder: "Desc", limit, actionType: word(p, "actionType", 60, "ChangeRank or RemoveMember"), userId: maybeId(p, "userId") });
  const got = await pages(`${GROUPS}/groups/${groupId}/audit-log${q}`, f, pageCount(p, limit), str(p.cursor));
  const entries = got.rows.map((r) => {
    const actor = o(r.actor), user = o(actor.user), role = o(actor.role);
    return { created: r.created ?? null, actionType: r.actionType ?? null, actor: { userId: user.userId ?? null, username: user.username ?? null, role: role.name ?? null, rank: role.rank ?? null }, description: short(r.description) };
  });
  return { groupId, count: entries.length, entries, ...more(got) };
}

// ── users ──
const lower = (v: unknown): string => str(v).toLowerCase();
function namesOf(p: Obj, max: number): string[] {
  const list = Array.isArray(p.usernames) ? p.usernames.map((x) => str(x).trim()) : [];
  if (list.length > max || list.includes("")) wrong(`usernames must list at most ${max} names.`);
  return [...new Set(list)];
}
const post = async (path: string, body: Obj, f: Fetch): Promise<Obj[]> => rowsOf(await get(USERS + path, f, { method: "POST", body: { ...body, excludeBannedUsers: false } })).filter((u) => posInt(u.id));
const byName = (names: string[], f: Fetch) => names.length ? post("/usernames/users", { usernames: names }, f) : Promise.resolve([]);
const missing = (names: string[], rows: Obj[]): string[] => { const found = new Set(rows.flatMap((u) => [lower(u.requestedUsername), lower(u.name)])); return names.filter((n) => !found.has(n.toLowerCase())); };

async function memberLookup(p: Obj, f: Fetch) {
  const groupId = idOf(p, "groupId"), ids = idList(p, "userIds", 50), names = namesOf(p, 50), named = await byName(names, f), notFound = missing(names, named);
  const who = new Map<number, Obj>(named.map((u) => [posInt(u.id)!, { userId: u.id, name: u.name }]));
  for (const id of ids) if (!who.has(id)) who.set(id, { userId: id });
  if (!who.size && !names.length && p.includeRoles !== true) wrong("Give userIds or usernames (up to 50), or includeRoles: true.");
  const users = await pool([...who], 4, async ([id, u]): Promise<Obj> => {
    const r = await ask(`${GROUPS}/users/${id}/groups/roles`, f), rows = objectOf(r).data;
    if (!Array.isArray(rows)) return { ...u, error: r.ok ? "Roblox did not return this user's communities." : why(r) }; // not "no member": nobody knows
    const role = o(rows.find((x) => o(o(x).group).id === groupId)).role;
    return isObj(role) ? { ...u, member: true, roleId: role.id, roleName: role.name, rank: role.rank } : { ...u, member: false };
  });
  const out: Obj = { groupId, count: users.length, users, ...(notFound.length ? { notFound } : {}) };
  if (p.includeRoles === true) {
    const r = await ask(`${GROUPS}/groups/${groupId}/roles`, f), roles = objectOf(r).roles;
    if (Array.isArray(roles)) out.roles = roles.filter(isObj).map((x) => ({ id: x.id, name: x.name, rank: x.rank, memberCount: x.memberCount ?? null }));
    else out.rolesError = r.ok ? "Roblox did not return roles." : why(r);
  }
  return out;
}
async function userLookup(p: Obj, f: Fetch) {
  const ids = idList(p, "userIds"), names = namesOf(p, 100);
  if (!ids.length && !names.length) wrong("Give userIds or usernames (up to 100 each).");
  const [one, two] = await Promise.all([ids.length ? post("/users", { userIds: ids }, f) : [], byName(names, f)]);
  const found = new Map<number, Obj>([...one, ...two].map((u) => [posInt(u.id)!, { id: u.id, name: u.name, displayName: u.displayName, hasVerifiedBadge: u.hasVerifiedBadge === true, ...(u.requestedUsername ? { requestedUsername: u.requestedUsername } : {}) }]));
  const notFound = [...ids.filter((id) => !found.has(id)), ...missing(names, [...one, ...two])], users = [...found.values()];
  if (p.details !== false) await pool(users, 4, async (u) => {
    if (users.indexOf(u) >= 25) { u.isBanned = null; return; }
    const r = await ask(`${USERS}/users/${String(u.id)}`, f);
    if (r.ok && isObj(r.data)) { u.isBanned = r.data.isBanned === true; u.created = r.data.created ?? null; } else u.isBanned = null;
  });
  return { count: users.length, users, ...(notFound.length ? { notFound } : {}), note: "Includes banned users (excludeBannedUsers: false)." };
}
export const peopleReads = { "dev.asset": asset, "dev.groupRevenue": groupRevenue, "dev.groupTransactions": groupTransactions, "dev.auditLog": auditLog, "dev.memberLookup": memberLookup, "dev.userLookup": userLookup };
