// Covers src/background/mcpRoblox.ts (Roblox RPC engine) and the background-only mcpAccounts exports from accounts.ts.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

const rbxOut = await esbuild.build({ entryPoints: ["src/background/mcpRoblox.ts"], bundle: true, format: "esm", write: false });
let rbxN = 0;
const loadRbx = () => import("data:text/javascript;base64," + Buffer.from(rbxOut.outputFiles[0].text + "\n//" + (++rbxN)).toString("base64"));
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });

// ── isRobloxUrl ──────────────────────────────────────────────────────────────
{
  const { isRobloxUrl } = await loadRbx();
  for (const u of ["https://groups.roblox.com/v1/groups/1", "https://apis.roblox.com/cloud-authentication/v1/scopes", "https://roblox.com/"]) {
    assert.ok(isRobloxUrl(u), u);
  }
  for (const u of ["http://groups.roblox.com/v1/groups/1", "https://evil.example/", "https://roblox.com.evil.example/", "https://user:pass@apis.roblox.com/"]) {
    assert.equal(isRobloxUrl(u), null, u);
  }
}

// ── CSRF 403 retry + token caching ───────────────────────────────────────────
{
  const { handleRobloxRpc } = await loadRbx();
  const seen = [];
  let n = 0;
  const f = async (url, init = {}) => {
    seen.push({ url: String(url), headers: { ...(init.headers || {}) } });
    n++;
    if (n === 1) return json({ message: "token" }, 403, { "x-csrf-token": "tok-1" });
    return json({ ok: "yes" });
  };
  let r = await handleRobloxRpc("group.join", { groupId: 77 }, f);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(n, 2, "403 with a fresh token retries once");
  assert.equal(seen[0].headers["x-csrf-token"], undefined);
  assert.equal(seen[1].headers["x-csrf-token"], "tok-1");
  r = await handleRobloxRpc("group.join", { groupId: 77 }, f);
  assert.equal(r.ok, true);
  assert.equal(n, 3);
  assert.equal(seen[2].headers["x-csrf-token"], "tok-1", "token is cached across calls");
}

// ── challenge does not loop ──────────────────────────────────────────────────
{
  const { handleRobloxRpc } = await loadRbx();
  let n = 0;
  const f = async () => {
    n++;
    return json({ errors: [] }, 403, { "rblx-challenge-id": "cid-1", "rblx-challenge-type": "Human", "rblx-challenge-metadata": "meta-1" });
  };
  const r = await handleRobloxRpc("group.join", { groupId: 5 }, f);
  assert.equal(r.ok, false);
  assert.equal(r.code, "challenge");
  assert.equal(r.details.status, 403);
  assert.equal(r.details.challengeId, "cid-1");
  assert.equal(r.details.challengeType, "Human");
  assert.equal(r.details.challengeMetadata, "meta-1");
  assert.equal(n, 1, "challenge does not loop");
}

// ── role permissions: grantAll discovery + explicit override ─────────────────
{
  const { handleRobloxRpc } = await loadRbx();
  const reqs = [];
  const f = async (url, init = {}) => {
    const u = String(url); const method = init.method || "GET";
    reqs.push({ url: u, method, body: init.body ? JSON.parse(init.body) : undefined });
    if (u.endsWith("/roles/permissions") && method === "GET") {
      return json({ roles: [
        { id: 1, permissions: { groupMembershipPermissions: { changeRank: true, removeMembers: false }, groupEconomyPermissions: { spendGroupFunds: false } } },
        { id: 2, permissions: { groupMembershipPermissions: { inviteMembers: true, banMembers: false } } },
      ] });
    }
    if (u.endsWith("/roles/3/permissions") && method === "PATCH") return json({ ok: true });
    if (u.endsWith("/roles/3/permissions") && method === "GET") return json({ permissions: { groupMembershipPermissions: { changeRank: true } } });
    return json({}, 404);
  };
  const r = await handleRobloxRpc("group.setRolePermissions", {
    groupId: 99, roleId: 3, grantAll: true,
    permissions: { "groupMembershipPermissions.removeMembers": false, groupEconomyPermissions: { spendGroupFunds: false }, inviteMembers: false },
  }, f);
  assert.equal(r.ok, true, JSON.stringify(r));
  const patch = reqs.find((x) => x.method === "PATCH");
  assert.deepEqual(patch.body, { permissions: { changeRank: true, removeMembers: false, spendGroupFunds: false, inviteMembers: false, banMembers: true } });
  assert.deepEqual([...r.data.updatedKeys].sort(), ["banMembers", "changeRank", "inviteMembers", "removeMembers", "spendGroupFunds"].sort());
  assert.deepEqual(r.data.permissions, { permissions: { groupMembershipPermissions: { changeRank: true } } });
}

