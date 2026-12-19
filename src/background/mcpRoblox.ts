// Standalone Roblox API action engine for ROXTRA's live MCP bridge.
// No chrome.* access and no top-level listeners or storage reads: the background worker can import it safely.

export type RpcResult = { ok: true; data: unknown } | { ok: false; error: string; code?: string; details?: unknown };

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
let csrfToken = "";

type RbxResponse = {
  status: number;
  ok: boolean;
  contentType: string | null;
  headerCsrf: string | null;
  challengeId: string | null;
  challengeType: string | null;
  challengeMetadata: string | null;
  data: unknown;
};
type RbxInit = { method?: string; body?: unknown; headers?: Record<string, string>; csrf?: boolean };

async function rbxRequest(rawUrl: string, init: RbxInit, fetchImpl: typeof fetch): Promise<RbxResponse> {
  const url = isRobloxUrl(rawUrl);
  if (!url) throw new BadUrlError();
  const method = (init.method ?? "GET").toUpperCase();
  const wantCsrf = init.csrf ?? method !== "GET";
  const bodyText = init.body === undefined ? undefined : JSON.stringify(init.body);

  const send = (): Promise<Response> => {
    const headers: Record<string, string> = { accept: "application/json" };
    if (init.headers) for (const [k, v] of Object.entries(init.headers)) if (typeof v === "string") headers[k.toLowerCase()] = v;
    if (bodyText !== undefined && !headers["content-type"]) headers["content-type"] = "application/json";
    if (wantCsrf && csrfToken) headers["x-csrf-token"] = csrfToken;
    return fetchImpl(url.toString(), { method, credentials: "include", cache: "no-store", headers, body: bodyText });
  };

  let res = await send();
  if (res.status === 403) {
    const fresh = res.headers.get("x-csrf-token");
    if (fresh) {
      csrfToken = fresh;
      res = await send();
    }
  }
  const text = await res.text();
  let data: unknown = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  return {
    status: res.status, ok: res.ok,
    contentType: res.headers.get("content-type"),
    headerCsrf: res.headers.get("x-csrf-token"),
    challengeId: res.headers.get("rblx-challenge-id"),
    challengeType: res.headers.get("rblx-challenge-type"),
    challengeMetadata: res.headers.get("rblx-challenge-metadata"),
    data,
  };
}

const challengeOf = (r: RbxResponse): RpcResult | null =>
  r.status === 403 && r.challengeId
    ? {
      ok: false, code: "challenge", error: "Roblox requires a verification challenge for this action.",
      details: { status: r.status, challengeId: r.challengeId, challengeType: r.challengeType, challengeMetadata: r.challengeMetadata, data: r.data },
    }
    : null;

