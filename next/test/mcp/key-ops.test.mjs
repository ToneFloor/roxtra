// Part C node side (scripts/oc/ops.mjs, scripts/tools/ops.mjs): every Open Cloud key action's method, URL and body,
// dryRun, the recovery copy, routing of cookie actions to the worker, the sealed box for secrets. Fake fetch; no network.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import nacl from "tweetnacl";
import { blake2b, KEY, opsRun, seal } from "../../src/features/mcp/helper/oc/ops.mjs";
import { DEFS } from "../../src/features/mcp/helper/tools/ops.mjs";

const dir = mkdtempSync(join(tmpdir(), "rx-ops-"));
after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
const keysFile = join(dir, "keys.json");
process.umask(0o077); // a keys file that others can read is refused
writeFileSync(keysFile, JSON.stringify({ keys: [
  { cloudAuthInfo: { id: "k1", scopes: [{ scopeType: "universe.user-restriction", targetParts: ["1"], operations: ["read"] }] }, apikeySecret: "SECRET-K1" },
] }));
const json = (data, status = 200, headers = {}) => new Response(data === undefined ? null : JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });
const OC = "https://apis.roblox.com";

/** Runs one action with apiKeyId k1; returns the result and every request sent. reply(url, method) may return a Response. */
async function run(tool, args, reply = () => undefined) {
  const sent = [];
  const fetch = async (url, init) => {
    sent.push({ url, method: init.method, body: init.body === undefined ? undefined : JSON.parse(init.body), headers: init.headers });
    return reply(url, init.method) ?? json({ ok: 1 });
  };
  const r = await opsRun(tool)({ apiKeyId: "k1", ...args }, { fetch, keysFile, bridge: async () => { throw new Error("no bridge"); } });
  return { r, sent };
}
const one = async (tool, args, method, url, body) => {
  const { r, sent } = await run(tool, args);
  assert.equal(r.ok, true, `${tool}.${args.action}: ${JSON.stringify(r)}`);
  assert.equal(sent.length, 1, `${tool}.${args.action} sends one request`);
  assert.equal(sent[0].method, method, `${tool}.${args.action} method`);
  assert.equal(sent[0].url, url, `${tool}.${args.action} url`);
  if (body !== undefined) assert.deepEqual(sent[0].body, body, `${tool}.${args.action} body`);
  assert.equal(sent[0].headers["x-api-key"], "SECRET-K1");
  assert.ok(!JSON.stringify(r).includes("SECRET-K1"), "the key secret never comes back");
  return r;
};

test("datastores: every action's endpoint, method and body", async () => {
  const u = { universeId: 1 }, e = { ...u, datastore: "Coins", entryKey: "Player_1" };
  const DS = `${OC}/datastores/v1/universes/1/standard-datastores/datastore/entries`, ODS = `${OC}/ordered-data-stores/v1/universes/1/orderedDataStores/Top/scopes/global/entries`;
  await one("datastores", { action: "stores", ...u, limit: 5 }, "GET", `${OC}/cloud/v2/universes/1/data-stores?maxPageSize=5`);
  await one("datastores", { action: "undelete", ...u, datastore: "Old Coins" }, "POST", `${OC}/cloud/v2/universes/1/data-stores/Old%20Coins:undelete`, {});
  await one("datastores", { action: "snapshot", ...u }, "POST", `${OC}/cloud/v2/universes/1/data-stores:snapshot`, {});
  await one("datastores", { action: "keys", ...u, datastore: "Coins", prefix: "P" }, "GET", `${DS}?datastoreName=Coins&prefix=P`);
  await one("datastores", { action: "versions", ...e, limit: 3 }, "GET", `${DS}/entry/versions?datastoreName=Coins&entryKey=Player_1&limit=3`);
  await one("datastores", { action: "version", ...e, versionId: "v1" }, "GET", `${DS}/entry/versions/version?datastoreName=Coins&entryKey=Player_1&versionId=v1`);
  await one("datastores", { action: "increment", ...e, amount: -3 }, "POST", `${DS}/entry/increment?datastoreName=Coins&entryKey=Player_1&incrementBy=-3`);
  await one("datastores", { action: "ordered_list", ...u, datastore: "Top", limit: 10, orderBy: "desc" }, "GET", `${ODS}?max_page_size=10&order_by=desc`);
  await one("datastores", { action: "ordered_get", ...u, datastore: "Top", entryKey: "Player_1" }, "GET", `${ODS}/Player_1`);
  await one("datastores", { action: "ordered_increment", ...u, datastore: "Top", entryKey: "Player_1", amount: 2 }, "POST", `${ODS}/Player_1:increment`, { amount: 2 });

  // get returns the value and the roblox-entry-* metadata headers
  const g = await run("datastores", { action: "get", ...e }, () => json({ coins: 4 }, 200, { "roblox-entry-version": "v9" }));
  assert.equal(g.sent[0].url, `${DS}/entry?datastoreName=Coins&entryKey=Player_1`);
  assert.deepEqual([g.r.data, g.r.entry], [{ coins: 4 }, { "roblox-entry-version": "v9" }]);

  // deleted keeps only deleted stores
  const d = await run("datastores", { action: "deleted", ...u }, () => json({ dataStores: [{ id: "a", state: "ACTIVE" }, { id: "b", state: "DELETED" }] }));
  assert.equal(d.sent[0].url, `${OC}/cloud/v2/universes/1/data-stores?showDeleted=true`);
  assert.deepEqual(d.r.data.dataStores, [{ id: "b", state: "DELETED" }]);
});

