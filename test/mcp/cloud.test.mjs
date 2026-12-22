// The Open Cloud handler runs against fake responses only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadOld } from "./old.mjs";

globalThis.chrome = { storage: { local: { get: async () => ({}), set: async () => {} } } };
const loadCloud = () => loadOld({ more: 'import * as Cloud from "./features/mcp/groups/cloud/cloud"; export const handleCloudRpc = (op, p, f) => Cloud.run(op, p, f);' });
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });

function makeKeyInfo(id, name, { ownerType = "OWNER_TYPE_USER", ownerId = 100, isEnabled = true, scopes = [], preview = "pre...view", lastAccessedTime = "2026-12-18T00:00:00Z", expirationTime } = {}) {
  return {
    id,
    ownerType,
    ownerId,
    apikeySecretPreview: preview,
    lastAccessedTime,
    cloudAuthBadStatus: [],
    cloudAuthUserConfiguredProperties: {
      name,
      description: `desc-${id}`,
      isEnabled,
      allowedCidrs: ["0.0.0.0/0"],
      scopes,
      ...(expirationTime ? { expirationTime } : {}),
    },
  };
}

// ── apikeys.list ─────────────────────────────────────────────────────────────

// Fails if apikeys.list reverts to GET, drops groupId from the POST body, stops following nextCursor/nextPageCursor, or returns raw blobs by default.
test("apikeys.list uses POST, follows all pages with loop/cap guards, and returns compact summaries by default", async () => {
  const { handleCloudRpc } = await loadCloud();
  const calls = [];
  const f = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body ? JSON.parse(init.body) : undefined });
    const body = JSON.parse(init.body);
    if (body.cursor === "") {
      return json({
        cloudAuthInfo: [
          makeKeyInfo("k1", "Alpha", { ownerType: "OWNER_TYPE_GROUP", ownerId: 55, scopes: [{ scopeType: "group", targetParts: ["*"], operations: ["read", "write"], allowAllOperations: false }] }),
        ],
        nextCursor: "c2",
      });
    }
    if (body.cursor === "c2") {
      return json({
        cloudAuthInfo: [
          makeKeyInfo("k2", "Beta", { ownerType: "OWNER_TYPE_GROUP", ownerId: 55, isEnabled: false }),
          makeKeyInfo("k1", "Alpha", { ownerType: "OWNER_TYPE_GROUP", ownerId: 55 }), // duplicate across page boundary
        ],
        nextPageCursor: "c3",
      });
    }
    return json({
      cloudAuthInfo: [makeKeyInfo("k3", "Gamma", { ownerType: "OWNER_TYPE_GROUP", ownerId: 55 })],
      nextCursor: "",
    });
  };

  const r = await handleCloudRpc("apikeys.list", { groupId: 55 }, f);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(calls.length, 3);
  assert.ok(calls.every((c) => c.method === "POST" && c.url === "https://apis.roblox.com/cloud-authentication/v1/apiKeys"));
  assert.deepEqual(calls.map((c) => [c.body.cursor, c.body.groupId, c.body.limit]), [["", 55, 100], ["c2", 55, 100], ["c3", 55, 100]]);
  assert.equal(r.data.count, 3);
  assert.deepEqual(r.data.keys.map((k) => k.id), ["k1", "k2", "k3"]);
  assert.deepEqual(r.data.keys[0], {
    id: "k1", name: "Alpha", owner: { type: "Group", id: 55 }, enabled: true,
    scopeCount: 1, operationCount: 2, secretPreview: "pre...view", lastUsed: "2026-12-18T00:00:00Z",
  });
  assert.equal("cloudAuthUserConfiguredProperties" in r.data.keys[0], false);

  // maxPages cap reports truncated and filters work cleanly
  const capped = await handleCloudRpc("apikeys.list", { groupId: 55, maxPages: 2, full: true, enabled: false }, f);
  assert.equal(capped.ok, true);
  assert.equal(capped.data.truncated, true);
  assert.equal(capped.data.count, 1);
  assert.equal(capped.data.keys[0].id, "k2");
  assert.ok(capped.data.keys[0].cloudAuthUserConfiguredProperties);
});

