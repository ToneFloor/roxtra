// Open Cloud API keys, experiences (universes), and user/group lookup RPC engine for ROXTRA's live MCP bridge.
import { bad, challengeOf, clampLimit, httpError, isObj, posInt, rbxRequest, requestError, type RbxResponse, type RpcResult } from "./mcpRoblox";

type Obj = Record<string, unknown>;
type RpcFail = Extract<RpcResult, { ok: false }>;
type ScopeEntry = { scopeType: string; targetParts: string[]; operations: string[]; allowAllOperations: boolean };
type CatalogScope = { scopeType: string; operation: string; targetType: string; groupAllowed: boolean };
type UniverseItem = {
  id: number;
  name: string;
  rootPlaceId: number | null;
  privacyType: string | null;
  isArchived: boolean;
  creatorType?: string;
  creatorTargetId?: number;
  creatorName?: string;
  raw?: Obj;
};

const RBX_CLOUD_AUTH = "https://apis.roblox.com/cloud-authentication/v1";
const RBX_UNIVERSES = "https://apis.roblox.com/universes/v1";
const RBX_DEVELOP = "https://develop.roblox.com/v1";
const RBX_USERS = "https://users.roblox.com/v1";
const RBX_GROUPS = "https://groups.roblox.com/v1";
const READ_CONCURRENCY = 6;

const badPage: RpcFail = { ok: false, code: "bad_response", error: "Roblox did not return the expected list." };

function resolveGroupId(p: Obj): number | null {
  const direct = posInt(p.groupId);
  if (direct) return direct;
  if (p.creatorType === "Group") return posInt(p.creatorId);
  return null;
}

async function mapPool<T, R>(items: readonly T[], concurrency: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  if (!items.length) return [];
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, concurrency), items.length) }, worker));
  return results;
}

// ── Scope & key-shape helpers ────────────────────────────────────────────────

function normalizeOwnerType(raw: unknown): string {
  if (raw === "OWNER_TYPE_GROUP" || raw === "Group") return "Group";
  if (raw === "OWNER_TYPE_USER" || raw === "User") return "User";
  return typeof raw === "string" && raw ? raw : "User";
}

function normalizeScopeEntry(raw: unknown): ScopeEntry | null {
  if (!isObj(raw)) return null;
  const scopeType = typeof raw.scopeType === "string" ? raw.scopeType.trim() : "";
  if (!scopeType) return null;
  if (!Array.isArray(raw.targetParts) || !raw.targetParts.length || !raw.targetParts.every(nonempty)) return null;
  if (!Array.isArray(raw.operations) || !raw.operations.every(nonempty)) return null;
  return { scopeType, targetParts: raw.targetParts, operations: [...new Set(raw.operations)], allowAllOperations: raw.allowAllOperations === true };
}

const nonempty = (s: unknown) => typeof s === "string" && s.trim().length > 0;
function validScopes(v: unknown): v is ScopeEntry[] {
  return Array.isArray(v) && v.every(s => normalizeScopeEntry(s) !== null);
}

function parseScopesInput(raw: unknown): ScopeEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: ScopeEntry[] = [];
  for (const item of raw) {
    const s = normalizeScopeEntry(item);
    if (s) out.push(s);
  }
  return out;
}

function scopeKey(s: ScopeEntry): string {
  return `${s.scopeType}\0${s.targetParts.join("\0")}`;
}

function mergeScopes(existing: ScopeEntry[], incoming: ScopeEntry[]): ScopeEntry[] {
  const byKey = new Map<string, ScopeEntry>();
  const order: string[] = [];
  for (const list of [existing, incoming]) {
    for (const s of list) {
      const k = scopeKey(s);
      const cur = byKey.get(k);
      if (!cur) {
        byKey.set(k, { scopeType: s.scopeType, targetParts: [...s.targetParts], operations: [...s.operations], allowAllOperations: s.allowAllOperations });
        order.push(k);
      } else {
        for (const op of s.operations) if (!cur.operations.includes(op)) cur.operations.push(op);
        if (s.allowAllOperations) cur.allowAllOperations = true;
      }
    }
  }
  return order.map((k) => byKey.get(k)!);
}

function countOperations(scopes: ScopeEntry[]): number {
  let n = 0;
  for (const s of scopes) n += s.operations.length;
  return n;
}

