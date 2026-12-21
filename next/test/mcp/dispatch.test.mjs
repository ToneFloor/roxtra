// The whole MCP path with only Roblox faked: chat -> helper/mcp.mjs (validation, staging, key tools) -> native host -> the real worker
// dispatch (with the real tool groups, account queue and answer classifier) -> a fake fetch. No network, no browser.
// 1. Every action of every full-control tool runs with dryRun:true: it must pass validation, send nothing but reads, and (for a write) show its request.
//    A hostile id in any argument of any action must never change the endpoint.
// 2. Batch, upload and spend cases that need the real classifier, staging slots and login mark.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { spawn } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadOld } from "./old.mjs";
import { KEY, KEY_READS } from "../../src/features/mcp/helper/oc/ops.mjs";
import { KEY_ACTIONS } from "../../src/features/mcp/helper/oc/experience.mjs";
import { OWNER_ARGS } from "../../src/features/mcp/helper/tools/shared.mjs";

const HELPER = "next/src/features/mcp/helper";
const UUID = "11111111-2222-3333-4444-555555555555";
// Queries that Roblox only offers as POST: they change nothing. Every other non-GET fails the dry-run test.
const READ_POSTS = new RegExp("/(" + ["catalog/items/details", "creations/get-asset-details", "bundles/create-context", "creator-asset-tooling-api/v1/(dependencies|status)", "playtesters/eligibility",
  "universes/5:translateText", "game-update-notifications/v1/filter", "ownership-transfer/v1/transfers/(resource|invalidTargets)", "experiments:calculateMde", "play-sessions/query",
  "product-transaction-volumes:batchGet", "ads-management/v1/(campaigns:validate|audience-estimates)", "v1/presence/users",
  "analytics-query-api/v1/universes/5/(metrics|dimension-values)", "analytics-benchmark/v1/universes/5/benchmarks"].join("|") + ")$");