// Fails if apikeys.update fails to read-modify-write existing fields, breaks merge vs replace scopes, fails to clear expirationTime, or calls PATCH during dryRun.
test("apikeys.update performs read-modify-write, merges/replaces scopes, clears expiration, and honors dryRun", async () => {
  const { handleCloudRpc } = await loadCloud();
  const reqs = [];
  const existing = makeKeyInfo("k9", "Orig", {
    expirationTime: "2027-01-01T00:00:00Z",
    scopes: [{ scopeType: "group", targetParts: ["*"], operations: ["read"], allowAllOperations: false }],
  });
  const f = async (url, init = {}) => {
    const u = String(url), method = init.method || "GET";
    const body = init.body ? JSON.parse(init.body) : undefined;
    reqs.push({ url: u, method, body });
    if (method === "GET" && u.endsWith("/apiKey/k9")) return json({ cloudAuthInfo: existing });
    if (method === "PATCH" && u.endsWith("/apiKey")) return json({ cloudAuthInfo: { ...existing, cloudAuthUserConfiguredProperties: body.cloudAuthUserConfiguredProperties } });
    return json({}, 404);
  };

  // dryRun does GET only, no PATCH
  const dry = await handleCloudRpc("apikeys.update", {
    apiKeyId: "k9",
    name: "Renamed",
    enabled: false,
    expirationTime: "",
    scopes: [{ scopeType: "group", targetParts: ["*"], operations: ["write"] }],
    dryRun: true,
  }, f);
  assert.equal(dry.ok, true);
  assert.equal(dry.data.dryRun, true);
  assert.equal(reqs.some((x) => x.method === "PATCH"), false);
  const props = dry.data.body.cloudAuthUserConfiguredProperties;
  assert.equal(props.name, "Renamed");
  assert.equal(props.description, "desc-k9");
  assert.equal(props.isEnabled, false);
  assert.equal("expirationTime" in props, false);
  assert.deepEqual(props.scopes[0].operations, ["read", "write"]);

  // live update with replace mode replaces scopes completely
  const live = await handleCloudRpc("apikeys.update", {
    apiKeyId: "k9",
    scopeMode: "replace",
    scopes: [{ scopeType: "asset", targetParts: ["*"], operations: ["write"] }],
    allowedIps: ["1.2.3.4/32"],
  }, f);
  assert.equal(live.ok, true);
  const patch = reqs.find((x) => x.method === "PATCH");
  assert.ok(patch);
  assert.equal(patch.body.cloudAuthId, "k9");
  assert.deepEqual(patch.body.cloudAuthUserConfiguredProperties.allowedCidrs, ["1.2.3.4/32"]);
  assert.deepEqual(patch.body.cloudAuthUserConfiguredProperties.scopes.map((s) => s.scopeType), ["asset"]);
  assert.equal(patch.body.cloudAuthUserConfiguredProperties.expirationTime, "2027-01-01T00:00:00Z");
});

test("apikeys.get and revoke request the specified key only", async () => {
  const { handleCloudRpc } = await loadCloud();
  const reqs = [];
  const f = async (url, init = {}) => {
    const u = String(url), method = init.method || "GET";
    reqs.push({ url: u, method });
    if (method === "GET" && u.endsWith("/apiKey/k1")) return json({ cloudAuthInfo: makeKeyInfo("k1", "Main") });
    if (method === "DELETE" && u.endsWith("/apiKey/k%2F1")) return json({ cloudAuthInfo: makeKeyInfo("k/1", "Gone") });
    return json({}, 404);
  };

  const g = await handleCloudRpc("apikeys.get", { apiKeyId: "k1" }, f);
  assert.equal(g.ok, true);
  assert.equal(g.data.summary.id, "k1");
  assert.ok(g.data.key.cloudAuthUserConfiguredProperties);

  const rev = await handleCloudRpc("apikeys.revoke", { apiKeyId: "k/1" }, f);
  assert.equal(rev.ok, true);
  assert.equal(rev.data.revoked, true);
  assert.ok(reqs.some((r) => r.method === "DELETE" && r.url.endsWith("/apiKey/k%2F1")));
});

test("group key creation keeps explicit scopes and never writes during preview", async () => {
  const { handleCloudRpc } = await loadCloud();
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, method: init.method, body: init.body && JSON.parse(init.body) });
    if (url.endsWith("/scopes?group_id=42")) return json({ scopes: [{ scopeType: "example", operation: "read", groupAllowed: true }] });
    return json({ id: "k1" });
  };
  const scope = { scopeType: "example", targetParts: ["42"], operations: ["read"] };
  const input = { name: "Test", creatorType: "Group", creatorId: 42, scopes: [scope] };
  const dry = await handleCloudRpc("apikeys.create", { ...input, dryRun: true }, f);
  assert.equal(dry.ok, true);
  assert.equal(calls.length, 0);
  assert.equal((await handleCloudRpc("apikeys.create", input, f)).ok, true);
  assert.equal(calls[0].method, "POST");
  assert.ok(calls[0].url.endsWith("/v1/apiKey"));
  assert.equal(calls[0].body.groupId, 42);
  assert.deepEqual(calls[0].body, dry.data.body);
  assert.deepEqual(calls[0].body.cloudAuthUserConfiguredProperties.scopes, [scope]);
  const scopes = await handleCloudRpc("apikeys.scopes", { groupId: 42 }, f);
  assert.equal(scopes.data.operationCount, 1);
});

