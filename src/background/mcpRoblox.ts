// Standalone Roblox API action engine for ROXTRA's live MCP bridge.
import { loginMark } from "./accountSession";

type Failure = { ok: false; error: string; code?: string; details?: unknown };
export type RpcResult = { ok: true; data: unknown } | Failure;

class BadUrlError extends Error {}

/** Only https roblox.com URLs, with no embedded credentials. */
export function isRobloxUrl(raw: string): URL | null {
  if (typeof raw !== "string" || !raw) return null;
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  const h = u.hostname;
  if (h !== "roblox.com" && !h.endsWith(".roblox.com")) return null;
  return u;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const bad = (error: string): RpcResult => ({ ok: false, code: "bad_request", error });

function posInt(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function clampLimit(v: unknown, def: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.floor(v)
    : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Math.floor(Number(v)) : def;
  return Math.max(1, Math.min(100, n));
}

// ── Roblox HTTP helper ───────────────────────────────────────────────────────
const csrfTokens = new Map<string, string>();

function retryDelay(header: string | null, attempt: number) {
  const ms = header === null ? NaN : Number.isFinite(Number(header)) ? Number(header) * 1000 : Date.parse(header) - Date.now();
  return Math.max(0, Number.isFinite(ms) ? ms : 500 * 2 ** attempt) + Math.floor(Math.random() * 200);
}

type RbxResponse = {
  status: number;
  ok: boolean;
  contentType: string | null;
  headerCsrf: string | null;
  challengeId: string | null;
  challengeType: string | null;
  challengeMetadata: string | null;
  retryAfter?: string;
  data: unknown;
};
type RbxInit = { method?: string; body?: unknown; headers?: Record<string, string>; csrf?: boolean };

async function rbxRequest(rawUrl: string, init: RbxInit, fetchImpl: typeof fetch): Promise<RbxResponse> {
  const url = isRobloxUrl(rawUrl);
  if (!url) throw new BadUrlError();
  const method = (init.method ?? "GET").toUpperCase();
  const wantCsrf = init.csrf ?? method !== "GET";
  const bodyText = init.body === undefined ? undefined : JSON.stringify(init.body);

  const mark = wantCsrf ? await loginMark() : null;
  let token = mark ? csrfTokens.get(mark) : undefined, refreshed = false, retries = 0;
  for (;;) {
    const headers: Record<string, string> = { accept: "application/json" };
    if (init.headers) for (const [k, v] of Object.entries(init.headers)) if (typeof v === "string") headers[k.toLowerCase()] = v;
    if (bodyText !== undefined && !headers["content-type"]) headers["content-type"] = "application/json";
    if (token) headers["x-csrf-token"] = token;
    const res = await fetchImpl(url.toString(), {
      method, credentials: "include", cache: "no-store", redirect: "error", headers, body: bodyText, signal: AbortSignal.timeout(15_000),
    });
    const fresh = res.headers.get("x-csrf-token"), retryAfter = res.headers.get("retry-after");
    const challengeId = res.headers.get("rblx-challenge-id"), challengeType = res.headers.get("rblx-challenge-type");
    const text = await res.text();
    if (!challengeId && !challengeType) {
      if (wantCsrf && res.status === 403 && fresh && !refreshed) {
        refreshed = true;
        token = fresh;
        if (mark) {
          csrfTokens.set(mark, fresh);
          if (csrfTokens.size > 12) csrfTokens.delete(csrfTokens.keys().next().value!);
        }
        continue;
      }
      // A 5xx after a purchase or other mutation has an unknown outcome. Never replay it.
      if (retries < 2 && (res.status === 429 || (method === "GET" && res.status >= 500))) {
        const ms = retryDelay(retryAfter, retries++);
        if (ms <= 5200) {
          await new Promise((resolve) => setTimeout(resolve, ms));
          continue;
        }
      }
    }
    let data: unknown = null;
    if (text) { try { data = JSON.parse(text); } catch { data = text; } }
    return {
      status: res.status, ok: res.ok, contentType: res.headers.get("content-type"), headerCsrf: fresh,
      challengeId, challengeType, challengeMetadata: res.headers.get("rblx-challenge-metadata"),
      ...(retryAfter ? { retryAfter } : {}), data,
    };
  }
}

const challengeOf = (r: RbxResponse): Failure | null =>
  r.status === 403 && (r.challengeId || r.challengeType)
    ? {
      ok: false, code: "challenge", error: /twostep|2step/i.test(r.challengeType ?? "")
        ? "Roblox requires 2-Step Verification. Complete it on Roblox before retrying."
        : "Roblox requires a verification challenge for this action.",
      details: { status: r.status, challengeId: r.challengeId, challengeType: r.challengeType, challengeMetadata: r.challengeMetadata, data: r.data },
    }
    : null;

const httpError = (r: RbxResponse, extra: Obj = {}): Failure => ({
  ok: false, code: "http_error", error: `Roblox answered ${r.status}.`, details: { status: r.status, data: r.data, ...(r.retryAfter ? { retryAfter: r.retryAfter } : {}), ...extra },
});

// ── permissions helpers ──────────────────────────────────────────────────────
const leafOf = (k: string) => { const i = k.lastIndexOf("."); return i >= 0 ? k.slice(i + 1) : k; };

/** Accepts nested { groupXPermissions: { key: bool } }, dotted { "groupXPermissions.key": bool } and flat { key: bool }. */
function flattenPermsInput(input: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  const walk = (v: unknown) => {
    if (!isObj(v)) return;
    for (const [k, val] of Object.entries(v)) {
      if (typeof val === "boolean") out[leafOf(k)] = val;
      else if (isObj(val)) walk(val);
    }
  };
  walk(input);
  return out;
}

/** Every boolean leaf permission key found in a permissions response, all set to true. */
function discoverPerms(resp: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  let sawPermissions = false;
  const walkPerms = (v: unknown) => {
    if (!isObj(v)) return;
    for (const [k, val] of Object.entries(v)) {
      if (typeof val === "boolean") out[leafOf(k)] = true;
      else if (isObj(val)) walkPerms(val);
    }
  };
  const visit = (v: unknown) => {
    if (Array.isArray(v)) { for (const item of v) visit(item); return; }
    if (!isObj(v)) return;
    if (isObj(v.permissions)) { sawPermissions = true; walkPerms(v.permissions); }
    for (const [k, val] of Object.entries(v)) {
      if (k === "permissions") continue;
      if (Array.isArray(val) || isObj(val)) visit(val);
    }
  };
  visit(resp);
  if (!sawPermissions) walkPerms(resp);
  return out;
}

const RBX_GROUPS = "https://groups.roblox.com/v1/groups";
const RBX_CLOUD_AUTH = "https://apis.roblox.com/cloud-authentication/v1";

// Groups v1 Create/UpdateRoleSetRequest.isPrivate. The role response omits false.
function visibilityError(role: unknown, hidden: unknown): RpcResult | null {
  if (hidden === undefined || (isObj(role) && posInt(role.id) && (role.isPrivate ?? false) === hidden)) return null;
  return { ok: false, code: "visibility_mismatch", error: "Roblox accepted the write but did not confirm role visibility. Check the role before retrying.", details: { role } };
}

const MAX_PAGES = 20;
async function pages(url: string, fetchImpl: typeof fetch): Promise<RbxResponse> {
  const next = new URL(url), seen = new Set<string>(), rows: unknown[] = [];
  for (;;) {
    const cursor = next.searchParams.get("cursor") ?? "";
    if (seen.has(cursor) || seen.size === MAX_PAGES) throw new Error("Repeated cursor or more than 20 pages. Request individual pages.");
    seen.add(cursor);
    const res = await rbxRequest(next.href, {}, fetchImpl);
    if (!res.ok) return res;
    const page = res.data;
    if (!isObj(page) || !Array.isArray(page.data) || page.data.length > 100 ||
        (page.nextPageCursor != null && typeof page.nextPageCursor !== "string")) throw new Error("Unexpected Roblox page.");
    rows.push(...page.data);
    if (!page.nextPageCursor) return { ...res, data: { data: rows, nextPageCursor: null } };
    next.searchParams.set("cursor", page.nextPageCursor);
  }
}

function select(data: unknown, fields: unknown) {
  if (!Array.isArray(fields)) return data;
  const pick = (row: unknown) => isObj(row) ? Object.fromEntries(fields.filter(k => Object.hasOwn(row, k)).map(k => [k, row[k]])) : row;
  return Array.isArray(data) ? data.map(pick) : isObj(data) && Array.isArray(data.data)
    ? { ...data, data: data.data.map(pick) } : pick(data);
}

function memberIds(data: unknown, requests: boolean, excludeOwner = false) {
  if (!isObj(data) || !Array.isArray(data.data)) throw new Error("Missing member list.");
  const ids = new Set<number>();
  for (const row of data.data) {
    const user = requests ? row?.requester : row?.user ?? row;
    if (!Number.isSafeInteger(user?.userId) || user.userId <= 0) throw new Error("Missing member id.");
    if (excludeOwner) {
      if (!Number.isInteger(row.role?.rank)) throw new Error("Cannot identify the owner on this page.");
      if (row.role.rank === 255) continue;
    }
    ids.add(user.userId);
  }
  return [...ids];
}

// Take a snapshot before accepting anything. Writes change the collection behind the cursor.
async function changeMembers(groupId: number, ids: number[], fetchImpl: typeof fetch, roleId?: number): Promise<RpcResult> {
  const base = `${RBX_GROUPS}/${groupId}`, size = roleId ? 1 : 100;
  for (let i = 0; i < ids.length; i += size) {
    const chunk = ids.slice(i, i + size);
    const progress = () => ({ completed: ids.slice(0, i), attempted: chunk, remaining: ids.length - i - chunk.length });
    try {
      const res = roleId
        ? await rbxRequest(`${base}/users/${chunk[0]}`, { method: "PATCH", body: { roleId } }, fetchImpl)
        : await rbxRequest(base + "/join-requests", { method: "POST", body: { UserIds: chunk } }, fetchImpl);
      if (!res.ok) {
        const failure = challengeOf(res) ?? httpError(res);
        return { ...failure, details: { ...progress(), ...(isObj(failure.details) ? failure.details : {}) } };
      }
    } catch (e) {
      return { ...requestError(e), details: progress() };
    }
  }
  return { ok: true, data: { groupId, roleId, count: ids.length } };
}

function requestError(e: unknown): Failure {
  if (e instanceof Error && e.name === "AbortError") return { ok: false, code: "aborted", error: e.message };
  if (e instanceof Error && e.name === "TimeoutError") return { ok: false, code: "timeout", error: "Roblox timed out. Check write status before retrying." };
  if (e instanceof BadUrlError) return { ok: false, code: "bad_url", error: "Only https://roblox.com URLs are allowed." };
  return { ok: false, code: "error", error: e instanceof Error ? e.message : "Roblox request failed." };
}

export async function handleRobloxRpc(op: string, params: Record<string, unknown>, fetchImpl: typeof fetch = fetch): Promise<RpcResult> {
  const p: Obj = isObj(params) ? params : {};
  try {
    if (p.hidden !== undefined && typeof p.hidden !== "boolean") return bad("hidden must be a boolean.");
    if (p.fields !== undefined && (!Array.isArray(p.fields) || !p.fields.length || p.fields.some(k => typeof k !== "string" || !k))) return bad("fields must list property names.");
    switch (op) {
      case "roblox.fetch": {
        const rawUrl = typeof p.url === "string" ? p.url : "";
        if (!isRobloxUrl(rawUrl)) return { ok: false, code: "bad_url", error: "Only https://roblox.com URLs are allowed." };
        const method = typeof p.method === "string" ? p.method.toUpperCase() : "GET";
        if (!["GET", "POST", "PATCH", "PUT", "DELETE"].includes(method)) return bad("Method not allowed.");
        const headers: Record<string, string> = {};
        if (isObj(p.headers)) for (const [k, v] of Object.entries(p.headers)) if (typeof v === "string") headers[k] = v;
        const body = "body" in p && p.body !== undefined ? p.body : undefined;
        const csrf = typeof p.csrf === "boolean" ? p.csrf : undefined;
        if (p.all === true && (method !== "GET" || body !== undefined || p.headers || csrf)) return bad("all needs a plain GET.");
        const res = p.all === true ? await pages(rawUrl, fetchImpl) : await rbxRequest(rawUrl, { method, body, headers, csrf }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        return {
          ok: true,
          data: {
            status: res.status, ok: res.ok,
            headers: {
              contentType: res.contentType, csrfToken: res.headerCsrf, challengeId: res.challengeId,
              challengeType: res.challengeType, challengeMetadata: res.challengeMetadata,
            },
            data: res.ok ? select(res.data, p.fields) : res.data,
          },
        };
      }

      case "group.info": {
        const groupId = posInt(p.groupId);
        if (!groupId) return bad("groupId must be a positive integer.");
        const base = `${RBX_GROUPS}/${groupId}`;
        const reads = await Promise.allSettled([
          rbxRequest(base, {}, fetchImpl), rbxRequest(base + "/membership", {}, fetchImpl),
          rbxRequest(base + "/roles", {}, fetchImpl),
          p.includePermissions !== false ? rbxRequest(base + "/roles/permissions", {}, fetchImpl) : null,
        ] as const);
        // Finish every read before releasing the account queue, even when one times out.
        const [group, membership, roles, perm] = reads.map(r => {
          if (r.status === "rejected") throw r.reason;
          return r.value;
        });
        if (!group || !membership || !roles) return bad("Missing group data.");
        for (const r of [group, membership, roles]) if (!r.ok) return challengeOf(r) ?? httpError(r);
        if (perm && !perm.ok) {
          const ch = challengeOf(perm); if (ch) return ch;
        }
        const rolePermissions = perm?.ok ? perm.data : null;
        const permissionsError = perm && !perm.ok ? `Roblox answered ${perm.status}.` : undefined;
        return {
          ok: true,
          data: select({ groupId, group: group.data, membership: membership.data, roles: roles.data, rolePermissions, ...(permissionsError ? { permissionsError } : {}) }, p.fields),
        };
      }

      case "group.join": {
        const groupId = posInt(p.groupId);
        if (!groupId) return bad("groupId must be a positive integer.");
        const res = await rbxRequest(`${RBX_GROUPS}/${groupId}/users`, { method: "POST", body: {} }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        // A successful submission can still need group approval.
        return { ok: true, data: { groupId, submitted: true, status: res.status, data: res.data } };
      }

      case "group.members": {
        const groupId = posInt(p.groupId);
        if (!groupId) return bad("groupId must be a positive integer.");
        const kind = typeof p.kind === "string" ? p.kind : "members";
        const limit = clampLimit(p.limit, 100);
        const cursorQ = typeof p.cursor === "string" && p.cursor ? `&cursor=${encodeURIComponent(p.cursor)}` : "";
        let url: string;
        if (kind === "joinRequests") {
          url = `${RBX_GROUPS}/${groupId}/join-requests?limit=${limit}&sortOrder=Desc${cursorQ}`;
        } else if (p.roleId !== undefined && p.roleId !== null) {
          const roleId = posInt(p.roleId);
          if (!roleId) return bad("roleId must be a positive integer.");
          url = `${RBX_GROUPS}/${groupId}/roles/${roleId}/users?limit=${limit}&sortOrder=Asc${cursorQ}`;
        } else {
          url = `${RBX_GROUPS}/${groupId}/users?limit=${limit}&sortOrder=Asc${cursorQ}`;
        }
        if (p.excludeOwner && (!p.compact || p.roleId || kind !== "members")) return bad("excludeOwner needs compact members without a role filter.");
        const res = p.all === true ? await pages(url, fetchImpl) : await rbxRequest(url, {}, fetchImpl);
        if (!res.ok) return challengeOf(res) ?? httpError(res);
        if (p.compact === true && isObj(res.data)) return { ok: true, data: {
          userIds: memberIds(res.data, kind === "joinRequests", p.excludeOwner === true), nextPageCursor: res.data.nextPageCursor ?? null,
        } };
        return { ok: true, data: select(res.data, p.fields) };
      }

      case "group.acceptJoin": {
        const groupId = posInt(p.groupId); const userId = posInt(p.userId);
        if (p.all === true) {
          if (!groupId || p.userId !== undefined) return bad("Give groupId and either userId or all.");
          const res = await pages(`${RBX_GROUPS}/${groupId}/join-requests?limit=100&sortOrder=Desc`, fetchImpl);
          if (!res.ok) return challengeOf(res) ?? httpError(res);
          return await changeMembers(groupId, memberIds(res.data, true), fetchImpl);
        }
        if (!groupId || !userId) return bad("groupId and userId must be positive integers.");
        const res = await rbxRequest(`${RBX_GROUPS}/${groupId}/join-requests/users/${userId}`, { method: "POST", body: {} }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        return { ok: true, data: res.data };
      }

      case "group.createRole": {
        const groupId = posInt(p.groupId);
        if (!groupId) return bad("groupId must be a positive integer.");
        const name = typeof p.name === "string" ? p.name : "";
        if (!name.trim()) return bad("name is required.");
        const rank = typeof p.rank === "number" ? p.rank : typeof p.rank === "string" && p.rank.trim() !== "" ? Number(p.rank) : NaN;
        if (!Number.isInteger(rank) || rank < 1 || rank > 254) return bad("rank must be an integer between 1 and 254.");
        const description = typeof p.description === "string" ? p.description : "";
        const body = { name, description, rank, usingGroupFunds: p.usingGroupFunds === true, isPrivate: p.hidden };
        const res = await rbxRequest(`${RBX_GROUPS}/${groupId}/rolesets/create`, { method: "POST", body }, fetchImpl);
        if (!res.ok) return challengeOf(res) ?? httpError(res);
        const mismatch = visibilityError(res.data, p.hidden);
        if (mismatch) return mismatch;
        return { ok: true, data: { role: res.data, ...(p.hidden === true ? { hiddenApplied: true, hiddenStatus: res.status } : {}) } };
      }

      case "group.updateRole": {
        const groupId = posInt(p.groupId); const roleId = posInt(p.roleId);
        if (!groupId || !roleId) return bad("groupId and roleId must be positive integers.");
        const body: Obj = {};
        if (p.name !== undefined) body.name = p.name;
        if (p.description !== undefined) body.description = p.description;
        if (p.rank !== undefined) body.rank = p.rank;
        if (p.hidden !== undefined) body.isPrivate = p.hidden;
        const res = await rbxRequest(`${RBX_GROUPS}/${groupId}/rolesets/${roleId}`, { method: "PATCH", body }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        return visibilityError(res.data, p.hidden) ?? { ok: true, data: res.data };
      }

      case "group.setRolePermissions": {
        const groupId = posInt(p.groupId); const roleId = posInt(p.roleId);
        if (!groupId || !roleId) return bad("groupId and roleId must be positive integers.");
        const flatPerms: Record<string, boolean> = {};
        const skippedKeys: string[] = [];
        if (p.grantAll === true) {
          const all = await rbxRequest(`${RBX_GROUPS}/${groupId}/roles/permissions`, {}, fetchImpl);
          const challenge = challengeOf(all); if (challenge) return challenge;
          if (all.ok) Object.assign(flatPerms, discoverPerms(all.data));
          if (!Object.keys(flatPerms).length) {
            const one = await rbxRequest(`${RBX_GROUPS}/${groupId}/roles/${roleId}/permissions`, {}, fetchImpl);
            if (!one.ok) return challengeOf(one) ?? httpError(one);
            Object.assign(flatPerms, discoverPerms(one.data));
          }
          // Legacy fields still appear on GET, but Roblox rejects them on PATCH.
          for (const k of ["manageClan", "advertiseGroup", "addGroupPlaces"]) if (k in flatPerms) {
            delete flatPerms[k];
            skippedKeys.push(k);
          }
          if (!Object.keys(flatPerms).length) return bad("Roblox returned no writable permission names.");
        }
        Object.assign(flatPerms, flattenPermsInput(p.permissions));
        if (!Object.keys(flatPerms).length) return bad("Give permissions or grantAll.");
        const res = await rbxRequest(`${RBX_GROUPS}/${groupId}/roles/${roleId}/permissions`, { method: "PATCH", body: { permissions: flatPerms } }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res, { attemptedKeys: Object.keys(flatPerms) });
        const latest = await rbxRequest(`${RBX_GROUPS}/${groupId}/roles/${roleId}/permissions`, {}, fetchImpl);
        if (!latest.ok) return challengeOf(latest) ?? httpError(latest, { writeAccepted: true });
        const actual = flattenPermsInput(isObj(latest.data) ? latest.data.permissions ?? latest.data : null);
        const unconfirmed = Object.keys(flatPerms).filter(k => actual[k] !== flatPerms[k]);
        if (unconfirmed.length) return { ok: false, code: "permissions_mismatch", error: "Roblox accepted the write but did not confirm every permission.",
          details: { groupId, roleId, unconfirmed, skippedKeys, permissions: latest.data } };
        return { ok: true, data: { groupId, roleId, updatedKeys: Object.keys(flatPerms), skippedKeys, permissions: latest.data } };
      }

      case "group.setMemberRole": {
        const groupId = posInt(p.groupId); const userId = posInt(p.userId); const roleId = posInt(p.roleId);
        if (p.userIds !== undefined) {
          if (!groupId || !roleId || p.userId !== undefined || !Array.isArray(p.userIds) || !p.userIds.length ||
              p.userIds.length > 2000 || p.userIds.some(id => !Number.isSafeInteger(id) || id <= 0))
            return bad("Give groupId, roleId and either userId or 1-2000 positive integer userIds.");
          return await changeMembers(groupId, [...new Set<number>(p.userIds)], fetchImpl, roleId);
        }
        if (!groupId || !userId || !roleId) return bad("groupId, userId and roleId must be positive integers.");
        const res = await rbxRequest(`${RBX_GROUPS}/${groupId}/users/${userId}`, { method: "PATCH", body: { roleId } }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        return { ok: true, data: res.data };
      }

      case "apikeys.scopes": {
        const res = await rbxRequest(`${RBX_CLOUD_AUTH}/scopes`, {}, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        return { ok: true, data: res.data };
      }

      case "apikeys.list": {
        const q = new URLSearchParams();
        q.set("limit", String(clampLimit(p.limit, 50)));
        if (typeof p.cursor === "string" && p.cursor) q.set("cursor", p.cursor);
        const creatorType = typeof p.creatorType === "string" ? p.creatorType : "";
        const creatorId = p.creatorId;
        if (creatorType === "Group" && creatorId !== undefined && creatorId !== null && creatorId !== "") {
          q.set("groupId", String(creatorId));
          q.set("creatorType", "Group");
        } else if (creatorType) {
          q.set("creatorType", creatorType);
        }
        const res = await rbxRequest(`${RBX_CLOUD_AUTH}/apiKeys?${q.toString()}`, {}, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        return { ok: true, data: res.data };
      }

      case "apikeys.create": {
        let body: unknown;
        if (isObj(p.rawBody)) {
          body = p.rawBody;
        } else {
          const name = typeof p.name === "string" ? p.name : "";
          if (!name.trim()) return bad("name is required.");
          const description = typeof p.description === "string" ? p.description : "";
          const creatorType = typeof p.creatorType === "string" ? p.creatorType : "User";
          const creatorId = p.creatorId;
          const scopes = Array.isArray(p.scopes) ? p.scopes : [];
          const allowedIps = Array.isArray(p.allowedIps) ? p.allowedIps : ["0.0.0.0/0"];
          const props: Obj = { name, description, isEnabled: true, allowedCidrs: allowedIps, scopes };
          if (p.expirationTime) props.expirationTime = p.expirationTime;
          body = { cloudAuthUserConfiguredProperties: props, ...(creatorType === "Group" && creatorId ? { groupId: creatorId } : {}) };
        }
        let res = await rbxRequest(`${RBX_CLOUD_AUTH}/apiKey`, { method: "POST", body }, fetchImpl);
        if (res.status === 404 || res.status === 405) {
          res = await rbxRequest(`${RBX_CLOUD_AUTH}/apiKeys`, { method: "POST", body }, fetchImpl);
        }
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        return { ok: true, data: res.data };
      }

      case "apikeys.revoke": {
        const apiKeyId = typeof p.apiKeyId === "string" ? p.apiKeyId.trim() : "";
        if (!apiKeyId) return bad("apiKeyId is required.");
        const res = await rbxRequest(`${RBX_CLOUD_AUTH}/apiKey/${encodeURIComponent(apiKeyId)}`, { method: "DELETE" }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        return { ok: true, data: res.data };
      }

      default:
        return { ok: false, code: "unknown_op", error: "Unknown MCP operation." };
    }
  } catch (e) {
    return requestError(e);
  }
}