const httpError = (r: RbxResponse, extra: Obj = {}): RpcResult => ({
  ok: false, code: "http_error", error: `Roblox answered ${r.status}.`, details: { status: r.status, data: r.data, ...extra },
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

export async function handleRobloxRpc(op: string, params: Record<string, unknown>, fetchImpl: typeof fetch = fetch): Promise<RpcResult> {
  const p: Obj = isObj(params) ? params : {};
  try {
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
        const res = await rbxRequest(rawUrl, { method, body, headers, csrf }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        return {
          ok: true,
          data: {
            status: res.status, ok: res.ok,
            headers: {
              contentType: res.contentType, csrfToken: res.headerCsrf, challengeId: res.challengeId,
              challengeType: res.challengeType, challengeMetadata: res.challengeMetadata,
            },
            data: res.data,
          },
        };
      }

      case "group.info": {
        const groupId = posInt(p.groupId);
        if (!groupId) return bad("groupId must be a positive integer.");
        const base = `${RBX_GROUPS}/${groupId}`;
        const group = await rbxRequest(base, {}, fetchImpl);
        let ch = challengeOf(group); if (ch) return ch;
        if (!group.ok) return httpError(group);
        const membership = await rbxRequest(`${base}/membership`, {}, fetchImpl);
        ch = challengeOf(membership); if (ch) return ch;
        if (!membership.ok) return httpError(membership);
        const roles = await rbxRequest(`${base}/roles`, {}, fetchImpl);
        ch = challengeOf(roles); if (ch) return ch;
        if (!roles.ok) return httpError(roles);
        let rolePermissions: unknown = null; let permissionsError: string | undefined;
        if (p.includePermissions !== false) {
          const perm = await rbxRequest(`${base}/roles/permissions`, {}, fetchImpl);
          if (perm.ok) rolePermissions = perm.data;
          else permissionsError = `Roblox answered ${perm.status}.`;
        }
        return {
          ok: true,
          data: { groupId, group: group.data, membership: membership.data, roles: roles.data, rolePermissions, ...(permissionsError ? { permissionsError } : {}) },
        };
      }

      case "group.join": {
        const groupId = posInt(p.groupId);
        if (!groupId) return bad("groupId must be a positive integer.");
        const res = await rbxRequest(`${RBX_GROUPS}/${groupId}/users`, { method: "POST", body: {} }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        return { ok: true, data: { groupId, joined: true, status: res.status, data: res.data } };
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
        const res = await rbxRequest(url, {}, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        return { ok: true, data: res.data };
      }

      case "group.acceptJoin": {
        const groupId = posInt(p.groupId); const userId = posInt(p.userId);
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
        const usingGroupFunds = p.usingGroupFunds === true;
        const res = await rbxRequest(`${RBX_GROUPS}/${groupId}/rolesets/create`, { method: "POST", body: { name, description, rank, usingGroupFunds } }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        const createData = res.data;
        const roleId = isObj(createData) ? posInt(createData.id) ?? (isObj(createData.role) ? posInt(createData.role.id) : null) : null;
        if (p.hidden === true && roleId) {
          const patchRes = await rbxRequest(`${RBX_GROUPS}/${groupId}/rolesets/${roleId}`, { method: "PATCH", body: { name, description, rank, onlyShowRoleToMembers: true } }, fetchImpl);
          return { ok: true, data: { role: createData, hiddenApplied: patchRes.ok, hiddenStatus: patchRes.status, hiddenData: patchRes.data } };
        }
        return { ok: true, data: { role: createData } };
      }

      case "group.updateRole": {
        const groupId = posInt(p.groupId); const roleId = posInt(p.roleId);
        if (!groupId || !roleId) return bad("groupId and roleId must be positive integers.");
        const body: Obj = {};
        if (p.name !== undefined) body.name = p.name;
        if (p.description !== undefined) body.description = p.description;
        if (p.rank !== undefined) body.rank = p.rank;
        if (p.hidden !== undefined) body.onlyShowRoleToMembers = !!p.hidden;
        const res = await rbxRequest(`${RBX_GROUPS}/${groupId}/rolesets/${roleId}`, { method: "PATCH", body }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        return { ok: true, data: res.data };
      }

      case "group.setRolePermissions": {
        const groupId = posInt(p.groupId); const roleId = posInt(p.roleId);
        if (!groupId || !roleId) return bad("groupId and roleId must be positive integers.");
        const flatPerms: Record<string, boolean> = {};
        if (p.grantAll === true) {
          const all = await rbxRequest(`${RBX_GROUPS}/${groupId}/roles/permissions`, {}, fetchImpl);
          if (all.ok) Object.assign(flatPerms, discoverPerms(all.data));
          if (!Object.keys(flatPerms).length) {
            const one = await rbxRequest(`${RBX_GROUPS}/${groupId}/roles/${roleId}/permissions`, {}, fetchImpl);
            if (one.ok) Object.assign(flatPerms, discoverPerms(one.data));
          }
        }
        Object.assign(flatPerms, flattenPermsInput(p.permissions));
        const res = await rbxRequest(`${RBX_GROUPS}/${groupId}/roles/${roleId}/permissions`, { method: "PATCH", body: { permissions: flatPerms } }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res, { attemptedKeys: Object.keys(flatPerms) });
        const latest = await rbxRequest(`${RBX_GROUPS}/${groupId}/roles/${roleId}/permissions`, {}, fetchImpl);
        return { ok: true, data: { groupId, roleId, updatedKeys: Object.keys(flatPerms), permissions: latest.ok ? latest.data : null } };
      }

      case "group.setMemberRole": {
        const groupId = posInt(p.groupId); const userId = posInt(p.userId); const roleId = posInt(p.roleId);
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
    if (e instanceof BadUrlError) return { ok: false, code: "bad_url", error: "Only https://roblox.com URLs are allowed." };
    return { ok: false, code: "error", error: e instanceof Error ? e.message : String(e) };
  }
}
