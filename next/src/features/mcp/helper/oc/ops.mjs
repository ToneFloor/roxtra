// Node side of the Part C ops tools: Open Cloud key actions (data stores, memory stores, test servers, Luau, bans,
// analytics queries, secrets). One table entry per action builds one request; pickKey chooses the key by the action's
// scope, and a 403 names the missing scope. Cookie actions of the same tools go to the worker (src/background/mcpOps.ts).
import { createHash } from "node:crypto";
import { OC, OcError, ocRequest, pickKey } from "./request.mjs";

/** A value in a URL path. encodeURIComponent leaves dots alone, so "." and ".." would still change the path. */
const e = (v) => { if (/^\.{1,2}$/.test(v)) throw new OcError("bad_params", `"${v}" cannot be used as a name or id in this call.`); return encodeURIComponent(v); };
const U = (a) => `/cloud/v2/universes/${a.universeId}`;
const sec = (n) => (n === undefined ? undefined : `${n}s`);
const page = (a) => ({ maxPageSize: a.limit, pageToken: a.cursor });

// Standard data stores (v1: values come back as the body, metadata as roblox-entry-* headers) and ordered data stores.
const DS = (a) => `/datastores/v1/universes/${a.universeId}/standard-datastores/datastore/entries`;
const dsq = (a, extra) => ({ datastoreName: a.datastore, entryKey: a.entryKey, scope: a.scope, ...extra });
const DS_READ = (a) => ({ path: DS(a) + "/entry", query: dsq(a), scope: "universe-datastores.objects:read" });
const ODS = (a) => `/ordered-data-stores/v1/universes/${a.universeId}/orderedDataStores/${e(a.datastore)}/scopes/${e(a.scope ?? "global")}/entries`;
const MS = (a) => `${U(a)}/memory-store`;
const item = (a, kind) => `${MS(a)}/${kind}/${e(a.name)}/items/${e(a.itemId)}`;
const msBody = (a) => ({ value: a.value, ttl: sec(a.ttlSeconds),
  ...(typeof a.sortKey === "number" ? { numericSortKey: a.sortKey } : typeof a.sortKey === "string" ? { stringSortKey: a.sortKey } : {}) });
const GR = (a, version = true) => `/game-runtime/v1/universes/${a.universeId}/places/${a.placeId}${version && a.placeVersion ? `/versions/${a.placeVersion}` : ""}/game-servers`;
const LUAU_RUN = "universe.place.luau-execution-session";
const TASK_PATH = /^universes\/\d+\/places\/\d+\/(?:versions\/\d+\/)?luau-execution-sessions\/[\w-]+\/tasks\/[\w-]+$/;
const taskPath = (a) => { if (!TASK_PATH.test(a.taskPath ?? "")) throw new OcError("bad_params", "taskPath must be the path the run action returned (universes/…/tasks/…)."); return `/cloud/v2/${a.taskPath}`; };
const UR = (a) => `${U(a)}${a.placeId ? `/places/${a.placeId}` : ""}/user-restrictions`;
const AQ = (a) => `/analytics-query-api/v1/universes/${a.universeId}`;
const ban = (a, on) => ({ method: "PATCH", path: `${UR(a)}/${a.userId}`, query: { updateMask: "gameJoinRestriction" }, scope: "universe.user-restriction:write",
  body: { gameJoinRestriction: on ? { active: true, duration: sec(a.durationSeconds), privateReason: a.privateReason, displayReason: a.displayReason, excludeAltAccounts: a.excludeAltAccounts } : { active: false } } });

/** Key actions per tool. Each builds {method, path, query, body, headers, scope: "scopeType:operation"} plus optional
 *  before (a read whose result is returned as `previous`, the recovery copy), seal (secrets), post (reshape),
 *  once (never replayed) and unsure (added to the error when a once action may have run). */