test("key update leaves existing restrictions intact and stops on an incomplete response", async () => {
  const { handleCloudRpc } = await loadCloud();
  let writes = 0;
  const current = makeKeyInfo("one", "Original");
  const props = current.cloudAuthUserConfiguredProperties;
  props.allowedCidrs = ["10.0.0.10/32"];
  const fetchImpl = async (url, init) => {
    if (init.method !== "GET") writes++;
    return json({ cloudAuthInfo: current });
  };
  const input = { apiKeyId: "one", name: "New" };
  const preview = await handleCloudRpc("apikeys.update", { ...input, dryRun: true }, fetchImpl);
  assert.deepEqual(preview.data.body.cloudAuthUserConfiguredProperties, { ...props, name: "New" });
  const bad = await handleCloudRpc("apikeys.update", { ...input, scopes: [{ scopeType: "x", operations: ["read"] }] }, fetchImpl);
  assert.equal(bad.ok, false);
  delete props.allowedCidrs;
  assert.equal((await handleCloudRpc("apikeys.update", input, fetchImpl)).ok, false);
  assert.equal(writes, 0);
});

// ── universes.list & universes.fromPlace ─────────────────────────────────────

// Fails if universes.list drops private universes, fails PageSize=50->25 retry or develop fallback, or breaks place->universe batch lookup.
test("universes.list retries PageSize 50->25, includes private universes with rootPlaceId, falls back to develop, and resolves places", async () => {
  const { handleCloudRpc } = await loadCloud();
  const seen = [];
  const f = async (url) => {
    const u = String(url);
    seen.push(u);
    if (u.startsWith("https://apis.roblox.com/universes/v1/search")) {
      const sp = new URL(u).searchParams;
      if (sp.get("CreatorTargetId") === "999") return json({}, 404); // trigger develop fallback
      if (sp.get("PageSize") === "50") return json({ message: "page size too large" }, 400);
      const pi = Number(sp.get("PageIndex") || "0");
      if (pi === 0) {
        return json({
          data: [{ id: 11, name: "Pub", rootPlaceId: 110, privacyType: "Public", isArchived: false }],
          totalResults: 2,
          nextResultIndex: 25,
        });
      }
      return json({
        data: [{ id: 12, name: "Priv", rootPlaceId: 120, privacyType: "Private", isArchived: false }],
        totalResults: 2,
        nextResultIndex: null,
      });
    }
    if (u.startsWith("https://develop.roblox.com/v1/groups/999/universes")) {
      return json({ data: [{ id: 21, name: "DevPriv", rootPlaceId: 210, privacyType: "Private", isArchived: false }], nextPageCursor: null });
    }
    if (u.startsWith("https://develop.roblox.com/v1/user/universes")) {
      return json({ data: [{ id: 31, name: "MyPriv", rootPlaceId: 310, privacyType: "Private", isArchived: false }], nextPageCursor: null });
    }
    if (u === "https://apis.roblox.com/universes/v1/places/1818/universe") return json({ universeId: 13058 });
    if (u === "https://apis.roblox.com/universes/v1/places/9999/universe") return json({}, 404);
    return json({}, 404);
  };

  // Group search: 50 -> 400 -> retries 25 -> follows page 1 -> includes private
  const g = await handleCloudRpc("universes.list", { groupId: 50 }, f);
  assert.equal(g.ok, true, JSON.stringify(g));
  assert.equal(g.data.source, "universes.search");
  assert.deepEqual(g.data.universes, [
    { id: 11, name: "Pub", rootPlaceId: 110, privacyType: "Public", isArchived: false },
    { id: 12, name: "Priv", rootPlaceId: 120, privacyType: "Private", isArchived: false },
  ]);

  // Group fallback to develop.roblox.com on 404
  const fb = await handleCloudRpc("universes.list", { groupId: 999 }, f);
  assert.equal(fb.ok, true);
  assert.equal(fb.data.source, "develop");
  assert.equal(fb.data.universes[0].id, 21);

  // Active user uses singular /v1/user/universes directly
  const me = await handleCloudRpc("universes.list", {}, f);
  assert.equal(me.ok, true);
  assert.equal(me.data.source, "develop");
  assert.equal(me.data.universes[0].rootPlaceId, 310);

  // Place -> universe single and batch
  const p1 = await handleCloudRpc("universes.fromPlace", { placeId: 1818 }, f);
  assert.deepEqual(p1, { ok: true, data: { placeId: 1818, universeId: 13058 } });
  const pBatch = await handleCloudRpc("universes.fromPlace", { placeIds: [1818, 9999] }, f);
  assert.equal(pBatch.ok, true);
  assert.deepEqual(pBatch.data.results, [
    { placeId: 1818, ok: true, universeId: 13058 },
    { placeId: 9999, ok: false, status: 404, universeId: null },
  ]);
});