// ── Fake Roblox for the worker ──
let login = "login-a", routes = [];
const sent = []; // every request of the worker: {method, url, body}
/** One object that answers most lookups, so dry runs get past them. */
const RICH = { id: 1, userId: 1, name: "n", displayName: "n", description: "d", price: 10, robux: 1000, priceInRobux: 10, priceFloorInRobux: 1, publishingFeeInRobux: 0, priceFloor: 1, canAfford: true, balance: 1000, cost: 0,
  owner: { id: 1, userId: 1, type: "User" }, creator: { id: 1, type: "User", name: "n" }, data: [], items: [], permissions: {}, status: "x", location: "https://assetdelivery.roblox.com/v1/file",
  restockingFeeInRobux: 5, priceInformation: { defaultPriceInRobux: 10 }, basePrice: { quantity: { significand: 299, exponent: -2 } }, groupMemberships: [{ path: "groups/5/memberships/m1" }], usersGroupPayoutEligibility: { 2: "Eligible" },
  decision: { isEligible: true }, canProceedToCashout: true, minRobuxToCashOut: 1, maxRobuxCanCashOut: 1000, eligibleRobux: 1000, shouldDisplayEffectiveO18Robux: false, robuxAt35WatermarkRobux: 1000, robuxAt35ToUsdRate: 0.0035,
  game: { id: 5, rootPlace: { id: 5 } }, subscription: { active: true, price: 10 }, rootPlaceId: 5 };
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });
globalThis.fetch = async (url, init = {}) => {
  const u = String(url), method = (init.method ?? "GET").toUpperCase();
  if (!/^https:\/\/([\w-]+\.)*(roblox|rolimons)\.com\//.test(u)) return json({}, 404);
  sent.push({ method, url: u, body: init.body });
  for (const [m, v] of routes) if (typeof m === "string" ? u.includes(m) : m.test(u)) return typeof v === "function" ? v(u, init) : json(v);
  return json(RICH);
};
const writes = (from = 0) => sent.slice(from).filter((c) => c.method !== "GET" && !READ_POSTS.test(c.url.split("?")[0]));

// ── Fake browser: storage, cookies and the native port; every other chrome API is a no-op ──
const noop = () => new Proxy(function () {}, { get: (_t, k) => k === "then" ? undefined : noop(), apply: () => undefined });
const area = () => { const m = new Map(); return { m, get: async (k) => Object.fromEntries((k == null ? [...m.keys()] : typeof k === "string" ? [k] : Array.isArray(k) ? k : Object.keys(k)).filter((x) => m.has(x)).map((x) => [x, structuredClone(m.get(x))])),
  set: async (o) => { for (const [k, v] of Object.entries(o)) m.set(k, structuredClone(v)); }, remove: async (k) => { for (const x of [].concat(k)) m.delete(x); } }; };
const local = area(), session = area(), onMessage = new Set(), portIn = new Set();
let host, toHost = () => undefined;
const port = { postMessage: (m) => toHost(m), disconnect() {}, onMessage: { addListener: (f) => portIn.add(f) }, onDisconnect: { addListener() {} } };
const over = (o, base = noop()) => new Proxy(function () {}, { get: (_t, k) => k in o ? o[k] : base[k] });
globalThis.chrome = over({
  runtime: over({ id: "ext", lastError: undefined, connectNative: () => port, onMessage: { addListener: (f) => onMessage.add(f) }, getURL: (p) => "chrome-extension://ext/" + p }),
  permissions: over({ contains: async () => true }), storage: over({ local, session }),
  cookies: over({ get: async () => login ? { value: login, name: ".ROBLOSECURITY" } : null, getAll: async () => [] }),
});

// ── The helper, from a copy, with a preload that fakes fetch and process launches for the key tools ──
const dir = mkdtempSync(join(tmpdir(), "rx-dispatch-")), keyLog = join(dir, "key-requests.log"), work = join(dir, "work");
let server, defs = [], nextId = 1, isWrite, mcpBusy, dispatchRpc;
const waiting = new Map();
before(async () => {
  mkdirSync(work);
  for (const f of ["mcp.mjs", "agent.mjs"]) copyFileSync(join(HELPER, f), join(dir, f));
  for (const f of ["tools", "oc"]) cpSync(join(HELPER, f), join(dir, f), { recursive: true });
  cpSync(join("node_modules", "tweetnacl"), join(dir, "node_modules", "tweetnacl"), { recursive: true });
  const ORIGIN = `chrome-extension://${"a".repeat(32)}/`;
  writeFileSync(join(dir, "native-host.json"), JSON.stringify({ name: "com.roxtra.roles", type: "stdio", path: "x.cmd", allowed_origins: [ORIGIN] }));
  writeFileSync(keyLog, "");
  writeFileSync(join(dir, "preload.mjs"), `import cp from "node:child_process"; import { syncBuiltinESMExports } from "node:module"; import { appendFileSync } from "node:fs";
const log = (m, u) => appendFileSync(${JSON.stringify(keyLog)}, m + " " + u + "\\n");
for (const k of ["spawn", "exec", "execFile"]) cp[k] = (...a) => { log("LAUNCH", a[0]); return { unref() {}, on() {} }; };
syncBuiltinESMExports();
globalThis.fetch = async (u, i = {}) => { log((i.method ?? "GET").toUpperCase(), String(u)); if (/creator-store-products\\/6$/.test(u)) return new Response("{}", { status: 404 }); return new Response(${JSON.stringify(JSON.stringify(RICH))}, { status: 200, headers: { "content-type": "application/json" } }); };`);
  // One personal and one community key that may do everything, so key actions get past key picking.
  const src = ["create", "experience", "ops"].map((f) => readFileSync(join(HELPER, "oc", f + ".mjs"), "utf8")).join("\n") + readFileSync(join(HELPER, "tools", "economy.mjs"), "utf8") + '"group"';
  const scopes = [...new Set([...src.matchAll(/"([a-z][a-z.-]+)(?::[a-z]+)?"/g)].map((m) => m[1]))].map((scopeType) => ({ scopeType, targetParts: ["*"], allowAllOperations: true }));
  writeFileSync(join(dir, "keys.json"), JSON.stringify({ keys: [{ cloudAuthInfo: { id: "k-user", scopes }, apikeySecret: "S1" }, { creatorType: "Group", creatorId: 5, cloudAuthInfo: { id: "k-group", scopes }, apikeySecret: "S2" }] }));

  ({ isWrite, mcpBusy, dispatchRpc } = await loadOld({ listen: true }));
  const env = { ...process.env, ROXTRA_KEYS: join(dir, "keys.json") };
  host = spawn(process.execPath, [join(dir, "mcp.mjs"), "--native", ORIGIN], { env });
  host.stdin.on("error", () => { /* closed by after() */ });
  let buf = Buffer.alloc(0);
  host.stdout.on("data", (c) => {
    buf = Buffer.concat([buf, c]);
    while (buf.length >= 4 && buf.length >= 4 + buf.readUInt32LE(0)) { const n = buf.readUInt32LE(0), m = JSON.parse(buf.subarray(4, 4 + n)); buf = buf.subarray(4 + n); for (const f of portIn) f(m); }
  });
  toHost = (o) => { const b = Buffer.from(JSON.stringify(o)), h = Buffer.alloc(4); h.writeUInt32LE(b.length); host.stdin.write(Buffer.concat([h, b])); };
  const connected = await new Promise((res) => { for (const f of onMessage) f({ type: "rx-mcp", op: "connect" }, { id: "ext", url: "chrome-extension://ext/popup.html" }, res); setTimeout(() => res(null), 5000).unref(); });
  assert.equal(connected?.ok, true, `worker did not connect: ${JSON.stringify(connected)}`);
  server = spawn(process.execPath, ["--import", pathToFileURL(join(dir, "preload.mjs")).href, join(dir, "mcp.mjs")], { env });
  let out = "";
  server.stdout.on("data", (c) => { out += c; for (let i; (i = out.indexOf("\n")) >= 0; out = out.slice(i + 1)) { const m = JSON.parse(out.slice(0, i)); waiting.get(m.id)?.(m); waiting.delete(m.id); } });
  for (const a of ["create", "experience", "ops", "economy", "social"]) defs.push(...(await import(pathToFileURL(join(process.cwd(), HELPER, "tools", a + ".mjs")).href)).DEFS);
}, { timeout: 30_000 });
after(() => { server?.kill(); host?.kill(); for (let i = 0; i < 5; i++) try { rmSync(dir, { recursive: true, force: true }); break; } catch { /* still closing */ } });

/** One tools/call through the whole path; returns the structured answer. */
const call = (name, args) => new Promise((res, rej) => {
  const id = nextId++, t = setTimeout(() => rej(new Error(`${name} ${args.action ?? ""} did not answer`)), 20_000);
  waiting.set(id, (m) => { clearTimeout(t); res(m.result.structuredContent); });
  server.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }) + "\n");
});
const png = (w, h) => { const b = Buffer.alloc(60, 1); Buffer.from("89504e470d0a1a0a0000000d49484452", "hex").copy(b); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
const file = (name, bytes) => { const p = join(work, name); writeFileSync(p, bytes); return p; };

// ── 1. Dry runs ──
const TEXT = ["abc", "5", UUID, "a".repeat(64), "2026-12-20", "2026-12-20T00:00:00Z", "https://example.com/hook", "123456", "a@b.co", "en-us", "#ffffff"];
const TASK = "universes/5/places/5/versions/1/luau-execution-sessions/s1/tasks/t1";
/** What some actions need beyond their required arguments, so the dry run gets as far as the request it would send. */
const OTHER = "22222222-3333-4444-5555-666666666666";
const perms = { permissions: [{ action: "Edit", subjectType: "User", subjectId: 2 }] }, hook = { url: "https://example.com/hook" };
const ARGS = {
  "listing publish": { price: 10 }, "listing update": { price: 12 }, "listing restock": { quantity: 20 }, "listing bulk_update": { assetTypes: ["Hat"], payload: { isForSale: false } },
  "badge update": { name: "b" }, "cloud_assets upload": { userId: 1 }, "cloud_assets update": { name: "b" }, "creator_store publish": { assetId: 6 }, "creator_store update": { priceCents: 499 },
  "experience update": { settings: { name: "b" } }, "experience place_update": { settings: { name: "b" } }, "experience geo_restriction_set": { restrictedCountries: ["FR"] },
  "places publish": { file: "place.rbxl" }, "game_store pass_update": { price: 12 }, "game_store product_update": { price: 12 }, "game_store subscription_update": { priceInRobux: 12 },
  "collaborators grant": perms, "collaborators revoke": perms, "collaborators change": perms, "experience_comms event_create": { event: { title: "t" } }, "experience_comms event_update": { event: { title: "t" } },
  "webhooks create": hook, "webhooks update": hook, "webhooks test": hook, "ads sponsor_create": { body: { dailyBidAmountInRobux: 5, startDate: "2030-01-01", endDate: "2030-01-03" } },
  "wallet devex_request": { firstName: "a", lastName: "b", email: "a@b.co" }, "trades send": { userId: 2, give: [UUID], get: [OTHER] }, "trades counter": { give: [UUID], get: [OTHER] },
  "group_payouts one_time": { recipients: [{ userId: 2, amount: 5 }] }, "group_payouts set_recurring": { recipients: [{ userId: 2, percent: 5 }] }, "watch add": { itemType: "Asset", id: 6 }, "watch remove": { watchId: "w1" },
  "avatar body_colors": { bodyColors: Object.fromEntries(["head", "torso", "rightArm", "leftArm", "rightLeg", "leftLeg"].map((x) => [x + "Color", "#ffffff"])) },
  "avatar scales": { scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 } },
  "avatar thumbnail_camera": { thumbnails: [{ thumbnailType: 1, emoteAssetId: 0, camera: { fieldOfViewDeg: 30, yRotDeg: 0, distanceScale: 1 } }] },
  "outfits update": { name: "b" }, "outfits look_update": { name: "b" }, "profile promotion_channels_set": { twitter: "@b" }, "group_settings settings_set": { isApprovalRequired: true },
  "group_settings change_owner": { userId: 2, expectedNewOwnerId: 2, expectedGroupName: "n" }, "group_settings deactivate": { expectedGroupName: "n" }, "group_settings claim": { expectedGroupName: "n" },
};
/** Live reads whose answer needs its own shape. */
const LOOK = { assets: [{ id: 9 }], bodyColors: { headColor: "#ffffff" }, scales: { height: 1 }, scale: { height: 1 }, playerAvatarType: 3 };
const DRY_ROUTES = [
  // new: what you wear and own is read whole before a change is shown
  [/avatar\.roblox\.com\/v4\/avatar(\?|$)/, { avatarModel: LOOK, avatarConfigurations: { emotes: [] } }], [/v4\/outfits\/\d+\/details/, { outfitModel: LOOK }],
  ["/Asset/9/is-owned", true], ["/is-owned", false],
  [/itemconfiguration[^?]*\/items\?/, { item: { name: "n", price: 10, saleStatus: 0, collectibleDetails: { collectibleItemId: UUID, totalQuantity: 10 } } }],
  ["free-badges-quota", 0],
  [/source-language/, { languageCode: "en" }],
  ["game-update-notifications/v1/filter", { isFiltered: false }],
  [/\/trades\/5$/, { status: "Open", participantAOffer: { user: { id: 1 }, robux: 0, items: [{ collectibleItemInstanceId: UUID }] }, participantBOffer: { user: { id: 2 }, robux: 0, items: [{ collectibleItemInstanceId: OTHER }] } }],
  [/resellable-instances/, { itemInstances: [{ collectibleInstanceId: UUID, collectibleProductId: UUID }] }],
  [/tradableItems/, { items: [{ instances: [{ collectibleItemInstanceId: UUID }, { collectibleItemInstanceId: OTHER }] }] }],
  [/\/resellers/, { data: [{ collectibleProductId: UUID, collectibleItemInstanceId: OTHER, seller: { sellerId: 2, sellerType: "User", name: "s" }, price: 10 }] }],
  ["catalog/items/details", { data: [{ id: 6, itemType: "Asset", name: "n", price: 10 }] }],
  ["v1/presence/users", { userPresences: [{ userId: 5, placeId: 5, gameId: UUID }] }],
  ["groups/configuration/metadata", { groupConfiguration: { cost: 100 }, groupNameChangeConfiguration: { cost: 100 } }],
  ["users/2/groups/roles", { data: [{ group: { id: 5 }, role: { rank: 1 } }] }],
  [/v2\/assets\/5\/details/, { AssetId: 5, Name: "n", IsForSale: true, PriceInRobux: 10, ProductId: 5, Creator: { CreatorTargetId: 2, CreatorType: "User", Name: "s" } }],
  [/universes\/5\/places/, { data: [{ id: 5, name: "n", universeId: 5 }] }],
];
/** A valid value for one argument, from its schema. */
function sample(k, s) {
  if (k === "taskPath") return TASK;
  if (s.enum) return s.enum[0];
  if (s.type === "integer") return Math.min(s.maximum ?? 5, Math.max(s.minimum ?? 1, 5));
  if (s.type === "number") return Math.max(s.minimum ?? 1, 1);
  if (s.type === "boolean") return true;
  if (s.type === "array") return Array.from({ length: Math.max(1, s.minItems ?? 1) }, () => sample(k, s.items ?? { type: "string" }));
  if (s.type === "object") return s.properties ? Object.fromEntries((s.required ?? []).map((r) => [r, sample(r, s.properties[r])])) : { a: 1 };
  return TEXT.find((t) => t.length >= (s.minLength ?? 1) && t.length <= (s.maxLength ?? 1e4) && (!s.pattern || new RegExp(s.pattern).test(t))) ?? "abc";
}
/** The smallest valid call: required arguments, the first alternative of each need, and no expected price where dryRun stands in for it. */
function dryArgs(def, action) {
  const P = def.schema.properties, args = { action, dryRun: true };
  for (const n of [...(def.schema.required ?? []).map((k) => [k]), ...(def.needs?.[action] ?? []).map((x) => x.split(/[|^]/))]) {
    if (n.includes("dryRun") || n.some((k) => k in args)) continue;
    args[n[0]] = /^(file|icon|image)$/i.test(n[0]) ? join(work, "shirt.png") : /^savePath$/.test(n[0]) ? join(work, "existing.bin") : sample(n[0], P[n[0]]);
  }
  Object.assign(args, ARGS[`${def.tool.name.slice(7)} ${action}`]);
  if (args.file === "place.rbxl") args.file = join(work, "place.rbxl");
  return args;
}
test("every action of all 40 tools with dryRun:true: accepted by the helper, and Roblox receives only reads", { timeout: 240_000 }, async () => {
  file("shirt.png", png(585, 559)); file("existing.bin", Buffer.from("keep me")); file("place.rbxl", Buffer.from("<roblox!\x89\xff\r\n\x1a\n", "latin1")); routes = DRY_ROUTES;
  const watches = [{ id: "w1", kind: "item", itemType: "Asset", targetId: 5, at: 0, last: { price: 1 } }];
  await local.set({ "eco.watches": watches });
  const before = readdirSync(work), problems = [], silent = [], writesSeen = [];
  let calls = 0, keySeen = 0;
  for (const def of defs) for (const action of def.schema.properties.action.enum) {
    const args = dryArgs(def, action), from = sent.length, label = `${def.tool.name} ${JSON.stringify(args)}`;
    for (const n of def.needs?.[action] ?? []) if (/^expected(Fee|Price|Total|TotalMicros|Robux|Cash)\b(?!.*dryRun)/.test(n)) problems.push(`${label}: a dry run needs ${n}, which only a dry run can tell`);
    const r = await call(def.tool.name, args);
    calls++;
    if (r.code === "bad_params") problems.push(`${label}: ${r.error}`);
    if (isWrite(def.op, { action }) && !KEY_READS.has(action)) {
      writesSeen.push(action);
      if (r.dryRun !== true) silent.push(`${def.tool.name} ${action}: ${r.code ?? ""} ${r.error ?? JSON.stringify(r).slice(0, 120)}`);
    }
    for (const w of writes(from)) problems.push(`${label}: sent ${w.method} ${w.url}`);
    const log = readFileSync(keyLog, "utf8").split("\n").filter(Boolean);
    for (const l of log.slice(keySeen)) if (!l.startsWith("GET ") && !READ_POSTS.test(l.split(" ")[1].split("?")[0])) problems.push(`${label}: key request ${l}`);
    keySeen = log.length;
  }
  assert.deepEqual(problems, []);
  assert.deepEqual(silent, [], "a write whose dry run never reached the request it would send proves nothing: give it ARGS or a DRY_ROUTES answer");
  assert.equal(defs.length, 40); assert.ok(writesSeen.length > 200, `${writesSeen.length} write actions`);
  assert.ok(calls > 400, `${calls} calls`);
  assert.deepEqual(readdirSync(work), before); assert.equal(readFileSync(join(work, "existing.bin"), "utf8"), "keep me");
  assert.deepEqual(local.m.get("eco.watches"), watches, "a dry run moves no watch baseline");
  assert.equal((local.m.get("mcp.jobs") && Object.keys(local.m.get("mcp.jobs")).length) ?? 0, 0, "a dry run saves no job");
});

