// Developer read tools for ROXTRA's live MCP bridge (all GET, paginated, capped) and the dry-run / approval previews
// for state-changing tools. Previews only read: they never write.
import { bad, challengeOf, clampLimit, httpError, isObj, posInt, rbxRequest, requestError, type RbxResponse, type RpcResult } from "./mcpRoblox";
import { handleCloudRpc } from "./mcpCloud";
import { normaliseAll, type RawTx } from "../shared/transactions";
import { parseRevenue } from "../shared/creator";

type Obj = Record<string, unknown>;
type Fail = Extract<RpcResult, { ok: false }>;

const GAMES = "https://games.roblox.com/v1", GROUPS = "https://groups.roblox.com/v1", USERS = "https://users.roblox.com/v1";
const DEVELOP = "https://develop.roblox.com/v1", ECONOMY = "https://economy.roblox.com", BADGES = "https://badges.roblox.com/v1";
const APIS = "https://apis.roblox.com";
const POOL = 4; // same 4-at-a-time cap as the shared request layer
const MAX_ROWS = 200;
const str = (v: unknown) => typeof v === "string" ? v : "";
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : null;
const ids = (v: unknown, max: number) => Array.isArray(v) ? [...new Set(v.map(posInt).filter((x): x is number => x !== null))].slice(0, max) : [];
const chunk = <T>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function pool<T, R>(items: readonly T[], fn: (item: T) => Promise<R>, n = POOL): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]); }
  }));
  return out;
}

const fail = (r: RbxResponse, extra?: Obj): Fail => {
  const ch = challengeOf(r); if (ch) return ch;
  if (r.status === 401 || r.status === 403) return { ok: false, code: "forbidden", error: `Roblox answered ${r.status}: the active account cannot read this (owner or a role permission is needed).`, details: { status: r.status, ...extra } };
  if (r.status === 429) return { ok: false, code: "rate_limited", error: "Roblox is rate limiting this endpoint. Wait a minute, then retry with the returned cursor.", details: { status: 429, ...(r.retryAfter ? { retryAfter: r.retryAfter } : {}), ...extra } };
  return httpError(r, extra);
};

/** GET with extra 429 backoff on top of rbxRequest's own two short retries, for endpoints that throttle hard
 *  (transaction-records, audit log, revenue). Gives up after budgetMs and returns the 429. */
async function getPatient(url: string, f: typeof fetch, budgetMs = 20_000): Promise<RbxResponse> {
  const end = Date.now() + budgetMs;
  for (let attempt = 0; ; attempt++) {
    const r = await rbxRequest(url, {}, f);
    if (r.status !== 429) return r;
    const hinted = r.retryAfter && Number.isFinite(Number(r.retryAfter)) ? Number(r.retryAfter) * 1000 : 0;
    // Never wait less than Roblox asked; give up (and let the caller return partial rows) when that is too long.
    const wait = Math.max(hinted, 1000 * 2 ** attempt);
    if (wait > 8000 || attempt >= 3 || Date.now() + wait > end) return r;
    await sleep(wait);
  }
}

async function getJson(url: string, f: typeof fetch): Promise<{ ok: true; data: Obj } | Fail> {
  const r = await rbxRequest(url, {}, f);
  if (!r.ok) return fail(r);
  return isObj(r.data) ? { ok: true, data: r.data } : { ok: false, code: "bad_response", error: "Roblox did not return the expected object." };
}

/** Follows data/nextPageCursor up to `pages` pages; returns rows and the cursor to continue from. */
async function cursorPages(base: string, f: typeof fetch, pages: number, cursor = "", patient = false): Promise<{ ok: true; rows: Obj[]; nextCursor: string | null; rateLimited?: boolean } | Fail> {
  const rows: Obj[] = [], seen = new Set<string>();
  let next: string | null = cursor || null;
  for (let i = 0; i < pages; i++) {
    const url = next ? `${base}${base.includes("?") ? "&" : "?"}cursor=${encodeURIComponent(next)}` : base;
    const r = patient ? await getPatient(url, f) : await rbxRequest(url, {}, f);
    if (!r.ok) {
      if (r.status === 429 && rows.length) return { ok: true, rows, nextCursor: next, rateLimited: true }; // keep what we have
      return fail(r);
    }
    if (!isObj(r.data) || !Array.isArray(r.data.data)) return { ok: false, code: "bad_response", error: "Roblox did not return the expected list." };
    rows.push(...r.data.data.filter(isObj));
    const c = typeof r.data.nextPageCursor === "string" && r.data.nextPageCursor ? r.data.nextPageCursor : null;
    if (!c || seen.has(c)) { next = null; break; }
    seen.add(c); next = c;
    if (rows.length >= MAX_ROWS) break;
  }
  return { ok: true, rows, nextCursor: next };
}