test("datastores: set, delete and ordered_set read the previous value first (the recovery copy)", async () => {
  const e = { universeId: 1, datastore: "Coins", entryKey: "Player_1" }, DS = `${OC}/datastores/v1/universes/1/standard-datastores/datastore/entries`;
  const s = await run("datastores", { action: "set", ...e, value: { coins: 5 }, matchVersion: "v9", userIds: [2] },
    (url, m) => m === "GET" ? json({ coins: 4 }, 200, { "roblox-entry-version": "v9" }) : json({ version: "v10" }));
  assert.deepEqual(s.sent.map((x) => x.method), ["GET", "POST"]);
  assert.equal(s.sent[1].url, `${DS}/entry?datastoreName=Coins&entryKey=Player_1&matchVersion=v9`);
  assert.deepEqual(s.sent[1].body, { coins: 5 });
  assert.equal(s.sent[1].headers["content-md5"], createHash("md5").update('{"coins":5}').digest("base64"));
  assert.equal(s.sent[1].headers["roblox-entry-userids"], "[2]");
  assert.deepEqual([s.r.previous.data, s.r.data], [{ coins: 4 }, { version: "v10" }]);

  const d = await run("datastores", { action: "delete", ...e }, (url, m) => m === "GET" ? json({ error: "NOT_FOUND" }, 404) : json(undefined, 204));
  assert.deepEqual(d.sent.map((x) => x.method), ["GET", "DELETE"]);
  assert.equal(d.sent[1].url, `${DS}/entry?datastoreName=Coins&entryKey=Player_1`);
  assert.equal(d.r.previous, null, "a missing entry has no previous value");

  const o = await run("datastores", { action: "ordered_set", universeId: 1, datastore: "Top", entryKey: "P", value: 7 }, (url, m) => m === "GET" ? json({ value: 3 }) : json({ value: 7 }));
  assert.equal(o.sent[1].method, "PATCH");
  assert.equal(o.sent[1].url, `${OC}/ordered-data-stores/v1/universes/1/orderedDataStores/Top/scopes/global/entries/P?allow_missing=true`);
  assert.deepEqual([o.sent[1].body, o.r.previous.data], [{ value: 7 }, { value: 3 }]);

  // A failing recovery read stops the write.
  const f = await run("datastores", { action: "set", ...e, value: 1 }, () => json({ error: "x" }, 500));
  assert.equal(f.r.ok, false);
  assert.ok(f.sent.every((x) => x.method === "GET"), "nothing written when the previous value cannot be read");
});

