// roxtra_group_* (info, members, joins, roles, permissions, exile) and roxtra_roblox_fetch.
import { type Answer, type Fetch, isRobloxUrl, notSent, refusal, request, requestError } from "../../worker/roblox";
import { bad, clampLimit, fail, type Failure, isObj, type Obj, ok, posInt, type Result } from "../../worker/value";
import { rawSpend } from "./raw";
import { createRole } from "./role";
export { use } from "../../worker/host";

const G = "https://groups.roblox.com/v1/groups";

const MAX_PAGES = 20;
/** Every page as one list, or the refusal. Past the limit: a failure that says where to go on, with what was read. */
async function pages(url: string, f: Fetch): Promise<{ r: Answer; next?: string }> {
  const at = new URL(url), seen = new Set<string>(), rows: unknown[] = [];
  for (;;) {
    seen.add(at.searchParams.get("cursor") ?? "");
    const r = await request(at.href, {}, f), d = r.data;
    if (!r.ok) return { r };
    if (!isObj(d) || !Array.isArray(d.data) || d.data.length > 100 || (d.nextPageCursor != null && typeof d.nextPageCursor !== "string")) throw new Error("Unexpected Roblox page.");
    rows.push(...d.data);
    const next = d.nextPageCursor || null, all = { ...r, data: { data: rows, nextPageCursor: null } };
    if (!next) return { r: all };
    if (seen.has(next)) throw new Error("Repeated cursor. Request individual pages.");
    if (seen.size === MAX_PAGES) return { r: all, next };
    at.searchParams.set("cursor", next);
  }
}
const tooMany = (next: string, data: unknown): Failure => fail("too_many_pages", `More than ${MAX_PAGES} pages. details.data holds what was read; go on with cursor = details.nextPageCursor, or request individual pages.`, { nextPageCursor: next, data });

/** Keep only the asked properties of every row, or of the object itself. */
function select(data: unknown, fields: unknown): unknown {
  if (!Array.isArray(fields)) return data;
  const pick = (row: unknown) => isObj(row) ? Object.fromEntries((fields as string[]).filter((k) => Object.hasOwn(row, k)).map((k) => [k, row[k]])) : row;
  return Array.isArray(data) ? data.map(pick) : isObj(data) && Array.isArray(data.data) ? { ...data, data: data.data.map(pick) } : pick(data);
}
function userIds(data: unknown, requests: boolean, noOwner = false): number[] {
  if (!isObj(data) || !Array.isArray(data.data)) throw new Error("Missing member list.");
  const ids = new Set<number>();
  for (const row of data.data as unknown[]) {
    const who = isObj(row) ? requests ? row.requester : row.user ?? row : null, id = isObj(who) && typeof who.userId === "number" ? posInt(who.userId) : null;
    if (!id) throw new Error("Missing member id.");
    if (noOwner) {
      const rank = isObj(row) && isObj(row.role) ? row.role.rank : null;
      if (!Number.isInteger(rank)) throw new Error("Cannot identify the owner on this page.");
      if (rank === 255) continue;
    }
    ids.add(id);
  }
  return [...ids];
}

/** A list of people, fixed before the first write, `size` at a time in order. The first problem stops it and says who was done. */
async function each(ids: readonly number[], size: number, send: (ids: readonly number[]) => Promise<Answer>, done: Obj): Promise<Result> {
  for (let i = 0; i < ids.length; i += size) {
    const now = ids.slice(i, i + size), progress = { completed: ids.slice(0, i), attempted: now, remaining: ids.length - i - now.length };
    let why: Failure;
    try {
      const r = await send(now); if (r.ok) continue;
      why = refusal(r);
    } catch (e) {
      if (notSent(e)) return { ...requestError(e), details: { ...progress, attempted: [], remaining: ids.length - i } };
      why = requestError(e);
    }
    return { ...why, details: { ...progress, ...(isObj(why.details) ? why.details : {}) } };
  }
  return ok({ ...done, count: ids.length });
}

// ── permissions ──
const leaf = (k: string) => k.slice(k.lastIndexOf(".") + 1);
/** { groupXPermissions: { key } }, { "groupXPermissions.key" } and { key } all become { key: value }. `as`: give every key this value instead. */
function flat(v: unknown, as?: boolean, out: Record<string, boolean> = {}): Record<string, boolean> {
  if (isObj(v)) for (const [k, x] of Object.entries(v)) if (typeof x === "boolean") out[leaf(k)] = as ?? x; else flat(x, as, out);
  return out;
}
/** Every permission name in an answer, wherever its `permissions` objects are. */
function names(resp: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  let found = false;
  const visit = (v: unknown): void => {
    if (Array.isArray(v)) return v.forEach(visit);
    if (!isObj(v)) return;
    if (isObj(v.permissions)) { found = true; flat(v.permissions, true, out); }
    for (const [k, x] of Object.entries(v)) if (k !== "permissions") visit(x);
  };
  visit(resp);
  return found ? out : flat(resp, true, out);
}
const OLD_NAMES = ["manageClan", "advertiseGroup", "addGroupPlaces"]; // still in the answer, refused in a PATCH