// ── Experiences with live stats ─────────────────────────────────────────────
const SORTS: Record<string, (r: Obj) => number> = {
  playing: (r) => num(r.playing) ?? -1, visits: (r) => num(r.visits) ?? -1, favorites: (r) => num(r.favorites) ?? -1,
  updated: (r) => Date.parse(str(r.updated)) || 0, likes: (r) => num(r.upVotes) ?? -1,
};

async function gameStats(universeIds: number[], f: typeof fetch) {
  const stats = new Map<number, Obj>(), votes = new Map<number, Obj>();
  const jobs = chunk(universeIds, 50).flatMap((c) => [
    { url: `${GAMES}/games?universeIds=${c.join(",")}`, into: stats },
    { url: `${GAMES}/games/votes?universeIds=${c.join(",")}`, into: votes },
  ]);
  const errors: string[] = [];
  await pool(jobs, async ({ url, into }) => {
    try {
      const r = await rbxRequest(url, {}, f);
      if (r.ok && isObj(r.data) && Array.isArray(r.data.data)) for (const g of r.data.data) if (isObj(g) && posInt(g.id)) into.set(posInt(g.id)!, g);
      else errors.push(`Roblox answered ${r.status} for ${into === stats ? "stats" : "votes"}.`);
    } catch (e) { errors.push(requestError(e).error); }
  });
  return { stats, votes, errors: [...new Set(errors)] };
}

function statRow(id: number, u: Obj | null, g: Obj | undefined, v: Obj | undefined): Obj {
  const up = num(v?.upVotes), down = num(v?.downVotes);
  return {
    universeId: id, rootPlaceId: posInt(g?.rootPlaceId ?? u?.rootPlaceId), name: str(g?.name) || str(u?.name),
    ...(u ? { privacyType: u.privacyType ?? null, isArchived: u.isArchived === true } : {}),
    playing: num(g?.playing), visits: num(g?.visits), favorites: num(g?.favoritedCount),
    upVotes: up, downVotes: down, likeRatio: up !== null && down !== null && up + down > 0 ? Math.round((up / (up + down)) * 1000) / 10 : null,
    maxPlayers: num(g?.maxPlayers), genre: str(g?.genre) || null, price: num(g?.price), created: g?.created ?? null, updated: g?.updated ?? null,
  };
}

// ── Previews (dry-run and approval) ─────────────────────────────────────────
export type Change = { field: string; from: unknown; to: unknown };
export type Preview = { title: string; target: string; changes: Change[]; request?: string; notes: string[]; undo: string };

async function roleName(groupId: number, roleId: number, f: typeof fetch): Promise<{ name: string; rank: number } | null> {
  const r = await rbxRequest(`${GROUPS}/groups/${groupId}/roles`, {}, f).catch(() => null);
  const role = r?.ok && isObj(r.data) && Array.isArray(r.data.roles) ? r.data.roles.find((x: unknown) => isObj(x) && x.id === roleId) : null;
  return isObj(role) ? { name: str(role.name), rank: Number(role.rank) } : null;
}
async function memberRole(groupId: number, userId: number, f: typeof fetch): Promise<string> {
  const r = await rbxRequest(`${GROUPS}/users/${userId}/groups/roles`, {}, f).catch(() => null);
  if (!r?.ok || !isObj(r.data) || !Array.isArray(r.data.data)) return "unknown";
  const row = r.data.data.find((x: unknown) => isObj(x) && isObj(x.group) && x.group.id === groupId);
  return isObj(row) && isObj(row.role) ? `${str(row.role.name)} (rank ${row.role.rank})` : "not a member";
}
const fmtRole = (r: { name: string; rank: number } | null, id: number) => r ? `${r.name} (rank ${r.rank}, id ${id})` : `role ${id}`;
const short = (v: unknown, n = 160) => { const s = typeof v === "string" ? v : JSON.stringify(v); return s && s.length > n ? s.slice(0, n) + "…" : s; };

const UNDO: Record<string, string> = {
  "group.join": "Leave the community on Roblox.",
  "group.acceptJoin": "Exile the accepted users (roxtra_group_exile) to undo.",
  "group.createRole": "Delete the role on the community's Configure page. Robux spent are not refunded.",
  "group.updateRole": "Run roxtra_group_update_role again with the 'from' values.",
  "group.setRolePermissions": "Run roxtra_group_set_role_permissions with the 'from' values.",
  "group.setMemberRole": "Set the members back to their 'from' role with roxtra_group_set_member_role.",
  "group.exile": "Cannot be undone here: the user has to join again.",
  "apikeys.create": "Revoke the new key with roxtra_apikey_revoke.",
  "apikeys.update": "Run roxtra_apikey_update with the 'from' values.",
  "apikeys.revoke": "Permanent: create a new key and update anything that used this one.",
  "roblox.fetch": "Depends on the endpoint. Check it on Roblox.",
  "accounts.switch": "Switch back with roxtra_account_switch.",
  "accounts.saveCurrent": "Remove the saved account in ROXTRA's account switcher.",
  "accounts.recovery": "None: recovery restores or discards the pending session.",
  "accounts.export": "None: exported login cookies cannot be recalled. Sign out of those sessions on Roblox to invalidate them.",
  batch: "See each step.",
};
export const undoHint = (op: string) => UNDO[op] ?? "Check the change on Roblox.";