export const KEY = {
  datastores: {
    stores: (a) => ({ path: `${U(a)}/data-stores`, query: { ...page(a), filter: a.filter }, scope: "universe-datastores.control:list" }),
    deleted: (a) => ({ path: `${U(a)}/data-stores`, query: { ...page(a), showDeleted: true }, scope: "universe-datastores.control:list",
      post: (d) => ({ ...d, dataStores: (d?.dataStores ?? []).filter((x) => x?.state === "DELETED") }) }),
    undelete: (a) => ({ method: "POST", path: `${U(a)}/data-stores/${e(a.datastore)}:undelete`, body: {}, scope: "universe-datastores.control:delete" }),
    keys: (a) => ({ path: DS(a), query: { datastoreName: a.datastore, scope: a.scope, allScopes: a.allScopes, prefix: a.prefix, cursor: a.cursor, limit: a.limit }, scope: "universe-datastores.objects:list" }),
    get: DS_READ,
    versions: (a) => ({ path: DS(a) + "/entry/versions", query: dsq(a, { cursor: a.cursor, limit: a.limit, startTime: a.startTime, endTime: a.endTime, sortOrder: a.sortOrder }), scope: "universe-datastores.versions:list" }),
    version: (a) => ({ path: DS(a) + "/entry/versions/version", query: dsq(a, { versionId: a.versionId }), scope: "universe-datastores.versions:read" }),
    set: (a) => ({ method: "POST", path: DS(a) + "/entry", query: dsq(a, { matchVersion: a.matchVersion, exclusiveCreate: a.exclusiveCreate }), body: a.value,
      headers: { "content-md5": createHash("md5").update(JSON.stringify(a.value)).digest("base64"),
        ...(a.attributes ? { "roblox-entry-attributes": JSON.stringify(a.attributes) } : {}), ...(a.userIds ? { "roblox-entry-userids": JSON.stringify(a.userIds) } : {}) },
      scope: "universe-datastores.objects:update", before: DS_READ(a) }),
    delete: (a) => ({ method: "DELETE", path: DS(a) + "/entry", query: dsq(a), scope: "universe-datastores.objects:delete", before: DS_READ(a) }),
    // v1 increment (the cloud/v2 :increment does the same); a 429 is the only retry, so a call never double-counts.
    increment: (a) => ({ method: "POST", path: DS(a) + "/entry/increment", query: dsq(a, { incrementBy: a.amount }), scope: "universe-datastores.objects:update" }),
    snapshot: (a) => ({ method: "POST", path: `${U(a)}/data-stores:snapshot`, body: {}, scope: "universe-datastores.control:snapshot" }),
    ordered_list: (a) => ({ path: ODS(a), query: { max_page_size: a.limit, page_token: a.cursor, order_by: a.orderBy, filter: a.filter }, scope: "universe.ordered-data-store.scope.entry:read" }),
    ordered_get: (a) => ({ path: `${ODS(a)}/${e(a.entryKey)}`, scope: "universe.ordered-data-store.scope.entry:read" }),
    ordered_set: (a) => ({ method: "PATCH", path: `${ODS(a)}/${e(a.entryKey)}`, query: { allow_missing: true }, body: { value: a.value }, scope: "universe.ordered-data-store.scope.entry:write",
      before: { path: `${ODS(a)}/${e(a.entryKey)}`, scope: "universe.ordered-data-store.scope.entry:read" } }),
    ordered_increment: (a) => ({ method: "POST", path: `${ODS(a)}/${e(a.entryKey)}:increment`, body: { amount: a.amount }, scope: "universe.ordered-data-store.scope.entry:write" }),
  },
  memorystore: {
    sorted_list: (a) => ({ path: `${MS(a)}/sorted-maps/${e(a.name)}/items`, query: { ...page(a), orderBy: a.orderBy, filter: a.filter }, scope: "memory-store.sorted-map:read" }),
    sorted_get: (a) => ({ path: item(a, "sorted-maps"), scope: "memory-store.sorted-map:read" }),
    sorted_set: (a) => ({ method: "POST", path: `${MS(a)}/sorted-maps/${e(a.name)}/items`, query: { id: a.itemId }, body: msBody(a), scope: "memory-store.sorted-map:write" }),
    sorted_update: (a) => ({ method: "PATCH", path: item(a, "sorted-maps"), query: { allowMissing: a.allowMissing }, body: msBody(a), scope: "memory-store.sorted-map:write" }),
    sorted_delete: (a) => ({ method: "DELETE", path: item(a, "sorted-maps"), scope: "memory-store.sorted-map:write" }),
    queue_add: (a) => ({ method: "POST", path: `${MS(a)}/queues/${e(a.name)}/items`, body: { data: a.value, ttl: sec(a.ttlSeconds), priority: a.priority }, scope: "memory-store.queue:add" }),
    // Reading reserves the items for invisibilityWindow, so it is a write: sent once, and a lost answer may still have reserved items.
    queue_read: (a) => ({ once: true, unsure: `The read may still have reserved items: they stay hidden from every reader until the invisibility window (${a.invisibilitySeconds ? `${a.invisibilitySeconds} seconds` : "Roblox's default"}) ends. Wait for that before reading this queue again.`, path: `${MS(a)}/queues/${e(a.name)}/items:read`, query: { count: a.limit, allOrNothing: a.allOrNothing, invisibilityWindow: sec(a.invisibilitySeconds) }, scope: "memory-store.queue:dequeue" }),
    queue_discard: (a) => ({ method: "POST", path: `${MS(a)}/queues/${e(a.name)}/items:discard`, body: { readId: a.readId }, scope: "memory-store.queue:discard" }),
    hash_list: (a) => ({ path: `${MS(a)}/hash-maps/${e(a.name)}/items`, query: page(a), scope: "memory-store.hash-map:read" }),
    hash_get: (a) => ({ path: item(a, "hash-maps"), scope: "memory-store.hash-map:read" }),
    hash_set: (a) => ({ method: "POST", path: `${MS(a)}/hash-maps/${e(a.name)}/items`, query: { id: a.itemId }, body: { value: a.value, ttl: sec(a.ttlSeconds) }, scope: "memory-store.hash-map:write" }),
    hash_update: (a) => ({ method: "PATCH", path: item(a, "hash-maps"), query: { allowMissing: a.allowMissing }, body: { value: a.value, ttl: sec(a.ttlSeconds) }, scope: "memory-store.hash-map:write" }),
    hash_delete: (a) => ({ method: "DELETE", path: item(a, "hash-maps"), scope: "memory-store.hash-map:write" }),
    // shortcut: returns the flush operation as Roblox sends it; add an operation-status action if flushes ever run long.
    flush: (a) => ({ method: "POST", path: `${MS(a)}:flush`, scope: "memory-store:flush" }),
  },
  servers: {
    restart_all: (a) => {
      // Dropping these would restart every place of the game.
      if (a.placeId !== undefined || a.jobId !== undefined) throw new OcError("bad_params", "restart_all restarts the whole universe, or the places in placeIds (a list). For one server use shutdown_one with placeId and jobId. Nothing was sent.");
      return { method: "POST", path: `${U(a)}:restartServers`, scope: "universe:write", body: { placeIds: a.placeIds, closeAllVersions: a.closeAllVersions, ...(a.bleedOffMinutes ? { bleedOffServers: true, bleedOffDurationMinutes: a.bleedOffMinutes } : {}) } };
    },
    test_start: (a) => {
      if (a.serverType !== undefined && !["TEAM_TEST", "TEAM_CREATE"].includes(a.serverType)) throw new OcError("bad_params", "test_start serverType is TEAM_TEST or TEAM_CREATE.");
      return { method: "POST", path: GR(a), body: { serverType: a.serverType ?? "TEAM_TEST" }, scope: `${LUAU_RUN}:write` };
    },
    test_get: (a) => ({ path: GR(a) + (a.jobId ? `/${e(a.jobId)}` : ""), query: a.jobId ? {} : page(a), scope: `${LUAU_RUN}:read` }),
    test_stop: (a) => ({ method: "DELETE", path: `${GR(a)}/${e(a.jobId)}`, scope: `${LUAU_RUN}:write` }),
    // Long: returns the task at once; server_task reads its state, output and logs.
    run_on_server: (a) => ({ method: "POST", path: `${GR(a, false)}/${e(a.jobId)}/tasks`, body: { script: a.script, timeoutSeconds: a.timeoutSeconds }, scope: `${LUAU_RUN}:write` }),
    server_task: (a) => ({ path: `${GR(a, false)}/${e(a.jobId)}/tasks` + (a.taskId ? `/${e(a.taskId)}${a.logs ? "/logs" : ""}` : ""), query: a.taskId ? {} : page(a), scope: `${LUAU_RUN}:read` }),
    publish_message: (a) => ({ method: "POST", path: `${U(a)}:publishMessage`, body: { topic: a.topic, message: a.message }, scope: "universe-messaging-service:publish" }),
  },
  luau: {
    // Long: returns the task (its `path` is the taskPath for task and logs) at once; never waits for the script.
    run: (a) => ({ method: "POST", path: `${U(a)}/places/${a.placeId}${a.placeVersion ? `/versions/${a.placeVersion}` : ""}/luau-execution-session-tasks`,
      body: { script: a.script, timeout: sec(a.timeoutSeconds) }, scope: `${LUAU_RUN}:write` }),
    task: (a) => ({ path: taskPath(a), scope: `${LUAU_RUN}:read` }),
    logs: (a) => ({ path: taskPath(a) + "/logs", query: page(a), scope: `${LUAU_RUN}:read` }),
  },
  bans: {
    list: (a) => ({ path: UR(a), query: page(a), scope: "universe.user-restriction:read" }),
    get: (a) => ({ path: `${UR(a)}/${a.userId}`, scope: "universe.user-restriction:read" }),
    logs: (a) => ({ path: `${U(a)}/user-restrictions:listLogs`, query: { ...page(a), filter: a.filter }, scope: "universe.user-restriction:read" }),
    set: (a) => ban(a, true),
    clear: (a) => ban(a, false),
  },
  analytics: {
    // Long: query and dimension_values return an operation; result reads it.
    query: (a) => ({ method: "POST", path: `${AQ(a)}/metrics`, body: a.body, scope: "universe.analytics:read" }),
    dimension_values: (a) => ({ method: "POST", path: `${AQ(a)}/dimension-values`, body: a.body, scope: "universe.analytics:read" }),
    result: (a) => ({ path: `${AQ(a)}/operations/${a.kind === "dimension-values" ? "dimension-values" : "metrics"}/${e(a.operationId)}`, scope: "universe.analytics:read" }),
    benchmarks: (a) => ({ method: "POST", path: `/analytics-benchmark/v1/universes/${a.universeId}/benchmarks`, body: a.body, scope: "universe.analytics:read" }),
  },
  secrets: {
    list: (a) => ({ path: `${U(a)}/secrets`, query: { limit: a.limit, cursor: a.cursor }, scope: "universe.secret:read" }),
    public_key: (a) => ({ path: `${U(a)}/secrets/public-key`, scope: "universe.secret:read" }),
    create: (a) => ({ method: "POST", path: `${U(a)}/secrets`, body: { id: a.secretId, domain: a.domain }, seal: true, scope: "universe.secret:write" }),
    update: (a) => ({ method: "PATCH", path: `${U(a)}/secrets/${e(a.secretId)}`, body: { domain: a.domain }, seal: true, scope: "universe.secret:write" }),
    delete: (a) => ({ method: "DELETE", path: `${U(a)}/secrets/${e(a.secretId)}`, scope: "universe.secret:write" }),
  },
};