async function setPermissions(base: string, groupId: number, roleId: number, p: Obj, f: Fetch): Promise<Result> {
  const want: Record<string, boolean> = {}, skippedKeys: string[] = [], one = `${base}/roles/${roleId}/permissions`;
  if (p.grantAll === true) {
    const all = await request(`${base}/roles/permissions`, {}, f);
    if (all.ok) Object.assign(want, names(all.data)); else if (all.challengeId || all.challengeType) return refusal(all);
    if (!Object.keys(want).length) { const r = await request(one, {}, f); if (!r.ok) return refusal(r); Object.assign(want, names(r.data)); }
    for (const k of OLD_NAMES) if (k in want) { delete want[k]; skippedKeys.push(k); }
    if (!Object.keys(want).length) return bad("Roblox returned no writable permission names.");
  }
  Object.assign(want, flat(p.permissions));
  const updatedKeys = Object.keys(want);
  if (!updatedKeys.length) return bad("Give permissions or grantAll.");
  const r = await request(one, { method: "PATCH", body: { permissions: want } }, f);
  if (!r.ok) return refusal(r, { attemptedKeys: updatedKeys });
  const now = await request(one, {}, f);
  if (!now.ok) return refusal(now, { writeAccepted: true });
  const got = new Map(Object.entries(flat(isObj(now.data) ? now.data.permissions ?? now.data : null)).map(([k, v]) => [k.toLowerCase(), v]));
  const unconfirmed = updatedKeys.filter((k) => got.get(k.toLowerCase()) !== want[k]); // Roblox can accept a permission and not apply it
  return unconfirmed.length ? fail("permissions_mismatch", "Roblox accepted the write but did not confirm every permission.", { groupId, roleId, unconfirmed, skippedKeys, permissions: now.data })
    : ok({ groupId, roleId, updatedKeys, skippedKeys, permissions: now.data });
}

/** isPrivate is left out of the answer when it is false. */
export function visibility(role: unknown, hidden: unknown): Failure | null {
  return hidden === undefined || (isObj(role) && posInt(role.id) && (role.isPrivate ?? false) === hidden) ? null
    : fail("visibility_mismatch", "Roblox accepted the write but did not confirm role visibility. Check the role before retrying.", { role });
}

async function info(base: string, groupId: number, p: Obj, f: Fetch): Promise<Result> {
  const want = (k: string) => !Array.isArray(p.fields) || p.fields.includes(k), get = (on: boolean, path: string) => on ? request(base + path, {}, f) : null;
  // wait for all four, also when one fails: nothing may still be running when the account queue goes on
  const reads = await Promise.allSettled([get(want("group"), ""), get(want("membership"), "/membership"), get(want("roles"), "/roles"),
    get(p.includePermissions !== false && (want("rolePermissions") || want("permissionsError")), "/roles/permissions")]);
  const [group, membership, roles, perms] = reads.map((r) => { if (r.status === "rejected") throw r.reason; return r.value; });
  for (const r of [group, membership, roles]) if (r && !r.ok) return refusal(r);
  if (perms && !perms.ok && (perms.challengeId || perms.challengeType)) return refusal(perms);
  return ok(select({ groupId, group: group?.data, membership: membership?.data, roles: roles?.data, rolePermissions: perms?.ok ? perms.data : null,
    ...(perms && !perms.ok ? { permissionsError: `Roblox answered ${perms.status}.` } : {}) }, p.fields));
}

async function members(base: string, p: Obj, f: Fetch): Promise<Result> {
  const requests = p.kind === "joinRequests", roleId = p.roleId === undefined || p.roleId === null ? null : posInt(p.roleId);
  if (!requests && p.roleId != null && !roleId) return bad("roleId must be a positive integer.");
  if (p.excludeOwner && (!p.compact || p.roleId || requests || (p.kind !== undefined && p.kind !== "members"))) return bad("excludeOwner needs compact members without a role filter.");
  const cursor = typeof p.cursor === "string" && p.cursor ? `&cursor=${encodeURIComponent(p.cursor)}` : "";
  const url = `${base}${requests ? "/join-requests" : roleId ? `/roles/${roleId}/users` : "/users"}?limit=${clampLimit(p.limit, 100)}&sortOrder=${requests ? "Desc" : "Asc"}${cursor}`;
  const { r, next } = p.all === true ? await pages(url, f) : { r: await request(url, {}, f), next: undefined };
  if (!r.ok) return refusal(r);
  const data = p.compact === true && isObj(r.data) ? { userIds: userIds(r.data, requests, p.excludeOwner === true), nextPageCursor: r.data.nextPageCursor ?? null } : select(r.data, p.fields);
  return next ? tooMany(next, data) : ok(data);
}