function compactKey(info: Obj): Obj {
  const props = isObj(info.cloudAuthUserConfiguredProperties) ? info.cloudAuthUserConfiguredProperties : {};
  const scopes = parseScopesInput(props.scopes);
  const badStatus = Array.isArray(info.cloudAuthBadStatus) ? info.cloudAuthBadStatus.filter((x): x is string => typeof x === "string") : [];
  const owner: Obj = { type: normalizeOwnerType(info.ownerType), id: info.ownerId ?? null };
  const out: Obj = {
    id: typeof info.id === "string" ? info.id : String(info.id ?? ""),
    name: typeof props.name === "string" ? props.name : "",
    owner,
    enabled: props.isEnabled !== false,
    scopeCount: scopes.length,
    operationCount: countOperations(scopes),
    secretPreview: typeof info.apikeySecretPreview === "string" ? info.apikeySecretPreview : "",
    lastUsed: typeof info.lastAccessedTime === "string" ? info.lastAccessedTime : null,
  };
  if (typeof props.expirationTime === "string" && props.expirationTime) out.expirationTime = props.expirationTime;
  if (badStatus.length) out.badStatus = badStatus;
  return out;
}

function unwrapCloudAuthInfo(data: unknown): Obj | null {
  if (!isObj(data)) return null;
  if (isObj(data.cloudAuthInfo)) return data.cloudAuthInfo;
  if ("id" in data || "cloudAuthUserConfiguredProperties" in data) return data;
  return null;
}

function parseCatalog(data: unknown): CatalogScope[] {
  const rawScopes = isObj(data) && Array.isArray(data.scopes) ? data.scopes : Array.isArray(data) ? data : [];
  const entries: CatalogScope[] = [];
  for (const s of rawScopes) {
    if (!isObj(s) || typeof s.scopeType !== "string" || !s.scopeType) continue;
    const operation = typeof s.operation === "string" ? s.operation : "";
    if (!operation) continue;
    entries.push({
      scopeType: s.scopeType,
      operation,
      targetType: typeof s.targetType === "string" ? s.targetType : "",
      groupAllowed: s.groupAllowed !== false,
    });
  }
  return entries;
}

// ── Roblox API helpers ───────────────────────────────────────────────────────

async function fetchAuthenticatedUser(fetchImpl: typeof fetch): Promise<{ ok: true; user: { id: number; name: string; displayName: string } } | RpcFail> {
  const res = await rbxRequest(`${RBX_USERS}/users/authenticated`, {}, fetchImpl);
  const ch = challengeOf(res); if (ch) return ch;
  if (!res.ok) return httpError(res);
  if (!isObj(res.data) || !posInt(res.data.id)) return { ok: false, code: "bad_response", error: "Roblox did not return an authenticated user." };
  return {
    ok: true,
    user: {
      id: posInt(res.data.id)!,
      name: typeof res.data.name === "string" ? res.data.name : "",
      displayName: typeof res.data.displayName === "string" ? res.data.displayName : "",
    },
  };
}

async function fetchScopesCatalog(groupId: number | null, fetchImpl: typeof fetch): Promise<{ ok: true; data: unknown } | RpcFail> {
  const url = groupId ? `${RBX_CLOUD_AUTH}/scopes?group_id=${groupId}` : `${RBX_CLOUD_AUTH}/scopes`;
  const res = await rbxRequest(url, {}, fetchImpl);
  const ch = challengeOf(res); if (ch) return ch;
  if (!res.ok) return httpError(res);
  return { ok: true, data: res.data };
}

async function listAllApiKeys(
  opts: { groupId?: number | null; limit?: number; cursor?: string; reverse?: boolean; allPages?: boolean; maxPages?: number },
  fetchImpl: typeof fetch,
): Promise<{ ok: true; items: Obj[]; nextCursor: string | null; truncated: boolean } | RpcFail> {
  const limit = clampLimit(opts.limit, 100);
  const maxPages = clampLimit(opts.maxPages, 20);
  const followAll = opts.allPages !== false && !(typeof opts.cursor === "string" && opts.cursor.length > 0);
  let cursor = typeof opts.cursor === "string" ? opts.cursor : "";
  const seenCursors = new Set<string>();
  const seenIds = new Set<string>();
  const items: Obj[] = [];
  let nextCursor: string | null = null;
  let truncated = false;

  for (let page = 0; page < (followAll ? maxPages : 1); page++) {
    const body: Obj = { cursor, limit, reverse: opts.reverse === true };
    if (opts.groupId) body.groupId = opts.groupId;
    const res = await rbxRequest(`${RBX_CLOUD_AUTH}/apiKeys`, { method: "POST", body }, fetchImpl);
    const ch = challengeOf(res); if (ch) return ch;
    if (!res.ok) return httpError(res);

    const d = isObj(res.data) ? res.data : {};
    if (!Array.isArray(d.cloudAuthInfo)) return badPage;
    const batch = d.cloudAuthInfo.filter(isObj);
    for (const item of batch) {
      const id = typeof item.id === "string" ? item.id : "";
      if (id && seenIds.has(id)) continue;
      if (id) seenIds.add(id);
      items.push(item);
    }

    const next = (typeof d.nextCursor === "string" && d.nextCursor) || (typeof d.nextPageCursor === "string" && d.nextPageCursor) || "";
    nextCursor = next || null;
    if (!followAll || !next) break;
    if (seenCursors.has(next) || !batch.length) { truncated = true; break; }
    if (page + 1 >= maxPages) { truncated = true; break; }
    seenCursors.add(next);
    cursor = next;
  }

  return { ok: true, items, nextCursor, truncated };
}