// ── role permissions: PATCH failure reports attempted keys ───────────────────
{
  const { handleRobloxRpc } = await loadRbx();
  const f = async (url, init = {}) => (init.method === "PATCH" ? json({ error: "bad" }, 400) : json({}));
  const r = await handleRobloxRpc("group.setRolePermissions", { groupId: 9, roleId: 2, permissions: { changeRank: true } }, f);
  assert.equal(r.ok, false);
  assert.equal(r.code, "http_error");
  assert.deepEqual(r.details.attemptedKeys, ["changeRank"]);
}

// ── group ops ────────────────────────────────────────────────────────────────
{
  const { handleRobloxRpc } = await loadRbx();
  const reqs = [];
  const f = async (url, init = {}) => {
    const u = String(url); const method = init.method || "GET";
    reqs.push({ url: u, method, body: init.body ? JSON.parse(init.body) : undefined });
    if (u.endsWith("/rolesets/create")) return json({ id: 55, name: "Mod", rank: 10 });
    if (u.endsWith("/rolesets/55") && method === "PATCH") return json({ id: 55, onlyShowRoleToMembers: true });
    if (u.endsWith("/users/12") && method === "PATCH") return json({ ok: true });
    if (u.includes("/join-requests/users/12")) return json({ ok: true });
    if (u.endsWith("/groups/77/roles/permissions")) return json({}, 404);
    if (u.endsWith("/groups/77/roles")) return json({ roles: [{ id: 55, name: "Mod", rank: 10 }] });
    if (u.endsWith("/groups/77/membership")) return json({ groupId: 77 });
    if (u.endsWith("/groups/77")) return json({ id: 77, name: "Test Group" });
    if (u.includes("/groups/88/roles/5/users")) return json({ data: [{ userId: 1 }] });
    if (u.includes("/groups/88/users")) return json({ data: [{ userId: 2 }] });
    if (u.includes("/groups/88/join-requests")) return json({ data: [{ userId: 3 }] });
    return json({}, 404);
  };
  const cr = await handleRobloxRpc("group.createRole", { groupId: 77, name: "Mod", rank: 10, hidden: true }, f);
  assert.equal(cr.ok, true, JSON.stringify(cr));
  assert.equal(cr.data.role.id, 55);
  assert.equal(cr.data.hiddenApplied, true);
  assert.equal(cr.data.hiddenStatus, 200);
  assert.deepEqual(reqs.find((x) => x.url.endsWith("/rolesets/55") && x.method === "PATCH").body, { name: "Mod", description: "", rank: 10, onlyShowRoleToMembers: true });

  const ur = await handleRobloxRpc("group.updateRole", { groupId: 77, roleId: 55, name: "Senior", rank: 20, hidden: true }, f);
  assert.equal(ur.ok, true);
  assert.deepEqual(reqs.filter((x) => x.url.endsWith("/rolesets/55") && x.method === "PATCH")[1].body, { name: "Senior", rank: 20, onlyShowRoleToMembers: true });

  const sm = await handleRobloxRpc("group.setMemberRole", { groupId: 77, userId: 12, roleId: 55 }, f);
  assert.equal(sm.ok, true);
  assert.deepEqual(reqs.find((x) => x.url.endsWith("/groups/77/users/12")).body, { roleId: 55 });

  const aj = await handleRobloxRpc("group.acceptJoin", { groupId: 77, userId: 12 }, f);
  assert.equal(aj.ok, true);
  assert.equal(reqs.find((x) => x.url.includes("/join-requests/users/12")).method, "POST");

  const gi = await handleRobloxRpc("group.info", { groupId: 77 }, f);
  assert.equal(gi.ok, true, JSON.stringify(gi));
  assert.equal(gi.data.group.id, 77);
  assert.equal(gi.data.membership.groupId, 77);
  assert.equal(gi.data.roles.roles[0].id, 55);
  assert.equal(gi.data.rolePermissions, null);
  assert.ok(gi.data.permissionsError);

  const before = reqs.length;
  const gi2 = await handleRobloxRpc("group.info", { groupId: 77, includePermissions: false }, f);
  assert.equal(gi2.ok, true);
  assert.equal(reqs.slice(before).some((x) => x.url.endsWith("/roles/permissions")), false);

  const m1 = await handleRobloxRpc("group.members", { groupId: 88, kind: "joinRequests", limit: 50, cursor: "c1" }, f);
  assert.equal(m1.ok, true);
  assert.equal(reqs[reqs.length - 1].url, "https://groups.roblox.com/v1/groups/88/join-requests?limit=50&sortOrder=Desc&cursor=c1");
  const m2 = await handleRobloxRpc("group.members", { groupId: 88, roleId: 5, limit: 10 }, f);
  assert.equal(m2.ok, true);
  assert.equal(reqs[reqs.length - 1].url, "https://groups.roblox.com/v1/groups/88/roles/5/users?limit=10&sortOrder=Asc");
  const m3 = await handleRobloxRpc("group.members", { groupId: 88, limit: 250 }, f);
  assert.equal(m3.ok, true);
  assert.equal(reqs[reqs.length - 1].url, "https://groups.roblox.com/v1/groups/88/users?limit=100&sortOrder=Asc");
}

