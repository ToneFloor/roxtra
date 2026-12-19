// Developer read tools and change previews (src/background/mcpDev.ts) and group.exile (mcpRoblox.ts) against fake
// Roblox responses only. Synthetic IDs; no network.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as esbuild from "esbuild";

globalThis.chrome = { cookies: { get: async () => ({ value: "fake-login" }) } };
const built = await esbuild.build({ entryPoints: ["src/background/mcpDev.ts"], bundle: true, format: "esm", write: false });
const rbx = await esbuild.build({ entryPoints: ["src/background/mcpRoblox.ts"], bundle: true, format: "esm", write: false });
let n = 0;
const load = (b) => import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text + "\n//" + (++n)).toString("base64"));
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });

/** routes: [regex on "METHOD url", handler(url, body) -> Response]. Records every request. */
function fake(routes) {
  const seen = [];
  const f = async (url, init = {}) => {
    const method = init.method ?? "GET", body = init.body ? JSON.parse(init.body) : undefined;
    seen.push({ method, url: String(url), body });
    for (const [re, h] of routes) if (re.test(`${method} ${url}`)) return h(new URL(url), body);
    throw new Error("unexpected " + method + " " + url);
  };
  return { f, seen };
}

test("my experiences: lists private ones, adds live stats and votes in batched GETs, sorts and caps", async () => {
  const { handleDevRpc } = await load(built);
  const { f, seen } = fake([
    [/develop\.roblox\.com\/v1\/user\/universes/, () => json({ data: [
      { id: 11, name: "Alpha", rootPlaceId: 110, privacyType: "Public" }, { id: 12, name: "Beta", rootPlaceId: 120, privacyType: "Private" },
      { id: 13, name: "Gamma", rootPlaceId: 130, privacyType: "Public" }], nextPageCursor: null })],
    [/games\/votes\?universeIds=11,12,13/, () => json({ data: [{ id: 11, upVotes: 90, downVotes: 10 }, { id: 13, upVotes: 1, downVotes: 3 }] })],
    [/games\?universeIds=11,12,13/, () => json({ data: [
      { id: 11, name: "Alpha", rootPlaceId: 110, playing: 5, visits: 1000, favoritedCount: 40, maxPlayers: 20, genre: "All", updated: "2026-12-01T00:00:00Z" },
      { id: 12, name: "Beta", playing: 50, visits: 10, favoritedCount: 1, updated: "2026-12-10T00:00:00Z" },
      { id: 13, name: "Gamma", playing: 0, visits: 999999, favoritedCount: 7, updated: "2026-11-01T00:00:00Z" }] })],
  ]);
  const r = await handleDevRpc("dev.experiences", { limit: 2 }, f);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.data.experiences.map((x) => x.universeId), [12, 11], "sorted by playing, capped to 2");
  assert.equal(r.data.truncated, true); assert.equal(r.data.total, 3);
  assert.deepEqual(r.data.totals, { playing: 55, visits: 1001009, favorites: 48 });
  const a = r.data.experiences[1];
  assert.deepEqual([a.likeRatio, a.privacyType, a.rootPlaceId, a.favorites], [90, "Public", 110, 40]);
  assert.equal(r.data.experiences[0].likeRatio, null, "no votes -> null, not 0");
  assert.ok(seen.every((s) => s.method === "GET"), "reads only");
  assert.equal(seen.length, 3, "one list + one stats + one votes request for 3 games");
  const byVisits = await handleDevRpc("dev.experiences", { sort: "visits" }, f);
  assert.deepEqual(byVisits.data.experiences.map((x) => x.universeId), [13, 11, 12]);
});