function normalizeUniverse(raw: Obj, includeRaw: boolean): UniverseItem | null {
  const id = posInt(raw.id);
  if (!id) return null;
  const item: UniverseItem = {
    id,
    name: typeof raw.name === "string" ? raw.name : "",
    rootPlaceId: posInt(raw.rootPlaceId),
    privacyType: typeof raw.privacyType === "string" ? raw.privacyType : null,
    isArchived: raw.isArchived === true,
    ...(typeof raw.creatorType === "string" ? { creatorType: raw.creatorType } : {}),
    ...(posInt(raw.creatorTargetId) ? { creatorTargetId: posInt(raw.creatorTargetId)! } : {}),
    ...(typeof raw.creatorName === "string" ? { creatorName: raw.creatorName } : {}),
  };
  if (includeRaw) item.raw = raw;
  return item;
}

async function fetchUniversesSearchPass(
  creatorType: "Group" | "User",
  creatorTargetId: number,
  opts: { isArchived: boolean; privacy: "all" | "public" | "private"; search?: string; maxPages: number; full: boolean },
  fetchImpl: typeof fetch,
): Promise<{ ok: true; items: UniverseItem[]; truncated: boolean } | { ok: false; res?: RbxResponse; rpc: RpcFail }> {
  let pageSize = 50;
  let pageIndex = 0;
  const items: UniverseItem[] = [];
  const seen = new Set<number>();
  let truncated = false;

  for (let page = 0; page < opts.maxPages; page++) {
    const buildUrl = (ps: number) => {
      const q = new URLSearchParams({
        CreatorType: creatorType,
        CreatorTargetId: String(creatorTargetId),
        IsArchived: String(opts.isArchived),
        SortParam: "GameCreated",
        SortOrder: "Desc",
        Surface: "CreatorHubOpenCloud",
        PageSize: String(ps),
        PageIndex: String(pageIndex),
      });
      if (opts.privacy === "public") q.set("IsPublic", "true");
      else if (opts.privacy === "private") q.set("IsPublic", "false");
      if (opts.search) q.set("Search", opts.search);
      return `${RBX_UNIVERSES}/search?${q.toString()}`;
    };

    let res = await rbxRequest(buildUrl(pageSize), {}, fetchImpl);
    // Creator Hub's credentials UI uses PageSize=25; retry with 25 if Roblox rejects 50.
    if (page === 0 && res.status === 400 && pageSize > 25) {
      pageSize = 25;
      res = await rbxRequest(buildUrl(pageSize), {}, fetchImpl);
    }
    const ch = challengeOf(res); if (ch) return { ok: false, res, rpc: ch };
    if (!res.ok) return { ok: false, res, rpc: httpError(res) };

    const d = isObj(res.data) ? res.data : {};
    if (!Array.isArray(d.data)) return { ok: false, rpc: badPage };
    const batch = d.data.filter(isObj);
    for (const raw of batch) {
      const u = normalizeUniverse(raw, opts.full);
      if (u && !seen.has(u.id)) { seen.add(u.id); items.push(u); }
    }

    const nextIdx = typeof d.nextResultIndex === "number" && Number.isFinite(d.nextResultIndex) ? d.nextResultIndex : 0;
    const rawPage = nextIdx > 0 ? nextIdx / pageSize : 0;
    const nextPage = Number.isInteger(rawPage) ? rawPage : 0;
    if (!nextIdx) break;
    if (nextPage <= pageIndex || !batch.length) { truncated = true; break; }
    if (page + 1 >= opts.maxPages) { truncated = true; break; }
    pageIndex = nextPage;
  }

  return { ok: true, items, truncated };
}