// ── Open Cloud API keys ──────────────────────────────────────────────────────
{
  const { handleRobloxRpc } = await loadRbx();
  const reqs = [];
  const f = async (url, init = {}) => {
    const u = String(url); const method = init.method || "GET";
    reqs.push({ url: u, method, body: init.body ? JSON.parse(init.body) : undefined });
    if (u.endsWith("/v1/scopes")) return json([{ name: "scope-a" }]);
    if (u.includes("/v1/apiKeys?")) return json({ apiKeys: [{ id: "k1" }], nextPageCursor: null });
    if (u.endsWith("/v1/apiKey") && method === "POST") {
      const posts = reqs.filter((x) => x.url.endsWith("/apiKey") && x.method === "POST").length;
      if (posts === 1) return json({ id: "k1", apikeySecret: "secret-user" });
      return json({ message: "missing" }, 404);
    }
    if (u.endsWith("/v1/apiKeys") && method === "POST") return json({ id: "k2", apikeySecret: "secret-group" });
    if (u.includes("/v1/apiKey/") && method === "DELETE") return json({ ok: true });
    return json({}, 404);
  };
  const u = await handleRobloxRpc("apikeys.create", { name: "user key", description: "d", scopes: ["s1"], expirationTime: "2027-01-01T00:00:00Z" }, f);
  assert.equal(u.ok, true, JSON.stringify(u));
  assert.equal(u.data.apikeySecret, "secret-user");
  const userPost = reqs.find((x) => x.url.endsWith("/v1/apiKey") && x.method === "POST");
  assert.deepEqual(userPost.body, { cloudAuthUserConfiguredProperties: { name: "user key", description: "d", isEnabled: true, allowedCidrs: ["0.0.0.0/0"], scopes: ["s1"], expirationTime: "2027-01-01T00:00:00Z" } });

  const g = await handleRobloxRpc("apikeys.create", { name: "group key", creatorType: "Group", creatorId: 42, scopes: ["s2"] }, f);
  assert.equal(g.ok, true, JSON.stringify(g));
  assert.equal(g.data.apikeySecret, "secret-group");
  const groupPost = reqs.find((x) => x.url.endsWith("/v1/apiKeys") && x.method === "POST");
  assert.equal(groupPost.body.groupId, 42);
  assert.equal(groupPost.body.cloudAuthUserConfiguredProperties.name, "group key");

  const l1 = await handleRobloxRpc("apikeys.list", { creatorType: "Group", creatorId: 42, limit: 25, cursor: "abc" }, f);
  assert.equal(l1.ok, true);
  const u1 = new URL(reqs[reqs.length - 1].url);
  assert.equal(u1.pathname, "/cloud-authentication/v1/apiKeys");
  assert.equal(u1.searchParams.get("limit"), "25");
  assert.equal(u1.searchParams.get("cursor"), "abc");
  assert.equal(u1.searchParams.get("groupId"), "42");
  assert.equal(u1.searchParams.get("creatorType"), "Group");
  const l2 = await handleRobloxRpc("apikeys.list", { creatorType: "User" }, f);
  assert.equal(l2.ok, true);
  const u2 = new URL(reqs[reqs.length - 1].url);
  assert.equal(u2.searchParams.get("creatorType"), "User");
  assert.equal(u2.searchParams.get("groupId"), null);

  const rv = await handleRobloxRpc("apikeys.revoke", { apiKeyId: "key/1" }, f);
  assert.equal(rv.ok, true);
  assert.equal(reqs[reqs.length - 1].method, "DELETE");
  assert.ok(reqs[reqs.length - 1].url.endsWith("/v1/apiKey/key%2F1"));
  const sc = await handleRobloxRpc("apikeys.scopes", {}, f);
  assert.equal(sc.ok, true);
  assert.deepEqual(sc.data, [{ name: "scope-a" }]);
}