async function rawFetch(p: Obj, f: Fetch): Promise<Result> {
  const url = isRobloxUrl(p.url), method = typeof p.method === "string" ? p.method.toUpperCase() : "GET";
  if (!url || typeof p.url !== "string") return fail("bad_url", "Only https://roblox.com URLs are allowed.");
  if (!["GET", "POST", "PATCH", "PUT", "DELETE"].includes(method)) return bad("Method not allowed.");
  const csrf = typeof p.csrf === "boolean" ? p.csrf : undefined;
  if (p.all === true && (method !== "GET" || p.body !== undefined || p.headers || csrf)) return bad("all needs a plain GET.");
  const show = (r: Answer): Result => ok({
    status: r.status, ok: r.ok,
    headers: { contentType: r.contentType, csrfToken: r.headerCsrf, challengeId: r.challengeId, challengeType: r.challengeType, challengeMetadata: r.challengeMetadata },
    data: r.ok ? select(r.data, p.fields) : r.data,
  });
  if (p.all === true) { const { r, next } = await pages(p.url, f); return next ? tooMany(next, select(r.data, p.fields)) : r.challengeId || r.challengeType ? refusal(r) : show(r); }
  const send = () => request(p.url as string, { method, body: p.body, headers: isObj(p.headers) ? p.headers as Record<string, string> : {}, csrf }, f);
  const r = method === "GET" ? await send() : await rawSpend(url, method, p.body, send, f);
  if (!("status" in r)) return r; // from the payment record, not from Roblox
  const a = r as Answer, why = a.ok ? null : refusal(a);
  return why && why.code !== "http_error" ? why : show(a);
}

export async function run(op: string, p: Obj, f: Fetch): Promise<Result> {
  try {
    if (p.hidden !== undefined && typeof p.hidden !== "boolean") return bad("hidden must be a boolean.");
    if (p.fields !== undefined && (!Array.isArray(p.fields) || !p.fields.length || p.fields.some((k) => typeof k !== "string" || !k))) return bad("fields must list property names.");
    if (op === "roblox.fetch") return await rawFetch(p, f);
    if (!/^group\.(info|members|join|acceptJoin|createRole|updateRole|setRolePermissions|setMemberRole|exile)$/.test(op)) return fail("unknown_op", "Unknown MCP operation.");
    const groupId = posInt(p.groupId), userId = posInt(p.userId), roleId = posInt(p.roleId), base = `${G}/${groupId}`;
    if (!groupId) return bad(op === "group.acceptJoin" && p.all === true ? "Give groupId and either userId or all." : "groupId must be a positive integer.");
    const send = (path: string, method: string, body?: unknown) => request(base + path, { method, body }, f);
    const plain = async (r: Promise<Answer>): Promise<Result> => { const a = await r; return a.ok ? ok(a.data) : refusal(a); };
    switch (op) {
      case "group.info": return await info(base, groupId, p, f);
      case "group.members": return await members(base, p, f);
      case "group.join": { const r = await send("/users", "POST", {}); return r.ok ? ok({ groupId, submitted: true, status: r.status, data: r.data }) : refusal(r); } // the community may still have to approve
      case "group.acceptJoin": {
        if (p.all !== true) return userId ? await plain(send(`/join-requests/users/${userId}`, "POST", {})) : bad("groupId and userId must be positive integers.");
        if (p.userId !== undefined) return bad("Give groupId and either userId or all.");
        const { r, next } = await pages(`${base}/join-requests?limit=100&sortOrder=Desc`, f);
        if (!r.ok) return refusal(r);
        const ids = userIds(r.data, true);
        return next ? fail("too_many_pages", `More than ${ids.length} people are waiting. Nobody was accepted: accept them by userId, or in parts on roblox.com.`) : await each(ids, 100, (UserIds) => send("/join-requests", "POST", { UserIds }), { groupId, roleId: undefined });
      }
      case "group.createRole": return await createRole(groupId, p, f);
      case "group.updateRole": {
        if (!roleId) return bad("groupId and roleId must be positive integers.");
        const r = await send(`/rolesets/${roleId}`, "PATCH", { name: p.name, description: p.description, rank: p.rank, isPrivate: p.hidden });
        return r.ok ? visibility(r.data, p.hidden) ?? ok(r.data) : refusal(r);
      }
      case "group.setRolePermissions": return roleId ? await setPermissions(base, groupId, roleId, p, f) : bad("groupId and roleId must be positive integers.");
      case "group.setMemberRole": {
        const setOne = (id: number) => send(`/users/${id}`, "PATCH", { roleId });
        if (p.userIds === undefined) return userId && roleId ? await plain(setOne(userId)) : bad("groupId, userId and roleId must be positive integers.");
        const list = p.userIds;
        if (!roleId || p.userId !== undefined || !Array.isArray(list) || !list.length || list.length > 2000 || list.some((x) => typeof x !== "number" || !posInt(x)))
          return bad("Give groupId, roleId and either userId or 1-2000 positive integer userIds.");
        return await each([...new Set(list as number[])], 1, ([id]) => setOne(id!), { groupId, roleId });
      }
      default: { // group.exile
        if (!userId) return bad("groupId and userId must be positive integers.");
        const r = await send(`/users/${userId}`, "DELETE");
        return r.ok ? ok({ groupId, userId, exiled: true }) : refusal(r);
      }
    }
  } catch (e) { return requestError(e); }
}