async function fetchUniversesDevelopPass(
  groupId: number | null,
  opts: { isArchived: boolean; privacy: "all" | "public" | "private"; maxPages: number; full: boolean },
  fetchImpl: typeof fetch,
): Promise<{ ok: true; items: UniverseItem[]; truncated: boolean } | { ok: false; res?: RbxResponse; rpc: RpcFail }> {
  const base = groupId ? `${RBX_DEVELOP}/groups/${groupId}/universes` : `${RBX_DEVELOP}/user/universes`;
  let cursor = "";
  const seenCursors = new Set<string>();
  const seen = new Set<number>();
  const items: UniverseItem[] = [];
  let truncated = false;

  for (let page = 0; page < opts.maxPages; page++) {
    const q = new URLSearchParams({ isArchived: String(opts.isArchived), limit: "100", sortOrder: "Asc" });
    if (cursor) q.set("cursor", cursor);
    const res = await rbxRequest(`${base}?${q.toString()}`, {}, fetchImpl);
    const ch = challengeOf(res); if (ch) return { ok: false, res, rpc: ch };
    if (!res.ok) return { ok: false, res, rpc: httpError(res) };

    const d = isObj(res.data) ? res.data : {};
    if (!Array.isArray(d.data)) return { ok: false, rpc: badPage };
    const batch = d.data.filter(isObj);
    for (const raw of batch) {
      const u = normalizeUniverse(raw, opts.full);
      if (!u || seen.has(u.id)) continue;
      if (opts.privacy === "public" && u.privacyType !== "Public") continue;
      if (opts.privacy === "private" && u.privacyType === "Public") continue;
      seen.add(u.id);
      items.push(u);
    }

    const next = typeof d.nextPageCursor === "string" && d.nextPageCursor ? d.nextPageCursor : "";
    if (!next) break;
    if (seenCursors.has(next) || !batch.length) { truncated = true; break; }
    if (page + 1 >= opts.maxPages) { truncated = true; break; }
    seenCursors.add(next);
    cursor = next;
  }

  return { ok: true, items, truncated };
}

async function listUniversesInternal(
  opts: { groupId?: number | null; userId?: number | null; includeArchived?: boolean; privacy?: "all" | "public" | "private"; search?: string; maxPages?: number; full?: boolean },
  fetchImpl: typeof fetch,
): Promise<{ ok: true; creatorType: "Group" | "User"; creatorId: number | null; source: string; universes: UniverseItem[]; truncated: boolean } | RpcFail> {
  const groupId = opts.groupId ?? null;
  let userId = opts.userId ?? null;
  const creatorType: "Group" | "User" = groupId ? "Group" : "User";
  const privacy = opts.privacy ?? "all";
  const maxPages = clampLimit(opts.maxPages, 20, 50);
  const full = opts.full === true;
  const search = typeof opts.search === "string" && opts.search.trim() ? opts.search.trim() : undefined;
  const archivedFlags = opts.includeArchived === true ? [false, true] : [false];

  const mergePasses = (passes: Array<{ items: UniverseItem[]; truncated: boolean }>) => {
    const seen = new Set<number>();
    const universes: UniverseItem[] = [];
    let truncated = false;
    for (const pass of passes) {
      if (pass.truncated) truncated = true;
      for (const u of pass.items) if (!seen.has(u.id)) { seen.add(u.id); universes.push(u); }
    }
    return { universes, truncated };
  };

  // Current user without search/explicit userId: develop/v1/user/universes avoids an extra authenticated lookup.
  if (!groupId && !userId && !search) {
    const passes: Array<{ items: UniverseItem[]; truncated: boolean }> = [];
    let fallbackNeeded = false;
    for (const isArchived of archivedFlags) {
      const r = await fetchUniversesDevelopPass(null, { isArchived, privacy, maxPages, full }, fetchImpl);
      if (!r.ok) {
        if (r.res && (r.res.status === 404 || r.res.status === 405)) { fallbackNeeded = true; break; }
        return r.rpc;
      }
      passes.push(r);
    }
    if (!fallbackNeeded) {
      const { universes, truncated } = mergePasses(passes);
      return { ok: true, creatorType: "User", creatorId: null, source: "develop", universes, truncated };
    }
  }

  if (!groupId && !userId) {
    const me = await fetchAuthenticatedUser(fetchImpl);
    if (!me.ok) return me;
    userId = me.user.id;
  }

  const targetId = groupId ?? userId!;
  const passes: Array<{ items: UniverseItem[]; truncated: boolean }> = [];
  let fallbackDevelop = false;
  for (const isArchived of archivedFlags) {
    const r = await fetchUniversesSearchPass(creatorType, targetId, { isArchived, privacy, search, maxPages, full }, fetchImpl);
    if (!r.ok) {
      if (!opts.userId && !search && r.res && (r.res.status === 404 || r.res.status === 405)) { fallbackDevelop = true; break; }
      return r.rpc;
    }
    passes.push(r);
  }
  if (!fallbackDevelop) {
    const { universes, truncated } = mergePasses(passes);
    return { ok: true, creatorType, creatorId: targetId, source: "universes.search", universes, truncated };
  }

  const devPasses: Array<{ items: UniverseItem[]; truncated: boolean }> = [];
  for (const isArchived of archivedFlags) {
    const r = await fetchUniversesDevelopPass(groupId, { isArchived, privacy, maxPages, full }, fetchImpl);
    if (!r.ok) return r.rpc;
    devPasses.push(r);
  }
  const { universes, truncated } = mergePasses(devPasses);
  return { ok: true, creatorType, creatorId: targetId, source: "develop", universes, truncated };
}