test("memorystore: every action's endpoint, method and body", async () => {
  const M = `${OC}/cloud/v2/universes/1/memory-store`, m = { universeId: 1, name: "Lobby" }, i = { ...m, itemId: "host" };
  await one("memorystore", { action: "sorted_list", ...m, limit: 2 }, "GET", `${M}/sorted-maps/Lobby/items?maxPageSize=2`);
  await one("memorystore", { action: "sorted_get", ...i }, "GET", `${M}/sorted-maps/Lobby/items/host`);
  await one("memorystore", { action: "sorted_set", ...i, value: "x", ttlSeconds: 60, sortKey: 3 }, "POST", `${M}/sorted-maps/Lobby/items?id=host`, { value: "x", ttl: "60s", numericSortKey: 3 });
  await one("memorystore", { action: "sorted_update", ...i, value: "y", sortKey: "a", allowMissing: true }, "PATCH", `${M}/sorted-maps/Lobby/items/host?allowMissing=true`, { value: "y", stringSortKey: "a" });
  await one("memorystore", { action: "sorted_delete", ...i }, "DELETE", `${M}/sorted-maps/Lobby/items/host`);
  await one("memorystore", { action: "queue_add", ...m, value: { a: 1 }, ttlSeconds: 30, priority: 2 }, "POST", `${M}/queues/Lobby/items`, { data: { a: 1 }, ttl: "30s", priority: 2 });
  await one("memorystore", { action: "queue_read", ...m, limit: 5, invisibilitySeconds: 10 }, "GET", `${M}/queues/Lobby/items:read?count=5&invisibilityWindow=10s`);
  await one("memorystore", { action: "queue_discard", ...m, readId: "r1" }, "POST", `${M}/queues/Lobby/items:discard`, { readId: "r1" });
  await one("memorystore", { action: "hash_list", ...m }, "GET", `${M}/hash-maps/Lobby/items`);
  await one("memorystore", { action: "hash_get", ...i }, "GET", `${M}/hash-maps/Lobby/items/host`);
  await one("memorystore", { action: "hash_set", ...i, value: 1 }, "POST", `${M}/hash-maps/Lobby/items?id=host`, { value: 1 });
  await one("memorystore", { action: "hash_update", ...i, value: 2 }, "PATCH", `${M}/hash-maps/Lobby/items/host`, { value: 2 });
  await one("memorystore", { action: "hash_delete", ...i }, "DELETE", `${M}/hash-maps/Lobby/items/host`);
  await one("memorystore", { action: "flush", universeId: 1 }, "POST", `${M}:flush`);
});

test("servers (key part), luau, bans, analytics (key part): endpoints, methods and bodies", async () => {
  const GR = `${OC}/game-runtime/v1/universes/1/places/2`, s = { universeId: 1, placeId: 2 };
  await one("servers", { action: "restart_all", universeId: 1, placeIds: [2], closeAllVersions: true, bleedOffMinutes: 5 }, "POST", `${OC}/cloud/v2/universes/1:restartServers`,
    { placeIds: [2], closeAllVersions: true, bleedOffServers: true, bleedOffDurationMinutes: 5 });
  await one("servers", { action: "test_start", ...s }, "POST", `${GR}/game-servers`, { serverType: "TEAM_TEST" });
  await one("servers", { action: "test_start", ...s, placeVersion: 3, serverType: "TEAM_CREATE" }, "POST", `${GR}/versions/3/game-servers`, { serverType: "TEAM_CREATE" });
  await one("servers", { action: "test_get", ...s, jobId: "job-1" }, "GET", `${GR}/game-servers/job-1`);
  await one("servers", { action: "test_stop", ...s, jobId: "job-1" }, "DELETE", `${GR}/game-servers/job-1`);
  await one("servers", { action: "run_on_server", ...s, jobId: "job-1", script: "print(1)", timeoutSeconds: 30 }, "POST", `${GR}/game-servers/job-1/tasks`, { script: "print(1)", timeoutSeconds: 30 });
  await one("servers", { action: "server_task", ...s, jobId: "job-1", taskId: "t1", logs: true }, "GET", `${GR}/game-servers/job-1/tasks/t1/logs`);
  await one("servers", { action: "publish_message", universeId: 1, topic: "news", message: "hi" }, "POST", `${OC}/cloud/v2/universes/1:publishMessage`, { topic: "news", message: "hi" });

  const T = "universes/1/places/2/versions/3/luau-execution-sessions/s1/tasks/t1";
  await one("luau", { action: "run", ...s, placeVersion: 3, script: "return 1+1", timeoutSeconds: 60 }, "POST", `${OC}/cloud/v2/universes/1/places/2/versions/3/luau-execution-session-tasks`, { script: "return 1+1", timeout: "60s" });
  await one("luau", { action: "task", taskPath: T }, "GET", `${OC}/cloud/v2/${T}`);
  await one("luau", { action: "logs", taskPath: T, limit: 50 }, "GET", `${OC}/cloud/v2/${T}/logs?maxPageSize=50`);
  const bad = await run("luau", { action: "task", taskPath: "../../apikeys" });
  assert.deepEqual([bad.r.code, bad.sent.length], ["bad_params", 0]);

  const UR = `${OC}/cloud/v2/universes/1/user-restrictions`;
  await one("bans", { action: "list", universeId: 1, placeId: 2 }, "GET", `${OC}/cloud/v2/universes/1/places/2/user-restrictions`);
  await one("bans", { action: "get", universeId: 1, userId: 5 }, "GET", `${UR}/5`);
  await one("bans", { action: "logs", universeId: 1, filter: "user == 'users/5'" }, "GET", `${UR}:listLogs?filter=user+%3D%3D+%27users%2F5%27`);
  await one("bans", { action: "set", universeId: 1, userId: 5, durationSeconds: 3600, displayReason: "Exploiting", privateReason: "speed", excludeAltAccounts: true }, "PATCH",
    `${UR}/5?updateMask=gameJoinRestriction`, { gameJoinRestriction: { active: true, duration: "3600s", privateReason: "speed", displayReason: "Exploiting", excludeAltAccounts: true } });
  await one("bans", { action: "clear", universeId: 1, userId: 5 }, "PATCH", `${UR}/5?updateMask=gameJoinRestriction`, { gameJoinRestriction: { active: false } });

  const AQ = `${OC}/analytics-query-api/v1/universes/1`, q = { metric: "DailyActiveUsers", granularity: "OneDay" };
  await one("analytics", { action: "query", universeId: 1, body: q }, "POST", `${AQ}/metrics`, q);
  await one("analytics", { action: "dimension_values", universeId: 1, body: q }, "POST", `${AQ}/dimension-values`, q);
  await one("analytics", { action: "result", universeId: 1, operationId: "op1" }, "GET", `${AQ}/operations/metrics/op1`);
  await one("analytics", { action: "result", universeId: 1, operationId: "op1", kind: "dimension-values" }, "GET", `${AQ}/operations/dimension-values/op1`);
  await one("analytics", { action: "benchmarks", universeId: 1, body: q }, "POST", `${OC}/analytics-benchmark/v1/universes/1/benchmarks`, q);
});

