// Developer read tools for ROXTRA's live MCP bridge (all GET, paginated, capped) and the dry-run / approval previews
// for state-changing tools. Previews only read: they never write.
import { bad, challengeOf, clampLimit, handleRobloxRpc, httpError, isObj, posInt, rbxRequest, requestError, type RbxResponse, type RpcResult } from "./mcpRoblox";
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
/** Output trimming for tool results only (audit-log text). Never used in approval previews. */
const short = (v: unknown, n = 160) => { const s = typeof v === "string" ? v : JSON.stringify(v); return s && s.length > n ? s.slice(0, n) + "…" : s; };
/** Full JSON for a value: approval previews never cut text (security report M4); the window scrolls instead. */
const full = (v: unknown) => v === undefined ? "(none)" : typeof v === "string" ? v : JSON.stringify(v, null, 1);
const selectorsOf = (p: Obj) => (["id", "userId", "name"] as const).filter((k) => p[k] !== undefined && p[k] !== null && p[k] !== "");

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
  "accounts.unlock": "Lock the vault again in ROXTRA's account switcher.",
  batch: "See each step.",
};
export const undoHint = (op: string) => UNDO[op] ?? "Check the change on Roblox.";

/** What the worker can look up for a preview without going through mcpDev's own imports (accounts live in accounts.ts). */
export type PreviewCtx = {
  resolveAccount?: (sel: { id?: string; userId?: number; name?: string }) => Promise<{ id: string; userId: number; name: string; displayName?: string; label?: string; unverified?: boolean } | null>;
};

// Batch $ref resolution for the approval: earlier read steps (group.info / group.members) are run now, read-only, so
// the approver sees the IDs a reference would use. References to write steps cannot be known before they run.
const BATCH_READS = new Set(["group.info", "group.members"]);
const BATCH_TOOLS: Record<string, string> = Object.fromEntries(["info", "members", "join", "acceptJoin", "createRole", "updateRole", "setRolePermissions", "setMemberRole", "exile"]
  .map((n) => ["roxtra_group_" + n.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase()), "group." + n]));
const REF = /^steps\.(\d+)\.data((?:\.\w+)*)$/;
function walkRef(ref: string, results: (RpcResult | undefined)[]): { ok: true; value: unknown } | { ok: false; why: string } {
  const m = REF.exec(ref);
  if (!m) return { ok: false, why: "invalid reference" };
  const r = results[Number(m[1])];
  if (!r) return { ok: false, why: `step ${m[1]} is a write or did not run in the preview: known only at run time` };
  if (!r.ok) return { ok: false, why: `step ${m[1]} failed in the preview: ${r.error}` };
  let cur: unknown = r.data;
  for (const k of m[2].split(".").filter(Boolean)) {
    if (!cur || typeof cur !== "object" || !Object.hasOwn(cur, k)) return { ok: false, why: "missing in the preview result" };
    cur = (cur as Obj)[k];
  }
  return { ok: true, value: cur };
}

async function batchPreview(p: Obj, f: typeof fetch, notes: string[]): Promise<Change[]> {
  const steps = Array.isArray(p.steps) ? p.steps : [];
  const results: (RpcResult | undefined)[] = [];
  const rows: Change[] = [];
  let reads = 0, unresolved = 0;
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    if (!isObj(s)) { rows.push({ field: `step ${i}`, from: null, to: `invalid step: ${full(s)}` }); results.push(undefined); continue; }
    const op = typeof s.op === "string" ? s.op : typeof s.tool === "string" ? BATCH_TOOLS[s.tool] ?? s.tool : "?";
    const params = isObj(s.params) ? s.params : {};
    const shown: Obj = {}, args: Obj = {};
    let ok = true;
    for (const [k, v] of Object.entries(params)) {
      if (isObj(v) && Object.hasOwn(v, "$ref")) {
        const got = walkRef(String(v.$ref), results);
        if (got.ok) { shown[k] = { $ref: v.$ref, resolvesNowTo: got.value }; args[k] = got.value; }
        else { shown[k] = { $ref: v.$ref, resolvesTo: got.why }; ok = false; unresolved++; }
      } else { shown[k] = v; args[k] = v; }
    }
    rows.push({ field: `step ${i}`, from: null, to: `${op} ${JSON.stringify(shown, null, 1)}` });
    // Only reads run here, at most 10, and only once their own references resolved.
    if (BATCH_READS.has(op) && ok && reads < 10) {
      reads++;
      results.push(await handleRobloxRpc(op, args, f).catch((e) => requestError(e)));
    } else results.push(undefined);
  }
  if (reads) notes.push("Referenced IDs come from running the read steps now. They may differ when the batch runs.");
  if (unresolved) notes.push(`${unresolved} reference${unresolved === 1 ? "" : "s"} could not be resolved before running. Check those steps' targets.`);
  return rows;
}