function parseIntList(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  const out: number[] = [];
  for (const x of v) { const n = posInt(x); if (n) out.push(n); }
  return [...new Set(out)];
}

function snapGroupSearchLimit(v: unknown): number {
  const n = clampLimit(v, 25);
  if (n <= 10) return 10;
  if (n <= 25) return 25;
  if (n <= 50) return 50;
  return 100;
}

// ── Main dispatcher ──────────────────────────────────────────────────────────

export async function handleCloudRpc(op: string, params: Record<string, unknown>, fetchImpl: typeof fetch = fetch): Promise<RpcResult> {
  const p: Obj = isObj(params) ? params : {};
  if (p.creatorType === "Group" && !resolveGroupId(p)) return bad("A group requires groupId or creatorId.");
  if (op !== "users.groups" && p.groupId && (p.creatorType === "User" || p.userId || (p.creatorId && p.groupId !== p.creatorId))) return bad("Conflicting owners.");
  try {
    switch (op) {
      case "apikeys.scopes": {
        const groupId = resolveGroupId(p);
        const cat = await fetchScopesCatalog(groupId, fetchImpl);
        if (!cat.ok) return cat;
        if (p.full === true) return { ok: true, data: cat.data };
        const entries = parseCatalog(cat.data);
        const grouped = new Map<string, { scopeType: string; targetType: string; groupAllowed: boolean; operations: string[] }>();
        for (const e of entries) {
          if (groupId && !e.groupAllowed) continue;
          let g = grouped.get(e.scopeType);
          if (!g) { g = { scopeType: e.scopeType, targetType: e.targetType, groupAllowed: e.groupAllowed, operations: [] }; grouped.set(e.scopeType, g); }
          if (!g.operations.includes(e.operation)) g.operations.push(e.operation);
        }
        const scopes = [...grouped.values()];
        return {
          ok: true,
          data: {
            ...(groupId ? { groupId } : {}),
            scopeTypeCount: scopes.length,
            operationCount: scopes.reduce((s, x) => s + x.operations.length, 0),
            scopes,
          },
        };
      }

      case "apikeys.list": {
        const groupId = resolveGroupId(p);
        const listed = await listAllApiKeys({
          groupId,
          limit: typeof p.limit === "number" ? p.limit : undefined,
          cursor: typeof p.cursor === "string" ? p.cursor : undefined,
          reverse: p.reverse === true,
          allPages: p.allPages !== false,
          maxPages: typeof p.maxPages === "number" ? p.maxPages : undefined,
        }, fetchImpl);
        if (!listed.ok) return listed;

        let items = listed.items;
        if (typeof p.name === "string" && p.name.trim()) {
          const needle = p.name.trim().toLowerCase();
          items = items.filter((it) => {
            const props = isObj(it.cloudAuthUserConfiguredProperties) ? it.cloudAuthUserConfiguredProperties : {};
            return typeof props.name === "string" && props.name.toLowerCase().includes(needle);
          });
        }
        if (typeof p.enabled === "boolean") {
          items = items.filter((it) => {
            const props = isObj(it.cloudAuthUserConfiguredProperties) ? it.cloudAuthUserConfiguredProperties : {};
            return (props.isEnabled !== false) === p.enabled;
          });
        }

        const keys = p.full === true ? items : items.map((it) => compactKey(it));
        return {
          ok: true,
          data: {
            ...(groupId ? { groupId } : {}),
            count: keys.length,
            keys,
            ...(listed.nextCursor ? { nextCursor: listed.nextCursor } : {}),
            ...(listed.truncated ? { truncated: true } : {}),
          },
        };
      }

      case "apikeys.get": {
        const apiKeyId = typeof p.apiKeyId === "string" ? p.apiKeyId.trim() : "";
        if (!apiKeyId) return bad("apiKeyId is required.");
        const res = await rbxRequest(`${RBX_CLOUD_AUTH}/apiKey/${encodeURIComponent(apiKeyId)}`, {}, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        const info = unwrapCloudAuthInfo(res.data);
        if (!info) return { ok: true, data: res.data };
        const summary = compactKey(info);
        if (p.full === false) return { ok: true, data: { key: summary } };
        return { ok: true, data: { key: info, summary } };
      }

      case "apikeys.create": {
        const groupId = resolveGroupId(p);
        let body: Obj;

        if ("rawBody" in p && p.rawBody !== undefined) {
          // rawBody is sent as written, so nothing else may sit beside it: a harmless top-level name/scopes/groupId would
          // otherwise be what a reviewer sees while rawBody decides the owner and scopes (security report H2).
          if (!isObj(p.rawBody)) return bad("rawBody must be an object.");
          const extra = Object.keys(p).filter((k) => k !== "rawBody" && k !== "dryRun" && p[k] !== undefined);
          if (extra.length) return bad(`rawBody cannot be combined with other fields (${extra.slice(0, 5).join(", ")}). Put everything in rawBody or use the fields.`);
          body = p.rawBody;
        } else {
          const name = typeof p.name === "string" ? p.name.trim() : "";
          if (!name) return bad("name is required.");
          const description = typeof p.description === "string" ? p.description : "";
          const allowedCidrs = Array.isArray(p.allowedCidrs) ? p.allowedCidrs : Array.isArray(p.allowedIps) ? p.allowedIps : ["0.0.0.0/0"];
          const isEnabled = typeof p.isEnabled === "boolean" ? p.isEnabled : typeof p.enabled === "boolean" ? p.enabled : true;

          const scopes = p.scopes ?? [];
          if (!validScopes(scopes)) return bad("Each scope needs a type, explicit targets and operations.");

          const props: Obj = { name, description, isEnabled, allowedCidrs, scopes };
          if (typeof p.expirationTime === "string" && p.expirationTime) props.expirationTime = p.expirationTime;
          body = { cloudAuthUserConfiguredProperties: props, ...(groupId ? { groupId } : {}) };
        }

        if (p.dryRun === true) return { ok: true, data: { dryRun: true, method: "POST", body } };
        const res = await rbxRequest(RBX_CLOUD_AUTH + "/apiKey", { method: "POST", body }, fetchImpl);
        if (!res.ok) return challengeOf(res) ?? httpError(res);
        return { ok: true, data: res.data };
      }

      case "apikeys.update": {
        const apiKeyId = typeof p.apiKeyId === "string" ? p.apiKeyId.trim() : "";
        if (!apiKeyId) return bad("apiKeyId is required.");

        const curRes = await rbxRequest(`${RBX_CLOUD_AUTH}/apiKey/${encodeURIComponent(apiKeyId)}`, {}, fetchImpl);
        const ch0 = challengeOf(curRes); if (ch0) return ch0;
        if (!curRes.ok) return httpError(curRes);
        const existingInfo = unwrapCloudAuthInfo(curRes.data);
        const existing = existingInfo?.cloudAuthUserConfiguredProperties;
        if (!existingInfo || existingInfo.id !== apiKeyId || !isObj(existing) ||
            typeof existing.isEnabled !== "boolean" || !Array.isArray(existing.allowedCidrs) || !validScopes(existing.scopes)) {
          return { ok: false, code: "bad_response", error: "Roblox did not confirm this key's settings. No changes made." };
        }
        const nextProps: Obj = { ...existing };
        if (typeof p.name === "string" && p.name.trim()) nextProps.name = p.name.trim();
        if (typeof p.description === "string") nextProps.description = p.description;
        if (typeof p.isEnabled === "boolean") nextProps.isEnabled = p.isEnabled;
        else if (typeof p.enabled === "boolean") nextProps.isEnabled = p.enabled;
        if (Array.isArray(p.allowedCidrs)) nextProps.allowedCidrs = p.allowedCidrs;
        else if (Array.isArray(p.allowedIps)) nextProps.allowedCidrs = p.allowedIps;
        if (p.expirationTime === null || p.expirationTime === "") delete nextProps.expirationTime;
        else if (typeof p.expirationTime === "string") nextProps.expirationTime = p.expirationTime;

        if (p.scopes !== undefined) {
          if (!validScopes(p.scopes)) return bad("Each scope needs a type, explicit targets and operations.");
          nextProps.scopes = p.scopeMode === "replace" ? p.scopes : mergeScopes(existing.scopes, p.scopes);
        }

        const body: Obj = { cloudAuthId: apiKeyId, cloudAuthUserConfiguredProperties: nextProps };
        if (p.dryRun === true) {
          return {
            ok: true,
            data: {
              dryRun: true,
              method: "PATCH",
              url: `${RBX_CLOUD_AUTH}/apiKey`,
              body,
            },
          };
        }

        const res = await rbxRequest(RBX_CLOUD_AUTH + "/apiKey", { method: "PATCH", body }, fetchImpl);
        if (!res.ok) return challengeOf(res) ?? httpError(res);
        const info = unwrapCloudAuthInfo(res.data);
        return { ok: true, data: {
          key: info ? compactKey(info) : { id: apiKeyId },
          ...(info && p.full === true ? { cloudAuthInfo: info } : {}),
        } };
      }

      case "apikeys.revoke": {
        const apiKeyId = typeof p.apiKeyId === "string" ? p.apiKeyId.trim() : "";
        if (!apiKeyId) return bad("apiKeyId is required.");
        const res = await rbxRequest(`${RBX_CLOUD_AUTH}/apiKey/${encodeURIComponent(apiKeyId)}`, { method: "DELETE" }, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        const info = unwrapCloudAuthInfo(res.data);
        return { ok: true, data: { revoked: true, apiKeyId, ...(info ? { key: compactKey(info) } : {}) } };
      }

      case "universes.list": {
        const groupId = resolveGroupId(p);
        const userId = groupId ? null : posInt(p.userId ?? (p.creatorType === "User" ? p.creatorId : undefined));
        const privacy = p.privacy === "public" || p.privacy === "private" ? p.privacy : "all";
        const r = await listUniversesInternal({
          groupId,
          userId,
          includeArchived: p.includeArchived === true,
          privacy,
          search: typeof p.search === "string" ? p.search : undefined,
          maxPages: typeof p.maxPages === "number" ? p.maxPages : undefined,
          full: p.full === true,
        }, fetchImpl);
        if (!r.ok) return r;
        const universes = p.full === true
          ? r.universes.map((u) => u.raw ?? u)
          : r.universes.map((u) => ({
            id: u.id,
            name: u.name,
            rootPlaceId: u.rootPlaceId,
            privacyType: u.privacyType,
            isArchived: u.isArchived,
          }));
        return {
          ok: true,
          data: {
            creatorType: r.creatorType,
            creatorId: r.creatorId,
            source: r.source,
            count: universes.length,
            universes,
            ...(r.truncated ? { truncated: true } : {}),
          },
        };
      }

      case "universes.fromPlace": {
        const single = posInt(p.placeId);
        const many = parseIntList(p.placeIds);
        if (!single && !many.length) return bad("placeId or placeIds is required.");
        if (single && !many.length) {
          const res = await rbxRequest(`${RBX_UNIVERSES}/places/${single}/universe`, {}, fetchImpl);
          const ch = challengeOf(res); if (ch) return ch;
          if (!res.ok) return httpError(res);
          const universeId = isObj(res.data) ? posInt(res.data.universeId) : null;
          return { ok: true, data: { placeId: single, universeId } };
        }
        const ids = single ? [...new Set([single, ...many])] : many;
        const results = await mapPool(ids, READ_CONCURRENCY, async (placeId) => {
          try {
            const res = await rbxRequest(`${RBX_UNIVERSES}/places/${placeId}/universe`, {}, fetchImpl);
            if (!res.ok) return { placeId, ok: false, status: res.status, universeId: null };
            const universeId = isObj(res.data) ? posInt(res.data.universeId) : null;
            return { placeId, ok: true, universeId };
          } catch (e) {
            return { placeId, ...requestError(e), universeId: null };
          }
        });
        return { ok: true, data: { count: results.length, results } };
      }

      case "users.byNames": {
        const rawNames = Array.isArray(p.usernames) ? p.usernames.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((s) => s.trim()) : [];
        if (!rawNames.length) return bad("usernames must be a non-empty array of strings.");
        const excludeBannedUsers = p.excludeBannedUsers === true;
        const users: Obj[] = [];
        for (let i = 0; i < rawNames.length; i += 100) {
          const chunk = rawNames.slice(i, i + 100);
          const res = await rbxRequest(`${RBX_USERS}/usernames/users`, {
            method: "POST",
            body: { usernames: chunk, excludeBannedUsers },
          }, fetchImpl);
          const ch = challengeOf(res); if (ch) return ch;
          if (!res.ok) return httpError(res);
          if (!isObj(res.data) || !Array.isArray(res.data.data)) return badPage;
          const list = res.data.data.filter(isObj);
          for (const u of list) {
            users.push({
              id: u.id,
              name: u.name,
              displayName: u.displayName,
              requestedUsername: u.requestedUsername,
              hasVerifiedBadge: u.hasVerifiedBadge === true,
            });
          }
        }
        const found = new Set(users.flatMap((u) => [
          typeof u.requestedUsername === "string" ? u.requestedUsername.toLowerCase() : "",
          typeof u.name === "string" ? u.name.toLowerCase() : "",
        ]));
        const notFound = rawNames.filter((n) => !found.has(n.toLowerCase()));
        return { ok: true, data: { count: users.length, users, ...(notFound.length ? { notFound } : {}) } };
      }

      case "users.get": {
        const userId = posInt(p.userId);
        let profile: Obj;
        if (!userId) {
          const me = await fetchAuthenticatedUser(fetchImpl);
          if (!me.ok) return me;
          profile = { ...me.user, authenticated: true };
        } else {
          const res = await rbxRequest(`${RBX_USERS}/users/${userId}`, {}, fetchImpl);
          const ch = challengeOf(res); if (ch) return ch;
          if (!res.ok) return httpError(res);
          const d = isObj(res.data) ? res.data : {};
          profile = p.full === true ? d : {
            id: d.id,
            name: d.name,
            displayName: d.displayName,
            isBanned: d.isBanned === true,
            hasVerifiedBadge: d.hasVerifiedBadge === true,
            created: d.created ?? null,
          };
        }
        if (p.includeGroups === true && posInt(profile.id)) {
          const gr = await handleCloudRpc("users.groups", { userId: profile.id }, fetchImpl);
          if (!gr.ok) return gr;
          if (!isObj(gr.data)) return badPage;
          profile.groups = gr.data.groups;
        }
        return { ok: true, data: profile };
      }

      case "users.groups": {
        if (Array.isArray(p.userIds)) {
          const ids = parseIntList(p.userIds);
          if (p.userId || ids.length > 100) return bad("Give one userId or up to 100 userIds.");
          const results = await mapPool(ids, 4, async userId => {
            const r = await handleCloudRpc(op, { ...p, userIds: undefined, userId }, fetchImpl);
            return r.ok ? r.data : { userId, ...r };
          });
          return { ok: true, data: { count: results.length, results } };
        }
        let userId = posInt(p.userId);
        if (!userId) {
          const me = await fetchAuthenticatedUser(fetchImpl);
          if (!me.ok) return me;
          userId = me.user.id;
        }
        const res = await rbxRequest(`${RBX_GROUPS}/users/${userId}/groups/roles`, {}, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        if (!isObj(res.data) || !Array.isArray(res.data.data)) return badPage;
        let raw = res.data.data.filter(isObj);
        if (p.groupId) raw = raw.filter(row => isObj(row.group) && row.group.id === p.groupId);
        const minRank = typeof p.minRank === "number" && Number.isFinite(p.minRank) ? p.minRank : null;
        let groups = raw.map((entry) => {
          const g = isObj(entry.group) ? entry.group : {};
          const owner = isObj(g.owner) ? g.owner : null;
          const role = isObj(entry.role) ? entry.role : {};
          return p.full === true ? entry : {
            groupId: g.id,
            name: g.name,
            memberCount: g.memberCount ?? null,
            ownerId: owner ? (owner.userId ?? owner.id ?? null) : null,
            ownerName: owner ? (owner.username ?? owner.name ?? null) : null,
            roleId: role.id,
            roleName: role.name,
            rank: role.rank,
          };
        });
        if (minRank !== null) {
          groups = groups.filter((g) => {
            const rank = p.full === true && isObj(g.role) ? Number(g.role.rank) : Number(g.rank);
            return Number.isFinite(rank) && rank >= minRank;
          });
        }
        return { ok: true, data: { userId, count: groups.length, groups } };
      }

      case "users.groupSearch": {
        const keyword = typeof p.keyword === "string" ? p.keyword.trim() : "";
        if (!keyword) return bad("keyword is required.");
        const limit = snapGroupSearchLimit(p.limit);
        const q = new URLSearchParams({ keyword, limit: String(limit) });
        if (typeof p.cursor === "string" && p.cursor) q.set("cursor", p.cursor);
        const res = await rbxRequest(`${RBX_GROUPS}/groups/search?${q.toString()}`, {}, fetchImpl);
        const ch = challengeOf(res); if (ch) return ch;
        if (!res.ok) return httpError(res);
        const d = isObj(res.data) ? res.data : {};
        if (!Array.isArray(d.data)) return badPage;
        const raw = d.data.filter(isObj);
        const groups = p.full === true ? raw : raw.map((g) => ({
          id: g.id,
          name: g.name,
          memberCount: g.memberCount ?? null,
          publicEntryAllowed: g.publicEntryAllowed === true,
        }));
        const nextCursor = typeof d.nextPageCursor === "string" && d.nextPageCursor ? d.nextPageCursor : null;
        return {
          ok: true,
          data: {
            keyword,
            count: groups.length,
            ...(typeof d.totalResults === "number" ? { totalResults: d.totalResults } : {}),
            groups,
            ...(nextCursor ? { nextCursor } : {}),
          },
        };
      }

      default:
        return { ok: false, code: "unknown_op", error: "Unknown MCP cloud operation." };
    }
  } catch (e) {
    return requestError(e);
  }
}