/** Describes what a state-changing call would do, reading current values where cheap. Best effort: never throws. */
export async function previewAction(op: string, p: Obj, f: typeof fetch): Promise<Preview> {
  const g = posInt(p.groupId), notes: string[] = [];
  const base = (title: string, target: string, changes: Change[] = [], request?: string): Preview =>
    ({ title, target, changes, ...(request ? { request } : {}), notes, undo: undoHint(op) });
  try {
    switch (op) {
      case "group.join": return base("Join community", `community ${g}`, [], `POST groups/${g}/users`);
      case "group.acceptJoin":
        return base("Accept join requests", `community ${g}`, [{ field: "join requests", from: "pending", to: p.all === true ? "all accepted" : `user ${posInt(p.userId)} accepted` }]);
      case "group.createRole":
        if (p.usingGroupFunds === true) notes.push("Paid from community funds.");
        else notes.push("Creating a role may cost Robux.");
        return base("Create role", `community ${g}`, [
          { field: "name", from: null, to: p.name }, { field: "rank", from: null, to: p.rank },
          ...(p.hidden !== undefined ? [{ field: "hidden", from: null, to: p.hidden }] : []),
        ], `POST groups/${g}/rolesets/create`);
      case "group.updateRole": {
        const roleId = posInt(p.roleId)!;
        const r = await rbxRequest(`${GROUPS}/groups/${g}/roles`, {}, f).catch(() => null);
        const cur = r?.ok && isObj(r.data) && Array.isArray(r.data.roles) ? r.data.roles.find((x: unknown) => isObj(x) && x.id === roleId) as Obj | undefined : undefined;
        if (!cur) notes.push("Current values unavailable.");
        const changes: Change[] = [];
        for (const [k, rk] of [["name", "name"], ["description", "description"], ["rank", "rank"], ["hidden", "isPrivate"]] as const)
          if (p[k] !== undefined) changes.push({ field: k, from: cur ? cur[rk] ?? (k === "hidden" ? "unknown" : null) : "unknown", to: p[k] });
        return base("Update role", `community ${g}, ${cur ? fmtRole({ name: str(cur.name), rank: Number(cur.rank) }, roleId) : `role ${roleId}`}`, changes, `PATCH groups/${g}/rolesets/${roleId}`);
      }
      case "group.setRolePermissions": {
        const roleId = posInt(p.roleId)!;
        const [role, cur] = await Promise.all([roleName(g!, roleId, f), rbxRequest(`${GROUPS}/groups/${g}/roles/${roleId}/permissions`, {}, f).catch(() => null)]);
        const flat: Record<string, unknown> = {};
        const walk = (v: unknown) => { if (isObj(v)) for (const [k, x] of Object.entries(v)) typeof x === "boolean" ? flat[k.slice(k.lastIndexOf(".") + 1)] = x : walk(x); };
        if (cur?.ok && isObj(cur.data)) walk(cur.data.permissions ?? cur.data); else notes.push("Current permissions unavailable.");
        const want: Record<string, unknown> = {};
        const walkWant = (v: unknown) => { if (isObj(v)) for (const [k, x] of Object.entries(v)) typeof x === "boolean" ? want[k.slice(k.lastIndexOf(".") + 1)] = x : walkWant(x); };
        if (p.grantAll === true) for (const k of Object.keys(flat)) if (!["manageClan", "advertiseGroup", "addGroupPlaces"].includes(k)) want[k] = true;
        walkWant(p.permissions);
        const changes = Object.entries(want).map(([k, v]) => ({ field: k, from: k in flat ? flat[k] : "unknown", to: v })).filter((c) => c.from !== c.to);
        if (!changes.length) notes.push("No permission would change.");
        return base("Set role permissions", `community ${g}, ${fmtRole(role, roleId)}`, changes, `PATCH groups/${g}/roles/${roleId}/permissions`);
      }
      case "group.setMemberRole": {
        const roleId = posInt(p.roleId)!;
        const role = await roleName(g!, roleId, f);
        const users = Array.isArray(p.userIds) ? ids(p.userIds, 2000) : [posInt(p.userId)!];
        const shown = users.slice(0, 10);
        const from = await pool(shown, (u) => memberRole(g!, u, f));
        if (users.length > shown.length) notes.push(`${users.length - shown.length} more users not shown.`);
        return base("Change member role", `community ${g}, ${users.length} user${users.length === 1 ? "" : "s"}`,
          shown.map((u, i) => ({ field: `user ${u}`, from: from[i], to: fmtRole(role, roleId) })), `PATCH groups/${g}/users/{userId} x${users.length}`);
      }
      case "group.exile": {
        const u = posInt(p.userId)!;
        return base("Exile member", `community ${g}, user ${u}`, [{ field: `user ${u}`, from: await memberRole(g!, u, f), to: "removed" }], `DELETE groups/${g}/users/${u}`);
      }
      case "apikeys.create": {
        const scopes = Array.isArray(p.scopes) ? p.scopes : [];
        return base("Create Open Cloud API key", p.groupId ? `community ${posInt(p.groupId)}` : "your account", [
          { field: "name", from: null, to: p.name ?? "(rawBody)" },
          { field: "scopes", from: null, to: scopes.map((s) => isObj(s) ? `${s.scopeType}: ${(Array.isArray(s.operations) ? s.operations : []).join(",")}` : "?") },
          ...(p.allowedCidrs ?? p.allowedIps ? [{ field: "allowedCidrs", from: null, to: p.allowedCidrs ?? p.allowedIps }] : [{ field: "allowedCidrs", from: null, to: ["0.0.0.0/0"] }]),
        ], "POST cloud-authentication/v1/apiKey");
      }
      case "apikeys.update": {
        const id = str(p.apiKeyId);
        const cur = await rbxRequest(`${APIS}/cloud-authentication/v1/apiKey/${encodeURIComponent(id)}`, {}, f).catch(() => null);
        const info = cur?.ok && isObj(cur.data) ? (isObj(cur.data.cloudAuthInfo) ? cur.data.cloudAuthInfo : cur.data) : null;
        const before = isObj(info?.cloudAuthUserConfiguredProperties) ? info.cloudAuthUserConfiguredProperties : null;
        const dry = await handleCloudRpc("apikeys.update", { ...p, dryRun: true }, f);
        const after = dry.ok && isObj(dry.data) && isObj(dry.data.body) && isObj(dry.data.body.cloudAuthUserConfiguredProperties) ? dry.data.body.cloudAuthUserConfiguredProperties : null;
        if (!before || !after) notes.push("Current key settings unavailable.");
        const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])];
        const changes = keys.map((k) => ({ field: k, from: before?.[k] ?? null, to: after?.[k] ?? null })).filter((c) => JSON.stringify(c.from) !== JSON.stringify(c.to))
          .map((c) => c.field === "scopes" ? { ...c, from: short(c.from, 400), to: short(c.to, 400) } : c);
        return base("Update Open Cloud API key", `key ${id}${before ? ` "${str(before.name)}"` : ""}`, changes, "PATCH cloud-authentication/v1/apiKey");
      }
      case "apikeys.revoke": {
        const id = str(p.apiKeyId);
        const cur = await rbxRequest(`${APIS}/cloud-authentication/v1/apiKey/${encodeURIComponent(id)}`, {}, f).catch(() => null);
        const info = cur?.ok && isObj(cur.data) ? (isObj(cur.data.cloudAuthInfo) ? cur.data.cloudAuthInfo : cur.data) : null;
        const props = isObj(info?.cloudAuthUserConfiguredProperties) ? info.cloudAuthUserConfiguredProperties : null;
        notes.push("Permanent. Anything using this key stops working.");
        return base("Revoke Open Cloud API key", `key ${id}${props ? ` "${str(props.name)}"` : ""}`, [{ field: "key", from: "active", to: "revoked" }], `DELETE cloud-authentication/v1/apiKey/${id}`);
      }
      case "roblox.fetch": {
        let where = "invalid URL";
        try { const u = new URL(str(p.url)); where = u.host + u.pathname; } catch { /* shown as invalid */ }
        if (p.body !== undefined) notes.push(`Body: ${short(p.body, 300)}`);
        return base("Authenticated Roblox request", where, [], `${str(p.method).toUpperCase()} ${where}`);
      }
      case "accounts.switch":
        return base("Switch Roblox account", `saved account ${p.userId ?? p.name ?? p.id}`, [], undefined);
      case "accounts.saveCurrent": return base("Save the current session as a saved account", "account vault");
      case "accounts.recovery": return base(`Account recovery: ${str(p.action)}`, "account vault");
      case "accounts.export":
        notes.push("The reply contains login cookies for every saved account. The AI chat will see them.");
        return base("Export saved accounts with login cookies", "account vault");
      case "batch": {
        const steps = Array.isArray(p.steps) ? p.steps.filter(isObj) : [];
        return base(`Batch of ${steps.length} steps`, "active account", steps.map((s, i) => ({
          field: `step ${i}`, from: null, to: `${str(s.op) || str(s.tool)} ${short(s.params, 200)}`,
        })));
      }
      default: return base(op, "unknown");
    }
  } catch (e) {
    notes.push("Preview incomplete: " + requestError(e).error);
    return base(op, g ? `community ${g}` : "unknown");
  }
}