// ── users.* lookups ──────────────────────────────────────────────────────────

test("a failed place lookup cannot leave requests running after the batch returns", async () => {
  const { handleCloudRpc } = await loadCloud();
  let active = 0;
  const batch = await handleCloudRpc("universes.fromPlace", { placeIds: [1, 2, 3] }, async url => {
    if (url.endsWith("/1/universe")) throw new DOMException("Timed out", "TimeoutError");
    active++;
    await new Promise(resolve => setImmediate(resolve));
    active--;
    return json({ universeId: 9 });
  });
  assert.equal(active, 0);
  assert.equal(batch.data.results[0].code, "timeout");
  assert.equal(batch.data.results[2].universeId, 9);
});

test("failed or incomplete reads are not reported as empty lists", async () => {
  const { handleCloudRpc } = await loadCloud();
  const f = async url => url.endsWith("/users/9") ? json({ id: 9 }) : json({}, 403);
  assert.equal((await handleCloudRpc("users.get", { userId: 9, includeGroups: true }, f)).ok, false);
  for (const op of ["apikeys.list", "users.groups", "universes.list"]) {
    const r = await handleCloudRpc(op, { groupId: 9, ...(op === "users.groups" ? { userId: 9 } : {}) }, async () => json({}));
    assert.equal(r.code, "bad_response", op);
  }
});

test("role checks preserve order, isolate missing users, and never fall back to the signed-in user", async () => {
  const { handleCloudRpc } = await loadCloud();
  const calls = [];
  const f = async url => {
    calls.push(url);
    if (url.endsWith("/users/2/groups/roles")) return json({}, 404);
    return json({ data: [7, 9].map(id => ({ group: { id }, role: { rank: 5 } })) });
  };
  const r = await handleCloudRpc("users.groups", { userIds: [3, 2, 3, 4], groupId: 7 }, f);
  assert.deepEqual(r.data.results.map(row => [row.userId, row.count ?? row.code]), [[3, 1], [2, "http_error"], [4, 1]]);
  assert.equal(r.data.results[0].groups[0].groupId, 7);
  assert.deepEqual((await handleCloudRpc("users.groups", { userIds: [] }, f)).data.results, []);
  assert.equal(calls.length, 3);
});

test("users.byNames, users.get, users.groups, and users.groupSearch return compact outputs", async () => {
  const { handleCloudRpc } = await loadCloud();
  const postSizes = [];
  const searchUrls = [];
  const f = async (url, init = {}) => {
    const u = String(url);
    if (u === "https://users.roblox.com/v1/usernames/users") {
      const { usernames } = JSON.parse(init.body);
      postSizes.push(usernames.length);
      return json({
        data: usernames.filter((n) => n !== "MissingUser").map((n, i) => ({ id: i + 1, name: n, displayName: n, requestedUsername: n, hasVerifiedBadge: i === 0 })),
      });
    }
    if (u === "https://users.roblox.com/v1/users/authenticated") return json({ id: 7, name: "Me", displayName: "Me" });
    if (u === "https://users.roblox.com/v1/users/1") return json({ id: 1, name: "Roblox", displayName: "Roblox", isBanned: false, hasVerifiedBadge: true, created: "2006-02-27T00:00:00Z", description: "long text" });
    if (u === "https://groups.roblox.com/v1/users/7/groups/roles") {
      return json({
        data: [
          { group: { id: 10, name: "Owned", memberCount: 5, owner: { userId: 7, username: "Me" } }, role: { id: 101, name: "Owner", rank: 255 } },
          { group: { id: 20, name: "Member", memberCount: 50, owner: { userId: 99, username: "Other" } }, role: { id: 201, name: "Fan", rank: 1 } },
        ],
      });
    }
    if (u.startsWith("https://groups.roblox.com/v1/groups/search")) {
      searchUrls.push(u);
      return json({ keyword: "Redwing", totalResults: 1, nextPageCursor: "nxt", data: [{ id: 777, name: "Redwing Works", memberCount: 12, publicEntryAllowed: false, description: "ignored" }] });
    }
    return json({}, 404);
  };

  const names = [...Array.from({ length: 105 }, (_, i) => `u${i}`), "MissingUser"];
  const byN = await handleCloudRpc("users.byNames", { usernames: names }, f);
  assert.equal(byN.ok, true);
  assert.deepEqual(postSizes, [100, 6]);
  assert.deepEqual(byN.data.notFound, ["MissingUser"]);

  const u1 = await handleCloudRpc("users.get", { userId: 1 }, f);
  assert.equal(u1.ok, true);
  assert.equal("description" in u1.data, false, "compact profile omits long description");
  const me = await handleCloudRpc("users.get", {}, f);
  assert.equal(me.ok, true);
  assert.equal(me.data.authenticated, true);

  const gs = await handleCloudRpc("users.groups", { minRank: 200 }, f);
  assert.equal(gs.ok, true);
  assert.equal(gs.data.count, 1);
  assert.equal(gs.data.groups[0].groupId, 10);

  const search = await handleCloudRpc("users.groupSearch", { keyword: "Redwing", limit: 17 }, f);
  assert.equal(search.ok, true);
  assert.equal(new URL(searchUrls[0]).searchParams.get("limit"), "25", "limit must snap to valid Roblox bucket");
  assert.deepEqual(search.data.groups, [{ id: 777, name: "Redwing Works", memberCount: 12, publicEntryAllowed: false }]);
  assert.equal(search.data.nextCursor, "nxt");
});