test("dryRun: one write per key tool returns method, URL and body and sends nothing", async () => {
  const cases = [
    ["datastores", { action: "set", universeId: 1, datastore: "Coins", entryKey: "P", value: 5 }, "POST"],
    ["memorystore", { action: "flush", universeId: 1 }, "POST"],
    ["servers", { action: "restart_all", universeId: 1 }, "POST"],
    ["luau", { action: "run", universeId: 1, placeId: 2, script: "return 1" }, "POST"],
    ["bans", { action: "set", universeId: 1, userId: 5, displayReason: "x", privateReason: "y" }, "PATCH"],
    ["secrets", { action: "create", universeId: 1, secretId: "discord", value: "TOP-SECRET-VALUE", domain: "*" }, "POST"],
  ];
  for (const [tool, args, method] of cases) {
    const { r, sent } = await run(tool, { ...args, dryRun: true });
    assert.equal(sent.length, 0, `${tool} dryRun sends nothing`);
    assert.deepEqual([r.ok, r.dryRun, r.method], [true, true, method], tool);
    assert.match(r.url, /^https:\/\/apis\.roblox\.com\//);
    assert.ok(!JSON.stringify(r).includes("TOP-SECRET-VALUE"), "a secret value never appears in a dry run");
  }
});

test("keys: picked by scope when no apiKeyId; a missing scope names the exact fix; cookie actions go to the worker", async () => {
  const sent = [];
  const fetch = async (url) => { sent.push(url); return json({}); };
  const ok = await opsRun("bans")({ action: "get", universeId: 1, userId: 5 }, { fetch, keysFile });
  assert.equal(ok.ok, true, "k1 has universe.user-restriction:read on universe 1");
  const no = await opsRun("bans")({ action: "set", universeId: 1, userId: 5, displayReason: "x", privateReason: "y" }, { fetch, keysFile });
  assert.equal(no.code, "no_key");
  assert.match(no.error, /universe\.user-restriction:write on 1/);
  assert.match(no.error, /roxtra_apikey_update/);
  const denied = await opsRun("bans")({ apiKeyId: "k1", action: "clear", universeId: 1, userId: 5 }, { fetch: async () => json({ message: "no" }, 403), keysFile });
  assert.equal(denied.code, "missing_scope");
  assert.match(denied.error, /"scopeType":"universe\.user-restriction","targetParts":\["1"\],"operations":\["write"\]/);

  const calls = [];
  const bridge = async (op, p) => { calls.push([op, p]); return { servers: [] }; };
  assert.deepEqual(await opsRun("servers")({ action: "list_public", placeId: 9 }, { bridge }), { servers: [] });
  assert.deepEqual(calls, [["ops.servers", { action: "list_public", placeId: 9 }]]);
  const failed = await opsRun("ads")({ action: "campaigns" }, { bridge: async () => { throw Object.assign(new Error("Roblox answered 500."), { code: "http_error" }); } });
  assert.deepEqual([failed.ok, failed.code], [false, "http_error"]);
  assert.equal(sent.length, 1, "the refused calls sent nothing");
});

test("BLAKE2b matches RFC 7693 and Python's hashlib (24-byte nonce size, multi-block)", () => {
  assert.equal(blake2b(Buffer.from("abc")).toString("hex"),
    "ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d17d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923");
  assert.equal(blake2b(Buffer.from("abc"), 24).toString("hex"), "56a17e38cc371a46b12c32f18e0c61de2a84e9c2555b114e");
  assert.equal(blake2b(Buffer.from(Array.from({ length: 64 }, (_, i) => i)), 24).toString("hex"), "aa054507b4916837a6d2b35b1ce7c525facdb7868ed55a8a");
  assert.equal(blake2b(Buffer.from(Array.from({ length: 300 }, (_, i) => i % 251)), 24).toString("hex"), "fdddba3306d69e1243d7b6aac355ba0d0eeea4f7459bca6c");
  assert.equal(blake2b(Buffer.alloc(0), 24).toString("hex"), "ab3b5331a7135ed50d0f182d026e60abdb3646fd51bcf8a3");
  for (const n of [0, 127, 128, 129, 256, 1000]) {
    const b = Buffer.alloc(n, 0x5a);
    assert.equal(blake2b(b).toString("hex"), createHash("blake2b512").update(b).digest("hex"), `length ${n}`);
  }
});

test("secrets: sealed box opens with the recipient key; list, update and delete; no value or secret ever returned", async () => {
  const kp = nacl.box.keyPair(), pkB64 = Buffer.from(kp.publicKey).toString("base64");
  const open = (b64) => {
    const c = Buffer.from(b64, "base64"), eph = c.subarray(0, 32);
    const m = nacl.box.open(c.subarray(32), blake2b(Buffer.concat([eph, Buffer.from(kp.publicKey)]), 24), eph, kp.secretKey);
    return m && Buffer.from(m).toString("utf8");
  };
  assert.equal(open(await seal("hello", pkB64)), "hello");
  const a = await seal("hello", pkB64), b = await seal("hello", pkB64);
  assert.notEqual(a, b, "a fresh ephemeral key each time");
  await assert.rejects(seal("x", "AAAA"), (e) => e.code === "bad_public_key");

  const S = `${OC}/cloud/v2/universes/1/secrets`, value = "MY-API-TOKEN-123";
  const reply = (url) => url.endsWith("/public-key") ? json({ id: "", secret: pkB64, key_id: "kid-7" }) : json({ id: "discord", secret: "ENCRYPTED-ECHO", domain: "*" });
  const c = await run("secrets", { action: "create", universeId: 1, secretId: "discord", value, domain: "*" }, reply);
  assert.deepEqual(c.sent.map((x) => [x.method, x.url]), [["GET", `${S}/public-key`], ["POST", S]]);
  assert.deepEqual([c.sent[1].body.id, c.sent[1].body.key_id, c.sent[1].body.domain], ["discord", "kid-7", "*"]);
  assert.equal(open(c.sent[1].body.secret), value);
  assert.ok(!JSON.stringify(c.r).includes(value) && !JSON.stringify(c.r).includes("ENCRYPTED-ECHO"), "no secret in the result");

  const up = await run("secrets", { action: "update", universeId: 1, secretId: "discord", value }, reply);
  assert.deepEqual([up.sent[1].method, up.sent[1].url, up.sent[1].body.key_id], ["PATCH", `${S}/discord`, "kid-7"]);
  assert.equal(open(up.sent[1].body.secret), value);

  const l = await run("secrets", { action: "list", universeId: 1, limit: 10 }, () => json({ secrets: [{ id: "a", secret: "zzz", domain: "*" }] }));
  assert.equal(l.sent[0].url, `${S}?limit=10`);
  assert.deepEqual(l.r.data, { secrets: [{ id: "a", domain: "*" }] });
  const pk = await run("secrets", { action: "public_key", universeId: 1 }, reply);
  assert.deepEqual(pk.r.data, { keyId: "kid-7", publicKey: pkB64 });
  await one("secrets", { action: "delete", universeId: 1, secretId: "discord" }, "DELETE", `${S}/discord`);
});

test("registry: 10 tools, all actions covered by needs, and mcp.mjs runs a key dryRun end to end", async () => {
  assert.deepEqual(DEFS.map((d) => d.tool.name), ["roxtra_datastores", "roxtra_memorystore", "roxtra_servers", "roxtra_luau", "roxtra_bans",
    "roxtra_configs", "roxtra_analytics", "roxtra_webhooks", "roxtra_ads", "roxtra_secrets"]);
  for (const d of DEFS) {
    const tool = d.tool.name.replace("roxtra_", "");
    assert.equal(typeof d.run, KEY[tool] ? "function" : "undefined", `${tool}: only tools with key actions run in node`);
    assert.equal(d.tool.annotations.readOnlyHint, false, `${d.tool.name} has writes`);
    for (const a of Object.keys(KEY[tool] ?? {})) assert.ok(d.schema.properties.action.enum.includes(a), `${tool}.${a} is in the schema`);
  }
  const child = spawn(process.execPath, ["next/src/features/mcp/helper/mcp.mjs"], { env: { ...process.env, ROXTRA_KEYS: keysFile }, stdio: ["pipe", "pipe", "inherit"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  const call = (id, name, args) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }) + "\n");
  call(1, "roxtra_bans", { action: "set", universeId: 1, userId: 5, displayReason: "x", privateReason: "y", dryRun: true });
  call(2, "roxtra_bans", { action: "set", universeId: 1, userId: 5 });
  await new Promise((resolve) => { const t = setInterval(() => { if (out.split("\n").filter(Boolean).length >= 2) { clearInterval(t); resolve(); } }, 20); });
  child.kill();
  const [r1, r2] = out.split("\n").filter(Boolean).map((l) => JSON.parse(l)).sort((x, y) => x.id - y.id).map((x) => x.result.structuredContent);
  assert.deepEqual([r1.dryRun, r1.method, r1.url], [true, "PATCH", `${OC}/cloud/v2/universes/1/user-restrictions/5?updateMask=gameJoinRestriction`]);
  assert.match(r2.error, /action set needs displayReason/);
});

// ── Review findings of PR #23 ──
test("datastores: an argument the action cannot honour is refused before any request, never dropped", async () => {
  const e = { universeId: 1, datastore: "Coins", entryKey: "P" };
  for (const p of [{ action: "delete", matchVersion: "v9" }, { action: "delete", exclusiveCreate: true }, { action: "delete", versionId: "v1" }, { action: "get", versionId: "v1" }, { action: "increment", amount: 1, matchVersion: "v9" },
    { action: "increment", amount: 1, userIds: [2] }, { action: "increment", amount: 1, attributes: {} }, { action: "ordered_set", value: 1, matchVersion: "v9" }, { action: "ordered_set", value: 1, exclusiveCreate: true }, { action: "ordered_increment", amount: 1, matchVersion: "v9" }])
    for (const dryRun of [undefined, true]) {
      const { r, sent } = await run("datastores", { ...e, ...p, dryRun });
      assert.deepEqual([r.ok, r.code, sent.length], [false, "bad_params", 0], JSON.stringify([p, r]));
      assert.match(r.error, /works only with action (set|version)/);
    }
});

test("queue_read: a 5xx or a lost answer is never replayed and says items may be reserved", async () => {
  const q = { action: "queue_read", universeId: 1, name: "Lobby" };
  let n = 0;
  const x = await run("memorystore", { ...q, limit: 1, invisibilitySeconds: 45 }, () => ++n === 1 ? json({}, 503) : json({ items: [1] }));
  assert.deepEqual([x.sent.length, x.r.ok, x.r.code], [1, false, "unknown_outcome"], JSON.stringify(x.r));
  assert.match(x.r.error, /may still have reserved items/); assert.match(x.r.error, /45 seconds/);
  const lost = await run("memorystore", q, () => { throw new TypeError("socket"); });
  assert.deepEqual([lost.sent.length, lost.r.code], [1, "unknown_outcome"]);
  // A clear refusal reserved nothing; plain reads still retry.
  assert.equal((await run("memorystore", q, () => json({}, 404))).r.code, "http_error");
  n = 0;
  assert.equal((await run("memorystore", { action: "hash_list", universeId: 1, name: "Lobby" }, () => ++n === 1 ? json({}, 503) : undefined)).r.ok, true);
});

test("key actions: ids and names can never change the URL path, also in a dry run", async () => {
  const s = { universeId: 1, placeId: 2 };
  for (const v of ["..", "."]) for (const [tool, p] of [["datastores", { action: "ordered_set", universeId: 1, datastore: "Top", entryKey: v, value: 1 }], ["datastores", { action: "ordered_list", universeId: 1, datastore: v }],
    ["datastores", { action: "ordered_list", universeId: 1, datastore: "Top", scope: v }], ["memorystore", { action: "hash_delete", universeId: 1, name: "Lobby", itemId: v }], ["memorystore", { action: "queue_add", universeId: 1, name: v, value: 1 }],
    ["servers", { action: "test_stop", ...s, jobId: v }], ["servers", { action: "server_task", ...s, jobId: "j", taskId: v }], ["analytics", { action: "result", universeId: 1, operationId: v }], ["secrets", { action: "delete", universeId: 1, secretId: v }]])
    for (const dryRun of [undefined, true]) {
      const { r, sent } = await run(tool, { ...p, dryRun });
      assert.deepEqual([r.ok, sent.length], [false, 0], JSON.stringify([p, r]));
    }
  for (const v of ["../x", "..", "a/b", "1?x=1", 0, 1.5]) for (const [tool, p] of [["datastores", { action: "snapshot", universeId: v }], ["bans", { action: "clear", universeId: 1, userId: v }], ["bans", { action: "list", universeId: 1, placeId: v }], ["luau", { action: "run", ...s, placeVersion: v, script: "x" }]])
    for (const dryRun of [undefined, true]) assert.deepEqual([(await run(tool, { ...p, dryRun })).r.code, (await run(tool, { ...p, dryRun })).sent.length], ["bad_params", 0], JSON.stringify([p, v]));
  // Names may hold any character: they stay one encoded segment.
  for (const [v, seg] of [["../x", "..%2Fx"], ["a/b", "a%2Fb"], ["1?x=1", "1%3Fx%3D1"]])
    await one("datastores", { action: "ordered_get", universeId: 1, datastore: "Top", entryKey: v }, "GET", `${OC}/ordered-data-stores/v1/universes/1/orderedDataStores/Top/scopes/global/entries/${seg}`);
});

test("restart_all refuses placeId or jobId: they used to be dropped, which restarted every place", async () => {
  for (const p of [{ placeId: 2 }, { jobId: "j1" }]) {
    const { r, sent } = await run("servers", { action: "restart_all", universeId: 1, ...p });
    assert.deepEqual([r.code, sent.length], ["bad_params", 0], JSON.stringify(r)); assert.match(r.error, /placeIds/);
  }
});

test("mcp.mjs argument check for the experience, ops and social tools: ids, conflicting targets, dry runs without a price, twoStepCode and force", async () => {
  // A copy in an empty folder has no browser link: a call that passes the check ends in not_connected.
  for (const f of ["mcp.mjs", "agent.mjs"]) copyFileSync(join("next/src/features/mcp/helper", f), join(dir, f));
  for (const d of ["tools", "oc"]) cpSync(join("next/src/features/mcp/helper", d), join(dir, d), { recursive: true });
  const bad = [], good = [], u = { universeId: 1 }, g = { groupId: 7 }, own = { currentCreatorType: "User", currentCreatorId: 1, targetCreatorType: "User", targetCreatorId: 2 };
  for (const v of ["../x", "..", "a/b", "1?x=1"]) bad.push(
    ["roxtra_group_moderation", { action: "forum_posts", ...g, categoryId: v }], ["roxtra_group_moderation", { action: "forum_comments", ...g, categoryId: "c", postId: v }],
    ["roxtra_group_moderation", { action: "announcement_publish", ...g, draftId: v }], ["roxtra_group_moderation", { action: "announcement_delete", ...g, announcementId: v }],
    ["roxtra_experience_comms", { action: "event_delete", eventId: v }], ["roxtra_localization", { action: "table_get", tableId: v }], ["roxtra_game_store", { action: "subscription_get", ...u, subscriptionId: v }],
    ["roxtra_places", { action: "instance_operation", ...u, placeId: 2, operationId: v }], ["roxtra_servers", { action: "shutdown_one", placeId: 2, jobId: v }], ["roxtra_configs", { action: "get", ...u, repository: v }],
    ["roxtra_configs", { action: "restore", ...u, repository: "R", revisionId: v }], ["roxtra_analytics", { action: "alert_delete", ...u, alertId: v }], ["roxtra_analytics", { action: "result", ...u, operationId: v }],
    ["roxtra_webhooks", { action: "delete", webhookId: v }], ["roxtra_ads", { action: "ad_toggle", campaignId: "c", adId: v, status: "PAUSED" }]);
  bad.push(["roxtra_group_moderation", { action: "announcement_publish", ...g, draftId: "../../deactivate#" }], ["roxtra_group_moderation", { action: "announcement_delete", ...g, announcementId: "../rolesets/9" }],
    ["roxtra_messages", { action: "chat_send", content: "x", conversationId: "c", userId: 5 }], ["roxtra_group_moderation", { action: "decline_join", ...g, userId: 5, userIds: [6] }],
    ["roxtra_experience", { action: "playability", ...u, universeIds: [2] }], ["roxtra_experience", { action: "start_place_set", ...u, placeId: 2, enabled: true }], ["roxtra_game_store", { action: "shops", ...u, ...g }],
    ["roxtra_webhooks", { action: "list", ...u, ...g }], ["roxtra_servers", { action: "crash_dumps", ...u, dumpId: "d" }], ["roxtra_analytics", { action: "reviews", ...u, assetId: 5 }]);
  for (const a of ["latest", "invalid_targets", "start", "accept", "acknowledge", "cancel", "reject"]) bad.push(["roxtra_ownership_transfer", { action: a, ...u, ...g, ...own }]);
  // Without dryRun a spend still needs the price.
  for (const x of [["roxtra_ads", { action: "campaign_create", body: {} }], ["roxtra_ads", { action: "sponsor_create", body: {} }], ["roxtra_group_settings", { action: "rename", ...g, name: "N" }]]) { bad.push(x, [x[0], { ...x[1], dryRun: false }]); good.push([x[0], { ...x[1], dryRun: true }]); }
  for (const x of [["roxtra_ads", { action: "sponsor_create", body: {}, expectedPrice: 1 }], ["roxtra_group_settings", { action: "rename", ...g, name: "N", expectedPrice: 1 }]]) good.push([x[0], { ...x[1], force: true }]);
  for (const x of [["roxtra_ads", { action: "sponsor_stop", adSetId: 1 }], ["roxtra_webhooks", { action: "delete", webhookId: "w" }], ["roxtra_configs", { action: "publish", ...u, repository: "R", draftHash: "h" }], ["roxtra_analytics", { action: "alert_delete", ...u, alertId: "a" }],
    ["roxtra_servers", { action: "shutdown_one", placeId: 2, jobId: "j" }], ["roxtra_friends", { action: "follow", userId: 5 }], ["roxtra_messages", { action: "chat_send", content: "x", userId: 5 }], ["roxtra_avatar", { action: "redraw" }],
    ["roxtra_outfits", { action: "delete", outfitId: 4 }], ["roxtra_group_moderation", { action: "ban", ...g, userId: 5 }]]) good.push([x[0], { ...x[1], twoStepCode: "123456" }]);
  const all = [...bad, ...good];
  const out = spawnSync(process.execPath, [join(dir, "mcp.mjs")], { input: all.map(([name, args], id) => JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } })).join("\n") + "\n", encoding: "utf8", env: { ...process.env, ROXTRA_KEYS: keysFile } });
  const replies = new Map(out.stdout.split("\n").filter(Boolean).map((l) => JSON.parse(l)).map((r) => [r.id, r.result.structuredContent]));
  assert.equal(replies.size, all.length, out.stderr);
  const off = (r) => /not connected|not_connected|offline|no_link|bridge/i.test(`${r.code} ${r.error}`);
  const wrong = all.flatMap((x, i) => off(replies.get(i)) === (i >= bad.length) ? [] : [[i < bad.length ? "should refuse" : "should pass", ...x, replies.get(i)]]);
  assert.deepEqual(wrong, []);
});

test("an empty page that is not the last one says so; a full or last page does not", async () => {
  const list = async (body) => (await run("datastores", { action: "keys", universeId: 1, datastore: "Coins" }, () => json(body))).r;
  assert.match((await list({ keys: [], nextPageCursor: "n" })).note, /nextPageCursor/);
  assert.match((await list({ nextPageToken: "n" })).note, /not finished/);
  assert.equal((await list({ keys: [{ key: "a" }], nextPageCursor: "n" })).note, undefined);
  assert.equal((await list({ keys: [] })).note, undefined);
});