// ── Read tools ──────────────────────────────────────────────────────────────
export async function handleDevRpc(op: string, params: Record<string, unknown>, f: typeof fetch = fetch): Promise<RpcResult> {
  const p: Obj = isObj(params) ? params : {};
  try {
    switch (op) {
      case "dev.experiences": {
        const listed = await handleCloudRpc("universes.list", {
          ...(posInt(p.groupId) ? { groupId: p.groupId } : posInt(p.userId) ? { userId: p.userId } : {}),
          ...(p.includeArchived === true ? { includeArchived: true } : {}),
        }, f);
        if (!listed.ok) return listed;
        const unis = isObj(listed.data) && Array.isArray(listed.data.universes) ? listed.data.universes.filter(isObj) : [];
        const byId = new Map(unis.map((u) => [posInt(u.id)!, u]));
        const all = [...byId.keys()].filter(Boolean);
        const { stats, votes, errors } = await gameStats(all, f);
        const sort = typeof p.sort === "string" && SORTS[p.sort] ? p.sort : "playing";
        const rows = all.map((id) => statRow(id, byId.get(id) ?? null, stats.get(id), votes.get(id))).sort((a, b) => SORTS[sort](b) - SORTS[sort](a));
        const limit = clampLimit(p.limit, 50);
        const sum = (k: string) => rows.reduce((s, r) => s + (num(r[k]) ?? 0), 0);
        return { ok: true, data: {
          creatorType: isObj(listed.data) ? listed.data.creatorType : null, creatorId: isObj(listed.data) ? listed.data.creatorId : null,
          count: Math.min(rows.length, limit), total: rows.length, sort,
          totals: { playing: sum("playing"), visits: sum("visits"), favorites: sum("favorites") },
          experiences: rows.slice(0, limit), ...(rows.length > limit ? { truncated: true } : {}),
          ...(errors.length ? { warnings: errors } : {}),
        } };
      }

      case "dev.games": {
        const list = ids(p.universeIds ?? (p.universeId ? [p.universeId] : []), 100);
        if (!list.length) return bad("universeId or universeIds is required.");
        const { stats, votes, errors } = await gameStats(list, f);
        return { ok: true, data: { count: list.length, experiences: list.map((id) => statRow(id, null, stats.get(id), votes.get(id))), ...(errors.length ? { warnings: errors } : {}) } };
      }

      case "dev.places": {
        const u = posInt(p.universeId);
        if (!u) return bad("universeId must be a positive integer.");
        const pages = await cursorPages(`${DEVELOP}/universes/${u}/places?isUniverseCreation=false&limit=100&sortOrder=Asc`, f, p.all === true ? 5 : 1, str(p.cursor));
        if (!pages.ok) return pages;
        return { ok: true, data: { universeId: u, count: pages.rows.length,
          places: pages.rows.map((r) => ({ placeId: r.id, name: r.name })), ...(pages.nextCursor ? { nextCursor: pages.nextCursor } : {}) } };
      }

      case "dev.asset": {
        const id = posInt(p.assetId);
        if (!id) return bad("assetId must be a positive integer.");
        const kind = p.versions === "saved" ? "saved" : p.versions === "published" ? "published" : null;
        const [det, ver] = await Promise.all([
          rbxRequest(`${ECONOMY}/v2/assets/${id}/details`, {}, f),
          kind ? cursorPages(`${DEVELOP}/assets/${id}/${kind}-versions?limit=${[10, 25, 50, 100].find((n) => n >= clampLimit(p.limit, 25)) ?? 100}&sortOrder=Desc`, f, 1, str(p.cursor)) : null,
        ]);
        if (!det.ok) return fail(det);
        const d = isObj(det.data) ? det.data : {};
        const creator = isObj(d.Creator) ? d.Creator : {};
        const out: Obj = {
          assetId: id, name: d.Name ?? null, assetTypeId: d.AssetTypeId ?? null, productType: d.ProductType ?? null,
          creator: { type: creator.CreatorType ?? null, id: creator.CreatorTargetId ?? null, name: creator.Name ?? null },
          created: d.Created ?? null, updated: d.Updated ?? null, price: d.PriceInRobux ?? null, isForSale: d.IsForSale === true,
          sales: num(d.Sales), isLimited: d.IsLimited === true || d.IsLimitedUnique === true,
        };
        if (ver) {
          if (!ver.ok) out.versionsError = ver.error;
          else {
            out.versions = ver.rows.slice(0, 100).map((v) => ({ version: v.assetVersionNumber ?? null, created: v.created ?? null, creatorType: v.creatorType ?? null, creatorId: v.creatorTargetId ?? null, ...(v.isPublished !== undefined ? { published: v.isPublished } : {}) }));
            if (ver.nextCursor) out.versionsNextCursor = ver.nextCursor;
          }
        }
        return { ok: true, data: out };
      }

      case "dev.monetization": {
        const u = posInt(p.universeId);
        if (!u) return bad("universeId must be a positive integer.");
        const kind = p.kind === "passes" || p.kind === "products" ? p.kind : "all";
        const limit = clampLimit(p.limit, 100, MAX_ROWS);
        const out: Obj = { universeId: u };
        if (kind !== "products") {
          const passes: Obj[] = [];
          let token = "";
          for (let i = 0; i < 4 && passes.length < limit; i++) {
            const r = await rbxRequest(`${APIS}/game-passes/v1/universes/${u}/game-passes?pageSize=50&passView=Full${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`, {}, f);
            if (!r.ok) return fail(r);
            const d = isObj(r.data) ? r.data : {};
            if (!Array.isArray(d.gamePasses)) return { ok: false, code: "bad_response", error: "Roblox did not return game passes." };
            passes.push(...d.gamePasses.filter(isObj));
            token = str(d.nextPageToken);
            if (!token) break;
          }
          const rows = passes.slice(0, limit).map((g): Obj => ({ id: g.id, productId: g.productId ?? null, name: g.displayName ?? g.name, price: num(g.price), isForSale: g.isForSale === true, created: g.created ?? null, updated: g.updated ?? null }));
          if (p.includeSales === true) {
            const sales = await pool(rows.slice(0, 50), async (row) => {
              const r = await rbxRequest(`${APIS}/game-passes/v1/game-passes/${row.id}/product-info`, {}, f).catch(() => null);
              return r?.ok && isObj(r.data) ? num(r.data.Sales) : null;
            });
            sales.forEach((s, i) => { rows[i].sales = s; });
            if (rows.length > 50) out.salesNote = "Sales fetched for the first 50 passes only.";
          }
          out.gamePasses = rows;
          if (passes.length > limit || token) out.gamePassesTruncated = true;
        }
        if (kind !== "passes") {
          const products: Obj[] = [];
          let cursor = "";
          for (let i = 0; i < 4 && products.length < limit; i++) {
            const r = await rbxRequest(`${APIS}/developer-products/v2/universes/${u}/developerproducts?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, {}, f);
            if (!r.ok) return fail(r);
            const d = isObj(r.data) ? r.data : {};
            if (!Array.isArray(d.developerProducts)) return { ok: false, code: "bad_response", error: "Roblox did not return developer products." };
            products.push(...d.developerProducts.filter(isObj));
            cursor = str(d.nextPageCursor);
            if (!cursor) break;
          }
          out.developerProducts = products.slice(0, limit).map((x) => ({
            productId: x.ProductId ?? x.productId ?? null, developerProductId: x.DeveloperProductId ?? x.id ?? null, name: x.DisplayName ?? x.Name ?? x.name ?? null,
            price: num(x.PriceInRobux ?? x.priceInRobux), isForSale: (x.IsForSale ?? x.isForSale) === true,
          }));
          if (products.length > limit || cursor) out.developerProductsTruncated = true;
          out.productSalesNote = "Roblox does not publish per-product sale counts. Use roxtra_group_transactions (or your own experience's transactions page) for product sales.";
        }
        return { ok: true, data: out };
      }

      case "dev.groupRevenue": {
        const g = posInt(p.groupId);
        if (!g) return bad("groupId must be a positive integer.");
        const period = ["day", "week", "month", "year"].includes(str(p.period)) ? str(p.period) : "month";
        const [funds, rev] = await Promise.all([
          getPatient(`${ECONOMY}/v1/groups/${g}/currency`, f, 10_000),
          getPatient(`${ECONOMY}/v1/groups/${g}/revenue/summary/${period}`, f, 10_000),
        ]);
        if (!funds.ok && !rev.ok) return fail(rev.status === 429 ? rev : funds);
        const parsed = rev.ok ? parseRevenue(rev.data) : null;
        return { ok: true, data: {
          groupId: g, period, funds: funds.ok && isObj(funds.data) ? num(funds.data.robux) : null,
          ...(parsed ? { pendingRobux: parsed.pending, totalRobux: parsed.total, lines: parsed.lines } : { revenueError: `Roblox answered ${rev.status}.` }),
        } };
      }

      case "dev.groupTransactions": {
        const g = posInt(p.groupId);
        if (!g) return bad("groupId must be a positive integer.");
        const type = str(p.transactionType) || "Sale";
        if (!/^[A-Za-z]{2,40}$/.test(type)) return bad("transactionType must be a word like Sale, Purchase, GroupPayout, AdSpend, EngagementPayout.");
        const limit = [10, 25, 50, 100].find((n) => n >= clampLimit(p.limit, 25)) ?? 100;
        const pages = await cursorPages(`${APIS}/transaction-records/v1/groups/${g}/transactions?transactionType=${type}&limit=${limit}&sortOrder=Desc`,
          f, clampLimit(p.pages, 1, 5), str(p.cursor), true);
        if (!pages.ok) return pages;
        const tx = normaliseAll(pages.rows as unknown as RawTx[]);
        return { ok: true, data: {
          groupId: g, transactionType: type, count: tx.length, totalRobux: tx.reduce((s, t) => s + t.amount, 0),
          transactions: tx.map((t) => ({ at: new Date(t.at).toISOString(), type: t.type, name: t.name, itemId: t.itemId, itemType: t.itemType, counterparty: t.counterparty, place: t.place, amount: t.amount, pending: t.pending })),
          ...(pages.nextCursor ? { nextCursor: pages.nextCursor } : {}),
          ...(pages.rateLimited ? { rateLimited: true, note: "Roblox throttled this endpoint. Results are partial: wait about a minute and continue with nextCursor." } : {}),
        } };
      }

      case "dev.auditLog": {
        const g = posInt(p.groupId);
        if (!g) return bad("groupId must be a positive integer.");
        const q = new URLSearchParams({ sortOrder: "Desc", limit: String([10, 25, 50, 100].find((n) => n >= clampLimit(p.limit, 50)) ?? 100) });
        if (str(p.actionType)) { if (!/^[A-Za-z]{2,60}$/.test(str(p.actionType))) return bad("actionType must be a word like ChangeRank or RemoveMember."); q.set("actionType", str(p.actionType)); }
        if (posInt(p.userId)) q.set("userId", String(posInt(p.userId)));
        const pages = await cursorPages(`${GROUPS}/groups/${g}/audit-log?${q}`, f, clampLimit(p.pages, 1, 5), str(p.cursor), true);
        if (!pages.ok) return pages;
        return { ok: true, data: {
          groupId: g, count: pages.rows.length,
          entries: pages.rows.map((r) => {
            const actor = isObj(r.actor) ? r.actor : {}, user = isObj(actor.user) ? actor.user : {}, role = isObj(actor.role) ? actor.role : {};
            return { created: r.created ?? null, actionType: r.actionType ?? null, actor: { userId: user.userId ?? null, username: user.username ?? null, role: role.name ?? null, rank: role.rank ?? null }, description: short(r.description, 300) };
          }),
          ...(pages.nextCursor ? { nextCursor: pages.nextCursor } : {}), ...(pages.rateLimited ? { rateLimited: true } : {}),
        } };
      }

      case "dev.memberLookup": {
        const g = posInt(p.groupId);
        if (!g) return bad("groupId must be a positive integer.");
        const wantIds = ids(p.userIds, 50);
        const names = Array.isArray(p.usernames) ? [...new Set(p.usernames.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()))].slice(0, 50) : [];
        const notFound: string[] = [];
        const users = new Map<number, Obj>();
        if (names.length) {
          const r = await rbxRequest(`${USERS}/usernames/users`, { method: "POST", body: { usernames: names, excludeBannedUsers: false } }, f);
          if (!r.ok) return fail(r);
          const rows = isObj(r.data) && Array.isArray(r.data.data) ? r.data.data.filter(isObj) : [];
          for (const u of rows) if (posInt(u.id)) users.set(posInt(u.id)!, { userId: u.id, name: u.name });
          const found = new Set(rows.flatMap((u) => [str(u.requestedUsername).toLowerCase(), str(u.name).toLowerCase()]));
          notFound.push(...names.filter((n) => !found.has(n.toLowerCase())));
        }
        for (const id of wantIds) if (!users.has(id)) users.set(id, { userId: id });
        if (!users.size && p.includeRoles !== true) return bad("Give userIds or usernames (up to 50), or includeRoles: true.");
        const rows = await pool([...users.values()], async (u) => {
          const r = await rbxRequest(`${GROUPS}/users/${u.userId}/groups/roles`, {}, f).catch((e) => ({ err: requestError(e).error }));
          if ("err" in r) return { ...u, error: r.err };
          if (!r.ok) return { ...u, error: `Roblox answered ${r.status}.` };
          const hit = isObj(r.data) && Array.isArray(r.data.data) ? r.data.data.find((x: unknown) => isObj(x) && isObj(x.group) && x.group.id === g) : null;
          return isObj(hit) && isObj(hit.role) ? { ...u, member: true, roleId: hit.role.id, roleName: hit.role.name, rank: hit.role.rank } : { ...u, member: false };
        });
        const out: Obj = { groupId: g, count: rows.length, users: rows, ...(notFound.length ? { notFound } : {}) };
        if (p.includeRoles === true) {
          const r = await getJson(`${GROUPS}/groups/${g}/roles`, f);
          if (r.ok && Array.isArray(r.data.roles)) out.roles = r.data.roles.filter(isObj).map((x) => ({ id: x.id, name: x.name, rank: x.rank, memberCount: x.memberCount ?? null }));
          else out.rolesError = r.ok ? "Roblox did not return roles." : r.error;
        }
        return { ok: true, data: out };
      }

      case "dev.badges": {
        const b = posInt(p.badgeId);
        if (b) {
          const r = await getJson(`${BADGES}/badges/${b}`, f);
          if (!r.ok) return r;
          return { ok: true, data: { badge: badgeRow(r.data) } };
        }
        const u = posInt(p.universeId);
        if (!u) return bad("Give universeId or badgeId.");
        const pages = await cursorPages(`${BADGES}/universes/${u}/badges?limit=100&sortOrder=Asc`, f, p.all === true ? 5 : 1, str(p.cursor));
        if (!pages.ok) return pages;
        const rows = pages.rows.map(badgeRow);
        return { ok: true, data: { universeId: u, count: rows.length, totalAwarded: rows.reduce((s, r) => s + (num(r.awarded) ?? 0), 0), badges: rows,
          ...(pages.nextCursor ? { nextCursor: pages.nextCursor } : {}) } };
      }

      case "dev.userLookup": {
        const wantIds = ids(p.userIds, 100);
        const names = Array.isArray(p.usernames) ? [...new Set(p.usernames.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()))].slice(0, 100) : [];
        if (!wantIds.length && !names.length) return bad("Give userIds or usernames (up to 100 each).");
        const found = new Map<number, Obj>(), notFound: (string | number)[] = [];
        const [byId, byName] = await Promise.all([
          wantIds.length ? rbxRequest(`${USERS}/users`, { method: "POST", body: { userIds: wantIds, excludeBannedUsers: false } }, f) : null,
          names.length ? rbxRequest(`${USERS}/usernames/users`, { method: "POST", body: { usernames: names, excludeBannedUsers: false } }, f) : null,
        ]);
        for (const r of [byId, byName]) {
          if (!r) continue;
          if (!r.ok) return fail(r);
          for (const u of isObj(r.data) && Array.isArray(r.data.data) ? r.data.data.filter(isObj) : [])
            if (posInt(u.id)) found.set(posInt(u.id)!, { id: u.id, name: u.name, displayName: u.displayName, hasVerifiedBadge: u.hasVerifiedBadge === true, ...(u.requestedUsername ? { requestedUsername: u.requestedUsername } : {}) });
        }
        notFound.push(...wantIds.filter((id) => !found.has(id)));
        const lower = new Set([...found.values()].flatMap((u) => [str(u.requestedUsername).toLowerCase(), str(u.name).toLowerCase()]));
        notFound.push(...names.filter((n) => !lower.has(n.toLowerCase())));
        const rows = [...found.values()];
        if (p.details !== false) {
          const detail = rows.slice(0, 25);
          await pool(detail, async (u) => {
            const r = await rbxRequest(`${USERS}/users/${u.id}`, {}, f).catch(() => null);
            if (r?.ok && isObj(r.data)) { u.isBanned = r.data.isBanned === true; u.created = r.data.created ?? null; }
          });
          if (rows.length > 25) for (const u of rows.slice(25)) u.isBanned = null;
        }
        return { ok: true, data: { count: rows.length, users: rows, ...(notFound.length ? { notFound } : {}), note: "Includes banned users (excludeBannedUsers: false)." } };
      }

      default:
        return { ok: false, code: "unknown_op", error: "Unknown MCP developer operation." };
    }
  } catch (e) {
    return requestError(e);
  }
}

function badgeRow(r: Obj): Obj {
  const s = isObj(r.statistics) ? r.statistics : {};
  return { id: r.id, name: r.displayName ?? r.name, enabled: r.enabled === true, awarded: num(s.awardedCount), pastDayAwarded: num(s.pastDayAwardedCount),
    winRatePercentage: num(s.winRatePercentage), created: r.created ?? null, updated: r.updated ?? null };
}