// ── roblox.fetch pass-through + URL rejection ────────────────────────────────
{
  const { handleRobloxRpc } = await loadRbx();
  let last;
  const f = async (url, init = {}) => {
    last = { url: String(url), init };
    return json({ errors: [{ code: 1 }] }, 404, { "x-csrf-token": "fresh-1" });
  };
  const r = await handleRobloxRpc("roblox.fetch", { url: "https://users.roblox.com/v1/users/1", method: "GET" }, f);
  assert.equal(r.ok, true);
  assert.equal(r.data.status, 404);
  assert.equal(r.data.ok, false);
  assert.equal(r.data.headers.contentType, "application/json");
  assert.equal(r.data.headers.csrfToken, "fresh-1");
  assert.equal(r.data.headers.challengeId, null);
  assert.deepEqual(r.data.data, { errors: [{ code: 1 }] });
  assert.equal(last.init.credentials, "include");
  assert.equal(last.init.cache, "no-store");
  assert.equal(last.init.headers.accept, "application/json");
  const badUrl = await handleRobloxRpc("roblox.fetch", { url: "https://evil.example/", method: "GET" }, f);
  assert.equal(badUrl.ok, false); assert.equal(badUrl.code, "bad_url");
  const badHttp = await handleRobloxRpc("roblox.fetch", { url: "http://roblox.com/", method: "GET" }, f);
  assert.equal(badHttp.ok, false); assert.equal(badHttp.code, "bad_url");
  const post = await handleRobloxRpc("roblox.fetch", { url: "https://groups.roblox.com/v1/groups/1/users", method: "post", body: { a: 1 }, headers: { "X-Test": "yes" }, csrf: false }, f);
  assert.equal(post.ok, true);
  assert.equal(last.init.method, "POST");
  assert.equal(last.init.headers["content-type"], "application/json");
  assert.equal(last.init.headers["x-test"], "yes");
  assert.equal(last.init.body, '{"a":1}');
  assert.equal(last.init.headers["x-csrf-token"], undefined);
}