/** Read-only key actions: no dryRun preview needed. Everything else is a write and honours dryRun. */
export const KEY_READS = new Set(["stores", "deleted", "keys", "get", "versions", "version", "ordered_list", "ordered_get",
  "sorted_list", "sorted_get", "hash_list", "hash_get", "test_get", "server_task", "task", "logs", "list",
  "query", "dimension_values", "result", "benchmarks", "public_key"]);

const urlOf = (path, query = {}) => {
  const u = new URL(OC + path);
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
  return u.toString();
};
// Secrets never leave this process: strip every `secret` field from what Roblox sends back.
const strip = (d) => {
  if (Array.isArray(d)) return d.map(strip);
  if (!d || typeof d !== "object") return d;
  return Object.fromEntries(Object.entries(d).filter(([k]) => k !== "secret").map(([k, v]) => [k, strip(v)]));
};
const failOf = (err) => ({ ok: false, code: typeof err?.code === "string" ? err.code : "error", error: err?.message ?? "failed", ...(err?.details !== undefined ? { details: err.details } : {}) });

async function send(key, req, a, fetchImpl) {
  const [scope, op] = req.scope.split(/:(?=[^:]+$)/);
  const r = await ocRequest(key, { ...req, scope, op, target: a.universeId }, fetchImpl);
  const entry = Object.fromEntries([...(r.headers?.entries?.() ?? [])].filter(([k]) => k.startsWith("roblox-entry-")));
  return { data: req.post ? req.post(r.data) : r.data, ...(Object.keys(entry).length ? { entry } : {}) };
}