test("a hostile id in any argument of any action never changes the endpoint: helper, key tools and worker", { timeout: 240_000 }, async () => {
  file("shirt.png", png(585, 559)); file("place.rbxl", Buffer.from("<roblox!\x89\xff\r\n\x1a\n", "latin1")); routes = DRY_ROUTES;
  const problems = [], escaped = (u) => /\/(evil|\.\.)(\/|$)/.test(String(u).split(/[?#]/)[0]);
  let tried = 0;
  for (const def of defs) for (const action of def.schema.properties.action.enum) for (const [k, s] of Object.entries(def.schema.properties)) {
    if (s.enum || !["string", "integer"].includes(s.type) || /^(file|icon|image|savePath|passwordFile)$/.test(k)) continue;
    for (const v of ["x/../../evil?y=1", ".."]) {
      const args = { ...dryArgs(def, action), [k]: v }, from = sent.length, logged = readFileSync(keyLog, "utf8").length;
      tried++;
      const replies = [await dispatchRpc(def.op, args), ...(s.type === "string" ? [await call(def.tool.name, args)] : [])];
      const urls = [...sent.slice(from).map((c) => c.url), ...readFileSync(keyLog, "utf8").slice(logged).split("\n").map((l) => l.split(" ")[1]), ...[...JSON.stringify(replies).matchAll(/"url":"(https:[^"]*)"/g)].map((m) => m[1])];
      for (const u of urls) if (escaped(u)) problems.push(`${def.tool.name} ${action} ${k}=${v}: ${u}`);
    }
  }
  assert.deepEqual([...new Set(problems)], []);
  assert.ok(tried > 2000, `${tried} tries`);
});

test("a groupId or userId that is passed is used or refused, never dropped for the signed-in user", { timeout: 240_000 }, async () => {
  file("shirt.png", png(585, 559)); file("place.rbxl", Buffer.from("<roblox!\x89\xff\r\n\x1a\n", "latin1")); routes = DRY_ROUTES;
  const dropped = [], used = [], untested = [], mark = 777777;
  for (const def of defs) for (const action of def.schema.properties.action.enum) for (const k of ["groupId", "userId"]) {
    const P = def.schema.properties, name = `${def.tool.name} ${action} ${k}`;
    if (!(k in P)) continue;
    const shows = async (a) => {
      const from = sent.length, logged = readFileSync(keyLog, "utf8").length, r = await call(def.tool.name, a);
      if ((sent.slice(from).map((c) => c.url + " " + (typeof c.body === "string" ? c.body : "")).join(" ") + readFileSync(keyLog, "utf8").slice(logged) + JSON.stringify(r)).includes(String(mark))) return "used";
      // Only an error that names the argument refuses it; any other one means this call tested nothing.
      return r.ok !== false ? "dropped" : String(r.error).includes(k) ? "refused" : "untested";
    };
    const args = { ...dryArgs(def, action), [k]: mark }, keyed = (KEY[def.tool.name.slice(7)] ?? KEY_ACTIONS[def.tool.name])?.[action];
    // A key action's groupId picks the saved key, which only a real call does: there is none for this community, so nothing is sent.
    const see = async (a) => { const how = await shows(a); return how === "dropped" && keyed ? shows({ ...a, dryRun: undefined }) : how; };
    const how = await see(args);
    ({ dropped, used, untested })[how]?.push(name);
    // The same action with one more argument can take another route (one item instead of the list), which must not drop it either.
    if (OWNER_ARGS[def.tool.name.slice(7)]?.[k]?.split(" ").includes(action)) for (const [x, sx] of Object.entries(P)) {
      if (/^(action|dryRun|force|twoStepCode|apiKeyId)$/.test(x) || (x in args && !sx.enum)) continue;
      for (const v of sx.enum ?? [sample(x, sx)]) if (await see({ ...args, [x]: v }) === "dropped") dropped.push(`${name} with ${x}${sx.enum ? "=" + v : ""}`);
    }
  }
  if (process.env.RX_SHOW) console.log(used.map((x) => "U " + x).join("\n"));
  assert.deepEqual({ dropped, untested }, { dropped: [], untested: [] });
  assert.ok(used.length > 60, `${used.length} uses`);
});

// ── 2. The real classifier, staging slots and login mark ──
const challenge = (type) => new Response("{}", { status: 403, headers: { "rblx-challenge-id": "c1", "rblx-challenge-type": type, "rblx-challenge-metadata": btoa("{}") } });
const reset = () => { routes = []; login = "login-a"; sent.length = 0; local.m.clear(); };
const log = async () => { await new Promise((r) => setTimeout(r, 600)); // the log is written at most every 500 ms
  return local.m.get("mcp.log") ?? []; };

test("while a call waits for Roblox, the release updater sees the bridge as busy", async () => {
  reset();
  let busy; const now = Date.now;
  // 61 s later, so only the running call can count, not one that just ended.
  routes = [["/user/currency", () => { Date.now = () => now() + 61_000; busy = mcpBusy(); Date.now = now; return json({ robux: 5 }); }]];
  assert.equal((await call("roxtra_wallet", { action: "balance" })).robux, 5);
  assert.equal(busy, true);
});

test("batch with stopOnError:false stops at a captcha: later writes are not sent", async () => {
  reset();
  routes = [["/v1/groups/7/users", () => challenge("captcha")]];
  const r = await call("roxtra_batch", { stopOnError: false, steps: [7, 8].map((groupId) => ({ tool: "roxtra_group_join", params: { groupId } })) });
  assert.equal(r.steps[0].code, "captcha"); assert.deepEqual(r.summary, { succeeded: 0, failed: 1, skipped: 1 });
  assert.ok(!sent.some((c) => c.url.includes("/groups/8/")), "group 8 gets no request");
});
test("a 2-step challenge on a tool without twoStepCode does not tell the chat to pass it blindly", async () => {
  reset();
  routes = [["/v1/groups/7/users", () => challenge("twostepverification")]];
  const r = await call("roxtra_group_join", { groupId: 7 });
  assert.equal(r.code, "challenge"); assert.match(r.error, /If this tool takes twoStepCode/); assert.match(r.error, /roblox\.com/);
});
test("uploads that fail before the file is used do not block later ones", async () => {
  reset();
  const icon = file("icon.png", png(512, 512));
  routes = [[/localization|source-language|icon/, () => json({}, 403)]];
  for (let i = 0; i < 5; i++) {
    const r = await call("roxtra_experience_media", { action: "icon_set", universeId: 5, file: icon });
    assert.equal(r.ok, false); assert.notEqual(r.code, "busy", `try ${i + 1}`);
  }
});
test("a broken file transfer frees its slot", async () => {
  reset();
  const big = file("two.png", Buffer.concat([png(585, 559), Buffer.alloc(700_000, 3)])), real = toHost;
  routes = [["/items/upload-fee", { price: 10, canAfford: true, balance: 99 }]];
  const up = { action: "upload", assetType: "Shirt", file: big, name: "x", dryRun: true };
  toHost = (m) => real(m.data?.received === 2 ? { op: m.op, id: m.id, ok: false, code: "error", error: "lost" } : m);
  try { for (let i = 0; i < 5; i++) assert.match((await call("roxtra_upload", { ...up, expectedFee: 10 })).error, /File transfer/); } finally { toHost = real; }
  assert.equal((await call("roxtra_upload", { ...up, expectedFee: 10 })).dryRun, true);
});
test("a login change while the file is being sent stops the upload", async () => {
  reset();
  const big = file("big.png", Buffer.concat([png(585, 559), Buffer.alloc(700_000, 3)])), real = toHost;
  routes = [["/items/upload-fee", { price: 10, canAfford: true, balance: 99 }], ["/users/authenticated", () => json({ id: login === "login-a" ? 1 : 2 })]];
  // switch right after the last chunk is acknowledged, before the upload op arrives
  let acks = 0;
  toHost = (m) => { if (m.op === "rpc_result" && m.data?.count && m.data.received === m.data.count && ++acks) login = "login-b"; real(m); };
  try {
    const r = await call("roxtra_upload", { action: "upload", assetType: "Shirt", file: big, name: "x", expectedFee: 10 });
    assert.equal(acks, 1); assert.equal(r.code, "login_changed"); assert.equal(writes().length, 0);
  } finally { toHost = real; }
});
test("a mixed tool's browser action is logged once, a key action once", async () => {
  reset();
  const from = new Date().toISOString(), since = async (tool) => (await log()).filter((e) => e.tool === tool && e.t >= from).length;
  await call("roxtra_wallet", { action: "balance" });
  await call("roxtra_inventory", { action: "cloud_list", userId: 5 });
  assert.equal(await since("roxtra_wallet"), 1); assert.equal(await since("roxtra_inventory"), 1);
});
test("conflicting targets are refused by the helper: nothing reaches the browser", async () => {
  reset();
  for (const [tool, args] of [["roxtra_buy", { action: "buy", id: 5, gamePassId: 8, dryRun: true }], ["roxtra_listing", { action: "delist_permanently", assetId: 123, bundleId: 77, dryRun: true }],
    ["roxtra_messages", { action: "chat_send", content: "x", conversationId: "c1", userId: 5, dryRun: true }]]) {
    const r = await call(tool, args);
    assert.equal(r.code, "bad_params", tool); assert.match(r.error, /only one of/);
  }
  assert.equal(sent.length, 0);
});
test("a lost purchase stays refused across calls until force", async () => {
  reset();
  routes = [["is-owned", () => json(false)], ["/v2/assets/5/details", { AssetId: 5, Name: "Hat", IsForSale: true, PriceInRobux: 50, Creator: { CreatorTargetId: 7, CreatorType: "Group", Name: "G" }, CollectibleItemId: UUID, CollectibleProductId: UUID }],
    ["purchase-item", () => json({}, 503)]];
  const p = { action: "buy", id: 5, expectedPrice: 50 };
  assert.equal((await call("roxtra_buy", p)).code, "unknown_outcome"); assert.equal(writes().length, 1);
  assert.equal((await call("roxtra_buy", p)).code, "unknown_outcome"); assert.equal(writes().length, 1);
  await call("roxtra_buy", { ...p, force: true }); assert.equal(writes().length, 2);
});