/** Describes what a state-changing call would do, reading current values where cheap. Best effort: never throws. */
export async function previewAction(op: string, p: Obj, f: typeof fetch, ctx: PreviewCtx = {}): Promise<Preview> {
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
        const looked = users.slice(0, 10);
        const from = await pool(looked, (u) => memberRole(g!, u, f));
        if (users.length > looked.length) notes.push(`Current roles were read for the first ${looked.length} users only. Every user ID is listed.`);
        return base("Change member role", `community ${g}, ${users.length} user${users.length === 1 ? "" : "s"}`,
          users.map((u, i) => ({ field: `user ${u}`, from: i < looked.length ? from[i] : "not read", to: fmtRole(role, roleId) })), `PATCH groups/${g}/users/{userId} x${users.length}`);
      }
      case "group.exile": {
        const u = posInt(p.userId)!;
        return base("Exile member", `community ${g}, user ${u}`, [{ field: `user ${u}`, from: await memberRole(g!, u, f), to: "removed" }], `DELETE groups/${g}/users/${u}`);
      }
      case "apikeys.create": {
        // Built from the handler's own dry run, so the preview is the body that would be sent (security report H2).
        const { savePath, ...args } = p;
        const dry = await handleCloudRpc("apikeys.create", { ...args, dryRun: true }, f);
        if (!dry.ok) {
          notes.push(`ROXTRA will refuse this call: ${dry.error}`);
          return base("Create Open Cloud API key (invalid)", "nothing will be created");
        }
        const body = isObj(dry.data) && isObj(dry.data.body) ? dry.data.body : {};
        const props = isObj(body.cloudAuthUserConfiguredProperties) ? body.cloudAuthUserConfiguredProperties : {};
        let owner: string;
        if (body.groupId !== undefined) {
          owner = `community (group) ${full(body.groupId)}`;
          notes.push("The key belongs to the community: whoever holds the secret acts for the community.");
        } else {
          const me = await rbxRequest(`${USERS}/users/authenticated`, {}, f).catch(() => null);
          const id = me?.ok && isObj(me.data) ? posInt(me.data.id) : null;
          owner = id ? `your signed-in account (user ${id}${isObj(me!.data) && typeof me!.data.name === "string" ? `, ${me!.data.name}` : ""})` : "your signed-in account";
        }
        const scopes = Array.isArray(props.scopes) ? props.scopes : [];
        const KNOWN = new Set(["name", "description", "isEnabled", "allowedCidrs", "scopes", "expirationTime"]);
        const changes: Change[] = [
          { field: "owner", from: null, to: owner },
          { field: "name", from: null, to: props.name ?? null },
          { field: "description", from: null, to: props.description ?? "" },
          { field: "enabled", from: null, to: props.isEnabled === undefined ? "not set" : props.isEnabled },
          { field: "expires", from: null, to: props.expirationTime ? props.expirationTime : "never" },
          { field: "allowed IPs (CIDRs)", from: null, to: props.allowedCidrs === undefined ? "not set" : full(props.allowedCidrs) },
          ...scopes.map((sc, i): Change => ({ field: `scope ${i + 1}`, from: null, to: isObj(sc)
            ? `${full(sc.scopeType)}\ntargets: ${full(sc.targetParts)}\noperations: ${full(sc.operations)}\nallowAllOperations: ${sc.allowAllOperations === true}${
              Object.keys(sc).filter((k) => !["scopeType", "targetParts", "operations", "allowAllOperations"].includes(k)).map((k) => `\n${k}: ${full(sc[k])}`).join("")}`
            : full(sc) })),
          ...Object.keys(props).filter((k) => !KNOWN.has(k)).map((k) => ({ field: `other property ${k}`, from: null, to: full(props[k]) })),
          ...Object.keys(body).filter((k) => k !== "cloudAuthUserConfiguredProperties" && k !== "groupId").map((k) => ({ field: `other field ${k}`, from: null, to: full(body[k]) })),
        ];
        if (!scopes.length) notes.push("No scopes.");
        if (scopes.some((sc) => isObj(sc) && (sc.allowAllOperations === true || (Array.isArray(sc.targetParts) && sc.targetParts.includes("*")))))
          notes.push("Broad key: at least one scope allows all operations or all targets.");
        if (Array.isArray(props.allowedCidrs) && props.allowedCidrs.includes("0.0.0.0/0")) notes.push("Usable from any IP address (0.0.0.0/0).");
        if ("rawBody" in args) notes.push("Sent exactly as the chat wrote it (rawBody).");
        changes.push({ field: "secret goes to", from: null, to: typeof savePath === "string" && savePath ? `the file ${savePath} (written by the local MCP helper; the chat gets the key ID)` : "the AI chat" });
        return base("Create Open Cloud API key", owner, changes, "POST cloud-authentication/v1/apiKey");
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
          .map((c) => c.field === "scopes" ? { ...c, from: full(c.from), to: full(c.to) } : c);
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
        try { const u = new URL(str(p.url)); where = u.host + u.pathname + u.search; } catch { /* shown as invalid */ }
        const method = (str(p.method) || "GET").toUpperCase();
        const changes: Change[] = [
          { field: "method", from: null, to: method },
          { field: "url", from: null, to: str(p.url) || full(p.url) },
          { field: "headers from the chat", from: null, to: isObj(p.headers) && Object.keys(p.headers).length ? full(p.headers) : "none" },
          { field: "body", from: null, to: full(p.body) },
        ];
        if (p.csrf !== undefined) changes.push({ field: "csrf", from: null, to: p.csrf });
        if (p.all === true) changes.push({ field: "all pages", from: null, to: true });
        notes.push("Runs as your signed-in Roblox account, with its login.");
        return base(method === "GET" ? "Authenticated Roblox read" : "Authenticated Roblox request", where, changes, `${method} ${where}`);
      }
      case "accounts.switch": {
        const sel = selectorsOf(p);
        const pick = sel.length === 1 ? { [sel[0]]: p[sel[0]] } as { id?: string; userId?: number; name?: string } : null;
        if (sel.length > 1) notes.push("More than one of id, userId and name was given. ROXTRA will refuse this call.");
        let target = `saved account ${full(pick ? p[sel[0]] : "?")}`;
        try {
          const a = pick && ctx.resolveAccount ? await ctx.resolveAccount(pick) : undefined;
          if (a) target = `saved account ${a.name}${a.label ? ` ("${a.label}")` : ""}, user ${a.userId}${a.unverified ? " (unverified import)" : ""}`;
          else if (a === null) notes.push("No saved account matches. The switch will fail.");
          else notes.push("Saved account could not be looked up for this preview.");
        } catch (e) { notes.push("Saved account could not be looked up: " + (e instanceof Error ? e.message : "error")); }
        if (p.force === true) notes.push("force: skips the check that the current browser session is saved first. An unsaved session can be lost.");
        return base("Switch Roblox account", target, [
          { field: "selected by", from: null, to: sel.length ? sel.map((k) => `${k} = ${full(p[k])}`).join(", ") : "nothing" },
          { field: "force", from: null, to: p.force === true },
          { field: "reload Roblox tabs", from: null, to: p.reloadTabs === true },
        ], undefined);
      }
      case "accounts.unlock":
        notes.push("The chat supplied the vault passphrase (hidden here). While unlocked, the account tools can switch to and export saved logins (each still follows your approval setting).");
        return base("Unlock the saved-accounts vault", "account vault");
      case "accounts.saveCurrent": return base("Save the current session as a saved account", "account vault");
      case "accounts.recovery": return base(`Account recovery: ${str(p.action)}`, "account vault");
      case "accounts.export":
        notes.push("The reply contains login cookies for every saved account. The AI chat will see them.");
        return base("Export saved accounts with login cookies", "account vault");
      case "batch": {
        const n = Array.isArray(p.steps) ? p.steps.length : 0;
        if (p.stopOnError === false) notes.push("stopOnError is off: later steps run even if one fails.");
        return base(`Batch of ${n} steps`, "active account", await batchPreview(p, f, notes));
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