const PATH_INTS = ["universeId", "placeId", "placeVersion", "userId"];
// Data store arguments that only one action sends. Dropping one silently would overwrite, delete or return the wrong version.
const ONLY = { matchVersion: "set", exclusiveCreate: "set", attributes: "set", userIds: "set", versionId: "version" };
function checkArgs(tool, a) {
  for (const k of PATH_INTS) if (a[k] !== undefined && !(Number.isSafeInteger(a[k]) && a[k] > 0)) throw new OcError("bad_params", `${k} must be a positive integer.`);
  if (tool === "datastores") for (const [k, only] of Object.entries(ONLY)) if (a[k] !== undefined && a.action !== only)
    throw new OcError("bad_params", `${k} works only with action ${only}; Roblox's ${a.action} has no such option. Nothing was sent.`);
}

/** run(args, ctx) for an ops tool: key actions run here; the rest go to the worker op ops.<tool> (cookie). */
export const opsRun = (tool) => async (a, ctx = {}) => {
  const build = KEY[tool]?.[a.action];
  try {
    if (!build) return await ctx.bridge(`ops.${tool}`, a);
    checkArgs(tool, a);
    const req = { method: "GET", ...build(a) };
    if (a.dryRun === true && !KEY_READS.has(a.action)) {
      const body = req.seal ? { ...req.body, secret: "(the value, sealed with the universe public key at send time)", key_id: "(read at send time)" } : req.body;
      return { ok: true, dryRun: true, method: req.method, url: urlOf(req.path, req.query), ...(body !== undefined ? { body } : {}) };
    }
    const [scope, op] = req.scope.split(/:(?=[^:]+$)/);
    const key = pickKey({ apiKeyId: a.apiKeyId, groupId: a.groupId, scope, op, target: a.universeId }, ctx.keysFile);
    const fetchImpl = ctx.fetch ?? fetch;
    let previous;
    if (req.before) {
      // The recovery copy: the value before this write (null if the entry did not exist).
      try { previous = await send(key, req.before, a, fetchImpl); } catch (err) { if (err?.details?.status !== 404) throw err; previous = null; }
    }
    if (req.seal) {
      if (typeof a.value !== "string" || !a.value) throw new OcError("bad_params", "value (the secret text) is required.");
      const pk = (await send(key, KEY.secrets.public_key(a), a, fetchImpl)).data;
      req.body = { ...req.body, secret: await seal(a.value, pk?.secret), key_id: pk?.key_id };
    }
    const out = await send(key, req, a, fetchImpl).catch((err) => {
      if (req.unsure && (err?.details?.status >= 500 || err?.code === "timeout" || err?.code === "network")) throw new OcError("unknown_outcome", `${err.message} ${req.unsure}`, err.details);
      throw err;
    });
    const data = tool === "secrets" ? (a.action === "public_key" ? { keyId: out.data?.key_id, publicKey: out.data?.secret } : strip(out.data)) : out.data;
    // Roblox can send empty pages before the one that holds the items
    const emptyPage = (data?.nextPageToken || data?.nextPageCursor) && !Object.values(data).some((v) => Array.isArray(v) && v.length);
    return { ok: true, ...out, data, ...(emptyPage ? { note: "This page is empty, but the list is not finished: call again with cursor set to nextPageToken / nextPageCursor." } : {}), ...(previous !== undefined ? { previous } : {}) };
  } catch (err) { return failOf(err); }
};