// Security report H2. Fails if rawBody can be combined with top-level fields (the dry run would describe those while
// rawBody decides the key), or if a non-object rawBody is silently ignored.
test("apikeys.create: rawBody cannot be mixed with other fields", async () => {
  const { handleCloudRpc } = await loadCloud();
  const sent = [];
  const f = async (url, init = {}) => { sent.push([init.method ?? "GET", String(url)]); return json({ cloudAuthInfo: { id: "k" } }); };
  const raw = { groupId: 7, cloudAuthUserConfiguredProperties: { name: "Broad", isEnabled: true, allowedCidrs: ["0.0.0.0/0"], scopes: [] } };
  for (const p of [{ name: "harmless", rawBody: raw }, { scopes: [], rawBody: raw }, { groupId: 8, rawBody: raw }, { rawBody: raw, savePath: "x.json" }, { rawBody: "not an object", name: "n" }]) {
    const r = await handleCloudRpc("apikeys.create", p, f);
    assert.equal(r.ok, false, JSON.stringify(p)); assert.equal(r.code, "bad_request");
  }
  assert.deepEqual(sent, [], "nothing reached Roblox");
  const dry = await handleCloudRpc("apikeys.create", { rawBody: raw, dryRun: true }, f);
  assert.deepEqual(dry.data.body, raw, "rawBody alone (with dryRun) still works");
});

// ── New ──
test("keys: an owner or an address list that can't be used is refused, never replaced by the signed-in user or by 'from everywhere'", async () => {
  const { handleCloudRpc } = await loadCloud(), sent = [];
  const f = async (url, init = {}) => { sent.push([init.method ?? "GET", String(url)]); return json(String(url).endsWith("/authenticated") ? { id: 7 } : { cloudAuthInfo: [] }); };
  const key = { name: "K", scopes: [] };
  for (const p of [{ groupId: "abc" }, { groupId: 0 }, { creatorType: "Group" }, { creatorType: "group", creatorId: 5 }, { creatorId: 5 }, { groupId: 5, creatorType: "User" }, { groupId: 5, creatorType: "Group", creatorId: 6 },
    { creatorType: "User", creatorId: 8 }, { allowedCidrs: "1.2.3.4/32" }, { allowedIps: [5] }, { enabled: "false" }]) {
    for (const op of ["apikeys.create", ...("allowedCidrs" in p || "allowedIps" in p || "enabled" in p ? [] : ["apikeys.list"])]) {
      const r = await handleCloudRpc(op, { ...key, ...p }, f);
      assert.deepEqual([r.ok, r.code], [false, "bad_request"], `${op} ${JSON.stringify(p)} ${JSON.stringify(r)}`);
    }
  }
  assert.ok(sent.every(([, u]) => u.endsWith("/users/authenticated")), "only who is signed in was asked");
  assert.equal((await handleCloudRpc("apikeys.list", { creatorType: "User", creatorId: 7 }, f)).ok, true, "the signed-in user's own id is fine");
});