// ── unknown op ───────────────────────────────────────────────────────────────
{
  const { handleRobloxRpc } = await loadRbx();
  const r = await handleRobloxRpc("nope", {}, async () => json({}));
  assert.equal(r.ok, false);
  assert.equal(r.code, "unknown_op");
}

// ── mcpAccounts exports ──────────────────────────────────────────────────────
const mem = () => {
  const d = {};
  return {
    d,
    async get(k) {
      if (k == null) return structuredClone(d);
      const ks = [].concat(k);
      return structuredClone(Object.fromEntries(ks.filter((x) => x in d).map((x) => [x, d[x]])));
    },
    async set(o) { Object.assign(d, structuredClone(o)); },
    async remove(k) { for (const x of [].concat(k)) delete d[x]; },
  };
};
const local = mem(), session = mem();
const COOKIE_A = "_|WARNING:-DO-NOT-SHARE-THIS.--Sharing-this-will-allow-someone-to-log-in-as-you-and-to-steal-your-ROBUX-and-items.|_" + "A1b2".repeat(60);
const COOKIE_B = "_|WARNING:-DO-NOT-SHARE-THIS.--Sharing-this-will-allow-someone-to-log-in-as-you-and-to-steal-your-ROBUX-and-items.|_" + "B0b2".repeat(60);
let live = { name: ".ROBLOSECURITY", value: COOKIE_A, domain: ".roblox.com", path: "/", sameSite: "no_restriction" };
let handler; let refuseA = false; const created = []; const reloaded = [];
const realSet = async (c) => { live = { ...(live || {}), name: c.name, value: c.value, domain: c.domain, path: c.path, sameSite: c.sameSite }; return { ...live }; };
globalThis.chrome = {
  storage: { local, session, onChanged: { addListener() {}, removeListener() {} } },
  runtime: { id: "x", getURL: (p) => "chrome-extension://x" + (p.startsWith("/") ? p : "/" + p), onMessage: { addListener(f) { handler = f; } } },
  cookies: {
    get: async () => live,
    set: async (c) => (refuseA && c.value === COOKIE_A ? null : realSet(c)),
    remove: async () => { live = null; },
  },
  tabs: {
    query: async () => [],
    create: async (o) => { created.push(o); },
    reload: async (id) => { reloaded.push(id); },
    update: async () => {},
    onRemoved: { addListener() {}, removeListener() {} },
  },
  webNavigation: { onCommitted: { addListener() {}, removeListener() {} } },
  windows: { update: async () => {} },
};
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes("/users/authenticated")) {
    const who = live?.value === COOKIE_B ? { id: 20, name: "bob", displayName: "Bob" }
      : live?.value === COOKIE_A ? { id: 5, name: "me", displayName: "Me" } : null;
    return who ? json(who) : json({}, 401);
  }
  if (u.includes("avatar-headshot")) return json({ data: [{ imageUrl: "https://tr.rbxcdn.com/a/150/150/AvatarHeadshot/Png" }] });
  return json({}, 404);
};
local.d["roxtra.settings"] = { "accounts.enabled": true };
const acctsOut = await esbuild.build({ entryPoints: ["src/background/accounts.ts"], bundle: true, format: "esm", write: false });
const mod = await import("data:text/javascript;base64," + Buffer.from(acctsOut.outputFiles[0].text + "\n//mcp-test").toString("base64"));
await new Promise((r) => setTimeout(r, 10));
const mcp = mod.mcpAccounts;
assert.ok(mcp, "mcpAccounts is exported");
const ask = (op, extra = {}) => new Promise((res) => handler(
  { type: "rx-acct", op, ...extra },
  { id: "x", url: "chrome-extension://x/options/accounts.html", frameId: 0 },
  res,
));

let r = await ask("setLock", { pass: "correct horse battery" });
assert.equal(r.ok, true, JSON.stringify(r));
r = await ask("saveCurrent");
assert.equal(r.ok, true, JSON.stringify(r));
const idA = r.account.id;
live = { ...live, value: COOKIE_B };
r = await ask("saveCurrent");
assert.equal(r.ok, true, JSON.stringify(r));
const idB = r.account.id;
assert.notEqual(idA, idB);
r = await ask("patch", { id: idB, label: "Bobby" });
assert.equal(r.ok, true);