test("group transactions back off on 429 and return partial rows with a cursor", async () => {
  const { handleDevRpc } = await load(built);
  let calls = 0;
  const { f, seen } = fake([[/transaction-records\/v1\/groups\/77\/transactions/, (u) => {
    calls++;
    if (!u.searchParams.get("cursor")) return json({ data: [
      { idHash: "a", transactionType: "Sale", created: "2026-12-17T10:00:00Z", currency: { amount: 100, type: "Robux" }, agent: { name: "Buyer1" }, details: { id: 5, name: "VIP", type: "GamePass", place: { name: "Alpha" } } },
      { idHash: "b", transactionType: "Sale", created: "2026-12-17T11:00:00Z", currency: { amount: 40, type: "Robux" }, agent: { name: "Buyer2" }, details: { id: 6, name: "Coins" }, isPending: true },
    ], nextPageCursor: "c2" });
    return json({ errors: [{ message: "Too many requests" }] }, 429, { "retry-after": "60" });
  }]]);
  const r = await handleDevRpc("dev.groupTransactions", { groupId: 77, pages: 3, limit: 30 }, f);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([r.data.count, r.data.totalRobux, r.data.rateLimited, r.data.nextCursor], [2, 140, true, "c2"]);
  assert.deepEqual(r.data.transactions.map((t) => t.name), ["Coins", "VIP"], "newest first");
  assert.equal(r.data.transactions[0].pending, true);
  assert.match(seen[0].url, /transactionType=Sale&limit=50&sortOrder=Desc/, "limit snaps to an allowed page size");
  assert.ok(calls <= 4, "a long Retry-After is not hammered");
  // first page throttled: an honest error code, not an empty list
  const { f: f2 } = fake([[/transactions/, () => json({}, 429, { "retry-after": "60" })]]);
  const r2 = await handleDevRpc("dev.groupTransactions", { groupId: 77 }, f2);
  assert.deepEqual([r2.ok, r2.code], [false, "rate_limited"]);
  assert.equal((await handleDevRpc("dev.groupTransactions", { groupId: 77, transactionType: "Sale&x=1" }, f2)).code, "bad_request");
});

test("revenue, audit log, badges, places, asset versions and monetization return compact capped rows", async () => {
  const { handleDevRpc } = await load(built);
  const { f, seen } = fake([
    [/economy\.roblox\.com\/v1\/groups\/7\/currency/, () => json({ robux: 1234 })],
    [/revenue\/summary\/week/, () => json({ itemSaleRobux: 500, pendingRobux: 80, groupPayoutRobux: -100, tradeSystemRobux: 0 })],
    [/groups\/7\/audit-log/, () => json({ data: [{ created: "2026-12-17T00:00:00Z", actionType: "ChangeRank", actor: { user: { userId: 3, username: "Mod" }, role: { name: "Admin", rank: 200 } }, description: { TargetId: 9, OldRoleSetName: "A", NewRoleSetName: "B" } }], nextPageCursor: "n1" })],
    [/badges\.roblox\.com\/v1\/universes\/11\/badges/, () => json({ data: [{ id: 21, name: "Win", enabled: true, statistics: { awardedCount: 10, pastDayAwardedCount: 2, winRatePercentage: 0.5 } }], nextPageCursor: null })],
    [/develop\.roblox\.com\/v1\/universes\/11\/places/, () => json({ data: [{ id: 110, universeId: 11, name: "Start", description: "long" }], nextPageCursor: null })],
    [/economy\.roblox\.com\/v2\/assets\/110\/details/, () => json({ Name: "Start", AssetTypeId: 9, Creator: { CreatorType: "Group", CreatorTargetId: 7, Name: "G" }, Sales: 0, IsForSale: false })],
    [/assets\/110\/published-versions\?limit=10/, () => json({ data: [{ assetVersionNumber: 4, created: "2026-12-16T00:00:00Z", creatorType: "User", creatorTargetId: 3 }], nextPageCursor: "v2" })],
    [/game-passes\/v1\/universes\/11\/game-passes/, () => json({ gamePasses: [{ id: 31, productId: 310, name: "VIP", displayName: "VIP", price: 99, isForSale: true }], nextPageToken: "" })],
    [/game-passes\/31\/product-info/, () => json({ Sales: 42, PriceInRobux: 99 })],
    [/developer-products\/v2\/universes\/11\/developerproducts/, () => json({ developerProducts: [{ ProductId: 41, DisplayName: "Coins", PriceInRobux: 25, IsForSale: true }], nextPageCursor: null })],
  ]);
  const rev = await handleDevRpc("dev.groupRevenue", { groupId: 7, period: "week" }, f);
  assert.deepEqual([rev.data.funds, rev.data.pendingRobux, rev.data.totalRobux, rev.data.lines.length], [1234, 80, 400, 2]);
  const audit = await handleDevRpc("dev.auditLog", { groupId: 7, actionType: "ChangeRank", limit: 20 }, f);
  assert.deepEqual(audit.data.entries[0].actor, { userId: 3, username: "Mod", role: "Admin", rank: 200 });
  assert.equal(audit.data.nextCursor, "n1");
  assert.match(seen.find((s) => s.url.includes("audit-log")).url, /actionType=ChangeRank/);
  const badges = await handleDevRpc("dev.badges", { universeId: 11 }, f);
  assert.deepEqual([badges.data.totalAwarded, badges.data.badges[0].pastDayAwarded], [10, 2]);
  const places = await handleDevRpc("dev.places", { universeId: 11 }, f);
  assert.deepEqual(places.data.places, [{ placeId: 110, name: "Start" }], "descriptions dropped");
  const asset = await handleDevRpc("dev.asset", { assetId: 110, versions: "published", limit: 5 }, f);
  assert.deepEqual([asset.data.name, asset.data.creator.id, asset.data.versions[0].version, asset.data.versionsNextCursor], ["Start", 7, 4, "v2"]);
  const money = await handleDevRpc("dev.monetization", { universeId: 11, includeSales: true }, f);
  assert.deepEqual(money.data.gamePasses[0], { id: 31, productId: 310, name: "VIP", price: 99, isForSale: true, created: null, updated: null, sales: 42 });
  assert.deepEqual(money.data.developerProducts[0], { productId: 41, developerProductId: null, name: "Coins", price: 25, isForSale: true });
  assert.ok(seen.every((s) => s.method === "GET"));
  // no permission: a clear code instead of an empty summary
  const { f: denied } = fake([[/economy/, () => json({ errors: [{}] }, 403)]]);
  assert.equal((await handleDevRpc("dev.groupRevenue", { groupId: 7 }, denied)).code, "forbidden");
});