// ── Sealed box (libsodium crypto_box_seal) for secrets ──────────────────────────────────────────────────────────
// BLAKE2b (RFC 7693): libsodium derives the sealed-box nonce with a 24-byte BLAKE2b, which tweetnacl and node:crypto lack.
const IV = [0x6a09e667f3bcc908n, 0xbb67ae8584caa73bn, 0x3c6ef372fe94f82bn, 0xa54ff53a5f1d36f1n, 0x510e527fade682d1n, 0x9b05688c2b3e6c1fn, 0x1f83d9abfb41bd6bn, 0x5be0cd19137e2179n];
const SIGMA = ["0123456789abcdef", "ea489fd61c02b753", "b8c052fdae367194", "7931dcbe265a40f8", "905724afe1bc683d", "2c6a0b834d75fe19", "c51fed4a0763928b", "db7ec13950f4862a", "6fe9b308c2d714a5", "a2847615fb9e3cd0"]
  .map((s) => [...s].map((c) => parseInt(c, 16)));
const M64 = (1n << 64n) - 1n;
const rotr = (x, n) => ((x >> n) | (x << (64n - n))) & M64;

/** BLAKE2b of bytes, unkeyed, outlen 1-64 bytes. */
export function blake2b(input, outlen = 64) {
  const h = IV.slice();
  h[0] ^= 0x01010000n ^ BigInt(outlen);
  const blocks = Math.max(1, Math.ceil(input.length / 128));
  for (let i = 0; i < blocks; i++) {
    const block = Buffer.alloc(128);
    block.set(input.subarray(i * 128, i * 128 + 128));
    const m = Array.from({ length: 16 }, (_, j) => block.readBigUInt64LE(j * 8));
    const v = [...h, ...IV];
    v[12] ^= BigInt(i === blocks - 1 ? input.length : (i + 1) * 128); // byte counter (inputs here are far below 2^64)
    if (i === blocks - 1) v[14] ^= M64;
    const G = (a, b, c, d, x, y) => {
      v[a] = (v[a] + v[b] + x) & M64; v[d] = rotr(v[d] ^ v[a], 32n);
      v[c] = (v[c] + v[d]) & M64; v[b] = rotr(v[b] ^ v[c], 24n);
      v[a] = (v[a] + v[b] + y) & M64; v[d] = rotr(v[d] ^ v[a], 16n);
      v[c] = (v[c] + v[d]) & M64; v[b] = rotr(v[b] ^ v[c], 63n);
    };
    for (let r = 0; r < 12; r++) {
      const s = SIGMA[r % 10];
      G(0, 4, 8, 12, m[s[0]], m[s[1]]); G(1, 5, 9, 13, m[s[2]], m[s[3]]); G(2, 6, 10, 14, m[s[4]], m[s[5]]); G(3, 7, 11, 15, m[s[6]], m[s[7]]);
      G(0, 5, 10, 15, m[s[8]], m[s[9]]); G(1, 6, 11, 12, m[s[10]], m[s[11]]); G(2, 7, 8, 13, m[s[12]], m[s[13]]); G(3, 4, 9, 14, m[s[14]], m[s[15]]);
    }
    for (let k = 0; k < 8; k++) h[k] ^= v[k] ^ v[k + 8];
  }
  const out = Buffer.alloc(64);
  h.forEach((x, k) => out.writeBigUInt64LE(x, k * 8));
  return out.subarray(0, outlen);
}

/** crypto_box_seal: ephemeral X25519 key, nonce = BLAKE2b-24(ephemeralPk || recipientPk), output ephemeralPk || box. Base64. */
export async function seal(message, publicKeyB64) {
  let nacl;
  try { nacl = (await import("tweetnacl")).default; } catch { throw new OcError("missing_dependency", "tweetnacl is missing next to the ROXTRA helper: reinstall the helper to create or update secrets."); }
  const pk = Buffer.from(typeof publicKeyB64 === "string" ? publicKeyB64 : "", "base64");
  if (pk.length !== nacl.box.publicKeyLength) throw new OcError("bad_public_key", "Roblox sent a public key ROXTRA cannot use. Nothing was saved.");
  const eph = nacl.box.keyPair();
  const box = nacl.box(Buffer.from(message, "utf8"), blake2b(Buffer.concat([eph.publicKey, pk]), 24), pk, eph.secretKey);
  eph.secretKey.fill(0);
  return Buffer.concat([eph.publicKey, box]).toString("base64");
}