// list (redacted accounts, check, check:false)
let list = await mcp.list({ check: true });
assert.equal(list.enabled, true);
assert.equal(list.locked, true);
assert.equal(list.unlocked, true);
assert.equal(list.signedIn, true);
assert.equal(list.current.userId, 20);
assert.equal(list.pendingRecovery, false);
assert.equal(list.max, 12);
assert.equal(list.accounts.length, 2);
assert.equal(JSON.stringify(list.accounts).includes(COOKIE_B), false);
assert.ok(list.accounts.every((a) => !("cookie" in a) && !("enc" in a)));
list = await mcp.list({ check: false });
assert.equal(list.signedIn, false);
assert.equal(list.current, null);

// exportAll with and without cookies
const redacted = await mcp.exportAll({ includeCookies: false });
assert.equal(redacted.count, 2);
assert.equal("cookie" in redacted.accounts[0], false);
const full = await mcp.exportAll();
assert.equal(full.count, 2);
const cookies = full.accounts.map((a) => a.cookie).sort();
assert.deepEqual(cookies, [COOKIE_A, COOKIE_B].sort());

// switchTo by userId (force), by label/name case-insensitive, reloadTabs false by default
let sw = await mcp.switchTo({ userId: 5, force: true });
assert.deepEqual(sw, { userId: 5, name: "me", displayName: "Me", id: idA, reloaded: 0 });
assert.equal(live.value, COOKIE_A);
assert.equal(created.length, 0);
sw = await mcp.switchTo({ name: "bobby", force: true });
assert.deepEqual(sw, { userId: 20, name: "bob", displayName: "Bob", id: idB, reloaded: 0 });
assert.equal(live.value, COOKIE_B);
sw = await mcp.switchTo({ name: "ME" });
assert.equal(sw.userId, 5);
sw = await mcp.switchTo({ id: idB, force: true, reloadTabs: true });
assert.equal(sw.reloaded, 0);
assert.equal(created.length, 1);
assert.equal(reloaded.length, 0);
await assert.rejects(mcp.switchTo({ id: "missing", force: true }), (e) => e.code === "missing");

// saveCurrent delegating
r = await mcp.saveCurrent();
assert.equal(r.action, "updated");
assert.equal(r.account.userId, 20);

// unlock
r = await ask("lockNow");
assert.equal(r.ok, true);
assert.equal((await mcp.list({ check: false })).unlocked, false);
assert.deepEqual(await mcp.unlock("correct horse battery"), { unlocked: true });
assert.equal((await mcp.list({ check: false })).unlocked, true);

// recovery: status reports backup when idle; resolve when idle is a no-op
assert.deepEqual(await mcp.recovery("status"), { recovering: false, unlocked: true, hasBackup: false });
assert.deepEqual(await mcp.recovery("restore"), { resolved: false, recovering: false });

// trigger a stuck recovery: preview swaps to B, then the put-back to A is refused
live = { ...live, value: COOKIE_A };
refuseA = true;
r = await ask("preview", { cookie: COOKIE_B });
assert.equal(r.ok, false);
assert.equal(r.code, "restore");
assert.equal(live.value, COOKIE_B);
list = await mcp.list({ check: false });
assert.equal(list.pendingRecovery, true);
const status = await mcp.recovery("status");
assert.deepEqual(status, { recovering: true, unlocked: true, canRestore: true, signedIn: true });
refuseA = false;
const resolved = await mcp.recovery("restore");
assert.deepEqual(resolved, { resolved: true, action: "restore" });
assert.equal(live.value, COOKIE_A);
assert.equal(local.d["rx.accounts.restore"], undefined);
assert.deepEqual(await mcp.recovery("status"), { recovering: false, unlocked: true, hasBackup: false });

console.log("mcp-roblox ok");