test("user lookup includes banned users; member lookup finds roles per user", async () => {
  const { handleDevRpc } = await load(built);
  const { f, seen } = fake([
    [/POST https:\/\/users\.roblox\.com\/v1\/users$/, () => json({ data: [{ id: 501, name: "GoneUser", displayName: "Gone" }] })],
    [/POST https:\/\/users\.roblox\.com\/v1\/usernames\/users/, (_, b) => json({ data: b.usernames.filter((x) => x !== "nobody").map((x, i) => ({ id: 600 + i, name: x, requestedUsername: x, displayName: x })) })],
    [/GET https:\/\/users\.roblox\.com\/v1\/users\/501/, () => json({ id: 501, isBanned: true, created: "2010-01-01T00:00:00Z" })],
    [/GET https:\/\/users\.roblox\.com\/v1\/users\/60\d/, () => json({ isBanned: false, created: "2020-01-01T00:00:00Z" })],
    [/groups\.roblox\.com\/v1\/users\/600\/groups\/roles/, () => json({ data: [{ group: { id: 7 }, role: { id: 9, name: "Mod", rank: 50 } }] })],
    [/groups\.roblox\.com\/v1\/users\/(501|601)\/groups\/roles/, () => json({ data: [{ group: { id: 8 }, role: { id: 1, name: "Member", rank: 1 } }] })],
    [/groups\/7\/roles$/, () => json({ roles: [{ id: 9, name: "Mod", rank: 50, memberCount: 4 }] })],
  ]);
  const u = await handleDevRpc("dev.userLookup", { userIds: [501, 502], usernames: ["alice", "nobody"] }, f);
  assert.equal(u.ok, true, JSON.stringify(u));
  assert.deepEqual(u.data.notFound, [502, "nobody"]);
  assert.equal(u.data.users.find((x) => x.id === 501).isBanned, true);
  for (const s of seen.filter((x) => x.method === "POST")) assert.equal(s.body.excludeBannedUsers, false, "banned users included");
  const m = await handleDevRpc("dev.memberLookup", { groupId: 7, usernames: ["alice", "bob"], userIds: [501], includeRoles: true }, f);
  assert.deepEqual(m.data.users.map((x) => [x.userId, x.member, x.rank ?? null]), [[600, true, 50], [601, false, null], [501, false, null]]);
  assert.deepEqual(m.data.roles, [{ id: 9, name: "Mod", rank: 50, memberCount: 4 }]);
});

test("previews read current values and never write", async () => {
  const { previewAction } = await load(built);
  const { f, seen } = fake([
    [/groups\/7\/roles$/, () => json({ roles: [{ id: 9, name: "Old", rank: 10, description: "d" }, { id: 12, name: "Target", rank: 20 }] })],
    [/groups\/7\/roles\/9\/permissions/, () => json({ permissions: { groupMembershipPermissions: { changeRank: false, inviteMembers: true } } })],
    [/users\/3\/groups\/roles/, () => json({ data: [{ group: { id: 7 }, role: { name: "Old", rank: 10 } }] })],
    [/cloud-authentication\/v1\/apiKey\/k1/, () => json({ cloudAuthInfo: { id: "k1", cloudAuthUserConfiguredProperties: { name: "CI", description: "", isEnabled: true, allowedCidrs: ["0.0.0.0/0"], scopes: [] } } })],
  ]);
  let p = await previewAction("group.updateRole", { groupId: 7, roleId: 9, name: "New", rank: 15 }, f);
  assert.deepEqual(p.changes, [{ field: "name", from: "Old", to: "New" }, { field: "rank", from: 10, to: 15 }]);
  assert.match(p.target, /Old \(rank 10, id 9\)/); assert.ok(p.undo);
  p = await previewAction("group.setRolePermissions", { groupId: 7, roleId: 9, permissions: { changeRank: true, inviteMembers: true } }, f);
  assert.deepEqual(p.changes, [{ field: "changeRank", from: false, to: true }], "unchanged permissions are left out");
  p = await previewAction("group.setMemberRole", { groupId: 7, roleId: 12, userId: 3 }, f);
  assert.deepEqual(p.changes, [{ field: "user 3", from: "Old (rank 10)", to: "Target (rank 20, id 12)" }]);
  p = await previewAction("group.exile", { groupId: 7, userId: 3 }, f);
  assert.deepEqual(p.changes[0].to, "removed");
  p = await previewAction("apikeys.update", { apiKeyId: "k1", enabled: false, name: "CI2" }, f);
  assert.deepEqual(p.changes.map((c) => [c.field, c.from, c.to]), [["name", "CI", "CI2"], ["isEnabled", true, false]]);
  p = await previewAction("roblox.fetch", { url: "https://groups.roblox.com/v1/groups/7/users/3?x=1", method: "DELETE" }, f);
  assert.equal(p.request, "DELETE groups.roblox.com/v1/groups/7/users/3?x=1", "query string shown (security report M4)");
  assert.ok(seen.every((s) => s.method === "GET"), "previews only read");
  // a preview whose reads fail still describes the action
  const broken = async () => { throw new Error("offline"); };
  p = await previewAction("group.updateRole", { groupId: 7, roleId: 9, name: "X" }, broken);
  assert.deepEqual(p.changes, [{ field: "name", from: "unknown", to: "X" }]);
});

test("group.exile sends one DELETE and reports challenges", async () => {
  const { handleRobloxRpc } = await load(rbx);
  const { f, seen } = fake([[/DELETE https:\/\/groups\.roblox\.com\/v1\/groups\/7\/users\/3/, () => json({})]]);
  const r = await handleRobloxRpc("group.exile", { groupId: 7, userId: 3 }, f);
  assert.deepEqual(r, { ok: true, data: { groupId: 7, userId: 3, exiled: true } });
  assert.equal(seen.length, 1);
  assert.equal((await handleRobloxRpc("group.exile", { groupId: 7 }, f)).code, "bad_request");
});

// ── Security report 2026-12-19: approval previews must show what will really run ──

// H2. Fails if the preview is drawn from top-level fields while rawBody decides the key, or if owner, targetParts,
// allowAllOperations, CIDRs, expiry or enabled are missing from it.
test("apikeys.create preview comes from the handler's own dry run and shows every setting", async () => {
  const { previewAction } = await load(built);
  const { f, seen } = fake([[/users\.roblox\.com\/v1\/users\/authenticated/, () => json({ id: 222, name: "tester" })]]);
  // the report's input: harmless top-level fields beside a broad community rawBody -> refused, nothing created
  let p = await previewAction("apikeys.create", { name: "read only", scopes: [{ scopeType: "universe-datastores.objects", targetParts: ["1"], operations: ["read"] }],
    rawBody: { groupId: 7, cloudAuthUserConfiguredProperties: { name: "x", isEnabled: true, allowedCidrs: ["0.0.0.0/0"], scopes: [{ scopeType: "group", targetParts: ["*"], operations: ["write"], allowAllOperations: true }] } } }, f);
  assert.match(p.title, /invalid/); assert.match(p.notes.join(" "), /rawBody cannot be combined/);
  // rawBody alone: owner, every scope field and the other settings come from the body that is sent
  p = await previewAction("apikeys.create", { rawBody: { groupId: 7, cloudAuthUserConfiguredProperties: { name: "Broad", isEnabled: false, expirationTime: "2027-01-01T00:00:00Z",
    allowedCidrs: ["10.0.0.0/8"], scopes: [{ scopeType: "group", targetParts: ["*"], operations: ["write"], allowAllOperations: true }] } } }, f);
  const row = (k) => p.changes.find((c) => c.field === k)?.to;
  assert.match(p.target, /community \(group\) 7/); assert.match(row("owner"), /group\) 7/);
  assert.deepEqual([row("name"), row("enabled"), row("expires")], ["Broad", false, "2027-01-01T00:00:00Z"]);
  assert.match(row("allowed IPs (CIDRs)"), /10\.0\.0\.0\/8/);
  assert.match(row("scope 1"), /targets: \[\s*"\*"\s*\]/); assert.match(row("scope 1"), /allowAllOperations: true/);
  assert.match(p.notes.join(" "), /Broad key/); assert.match(p.notes.join(" "), /belongs to the community/);
  assert.equal(row("secret goes to"), "the AI chat");
  // fields form, user-owned, savePath shown (display only) and not sent to the dry run
  p = await previewAction("apikeys.create", { name: "CI", scopes: [{ scopeType: "universe-places", targetParts: ["5"], operations: ["write"] }], savePath: "C:/keys/ci.json" }, f);
  assert.match(p.target, /your signed-in account \(user 222/);
  assert.deepEqual([row("enabled"), row("expires"), row("allowed IPs (CIDRs)")], [true, "never", '[\n "0.0.0.0/0"\n]']);
  assert.match(row("secret goes to"), /C:\/keys\/ci\.json/);
  assert.ok(seen.every((s) => s.method === "GET"), "previews only read");
});

// M3. Fails if the preview names a different account than the switch picks, or hides force / reloadTabs.
test("accounts.switch preview names the resolved account and shows force and reloadTabs", async () => {
  const { previewAction } = await load(built);
  const asked = [];
  const ctx = { resolveAccount: async (sel) => { asked.push(sel); return sel.id === "acc-b" ? { id: "acc-b", userId: 333, name: "bee", label: "Alt" } : null; } };
  let p = await previewAction("accounts.switch", { id: "acc-b", force: true, reloadTabs: true }, fetch, ctx);
  assert.deepEqual(asked, [{ id: "acc-b" }]);
  assert.match(p.target, /bee \("Alt"\), user 333/);
  assert.deepEqual(p.changes.map((c) => [c.field, c.to]), [["selected by", 'id = acc-b'], ["force", true], ["reload Roblox tabs", true]]);
  assert.match(p.notes.join(" "), /force: skips/);
  p = await previewAction("accounts.switch", { userId: 111, id: "acc-b" }, fetch, ctx);
  assert.match(p.notes.join(" "), /refuse/, "two selectors are flagged");
  assert.equal(asked.length, 1, "nothing is resolved for an ambiguous call");
  p = await previewAction("accounts.switch", { userId: 999 }, fetch, ctx);
  assert.match(p.notes.join(" "), /No saved account matches/);
});

// M4. Fails if a batch step, a request body, the query string or caller headers are cut or left out, or a $ref step
// shows only the reference.
test("batch and request previews show everything and resolve references from read steps", async () => {
  const { previewAction } = await load(built);
  const { f, seen } = fake([[/groups\/7\/users\?/, () => json({ data: [{ user: { userId: 41 }, role: { rank: 1 } }, { user: { userId: 42 }, role: { rank: 1 } }], nextPageCursor: null })]]);
  const pad = "x".repeat(400);
  const p = await previewAction("batch", { steps: [
    { tool: "roxtra_group_members", params: { groupId: 7, all: true, compact: true } },
    { op: "group.setMemberRole", params: { groupId: 7, note: pad, roleId: 5, userIds: { $ref: "steps.0.data.userIds" } } },
    { op: "group.setRolePermissions", params: { groupId: 7, roleId: 6, padding: pad, grantAll: true } },
    { op: "group.exile", params: { groupId: 7, userId: { $ref: "steps.1.data.userId" } } },
  ] }, f);
  assert.equal(p.changes.length, 4);
  assert.match(p.changes[1].to, /"resolvesNowTo": \[\s*41,\s*42\s*\]/, "reference resolved from the read step");
  assert.match(p.changes[2].to, /"grantAll": true/, "a field after 400 characters is still shown");
  assert.match(p.changes[3].to, /known only at run time/, "references to writes say so");
  assert.ok(seen.every((s) => s.method === "GET"), "only the read step ran");
  const body = { note: pad, roleId: 9 };
  const r = await previewAction("roblox.fetch", { url: "https://groups.roblox.com/v1/groups/7/users/3?keep=1", method: "PATCH", body, headers: { "x-extra": "1" } }, f);
  const row = (k) => r.changes.find((c) => c.field === k)?.to;
  assert.equal(r.target, "groups.roblox.com/v1/groups/7/users/3?keep=1");
  assert.match(row("body"), /"roleId": 9/); assert.match(row("headers from the chat"), /x-extra/);
});
