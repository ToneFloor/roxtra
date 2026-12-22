// The new worker next to 0.8.0's own (src/background/mcp.ts): the same call must give the same answer and send Roblox the same changes.
// Goes away with the old code. Every difference that is meant is named in MEANT, with its reason; anything else is a broken contract.
import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import * as esbuild from "esbuild";
import { area, loadOld } from "./old.mjs";
import { DRY_ROUTES, dryArgs, RICH, UUID } from "./samples.mjs";

const event = { addListener() {} }, stub = new Proxy(function () {}, { get: (_t, k) => k === "then" ? undefined : stub, apply: () => undefined });
let local = {}, session = {}, sent = [], mood = "rich";
globalThis.__accounts = {};
globalThis.chrome = { runtime: { id: "ext", onMessage: event, onInstalled: event, onStartup: event, getURL: (p) => "chrome-extension://ext/" + p }, permissions: { contains: async () => true, onAdded: event, onRemoved: event },
  cookies: { get: async () => ({ value: "login-a", name: ".ROBLOSECURITY" }), getAll: async () => [] }, alarms: stub, tabs: stub, windows: stub, action: stub, scripting: stub, webNavigation: stub, declarativeNetRequest: stub, notifications: stub,
  storage: { local: { get: (k) => area(local).get(k), set: (v) => area(local).set(v), remove: (k) => area(local).remove(k) }, session: { get: (k) => area(session).get(k), set: (v) => area(session).set(v), remove: (k) => area(session).remove(k), setAccessLevel: async () => {} }, onChanged: event } };
const json = (d) => new Response(JSON.stringify(d), { status: 200, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init = {}) => {
  const u = String(url), method = (init.method ?? "GET").toUpperCase();
  if (method !== "GET") sent.push(`${method} ${u} ${typeof init.body === "string" ? init.body : init.body ? "form" : ""}`);
  if (!u.endsWith("/users/authenticated")) { if (mood === "empty") return json({}); if (mood === "refused") return new Response('{"errors":[{"code":0}]}', { status: 403 }); }
  for (const [m, v] of DRY_ROUTES) if (typeof m === "string" ? u.includes(m) : m.test(u)) return typeof v === "function" ? v(u, init) : json(v);
  return json(RICH);
};
const out = await esbuild.build({ stdin: { contents: 'export { dispatchRpc } from "./src/background/mcp.ts";', resolveDir: "." }, bundle: true, format: "esm", write: false, logLevel: "error" });
const was = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64")), now = await loadOld();
const defs = (await Promise.all(["create", "experience", "ops", "economy", "social"].map((a) => import(`../../src/features/mcp/helper/tools/${a}.mjs`)))).flatMap((m) => m.DEFS);

/** Tokens and times differ at every call. */
const plain = (v) => JSON.stringify(v)?.replaceAll(UUID, "ID").replace(/"id":"[0-9a-f]{8}"/g, '"id":"W"').replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "TOKEN").replace(/20\d\d-\d\d-\d\dT[\d:.]+Z/g, "TIME").replace(/"at":\d{13}/g, '"at":0');
const sorted = (v) => Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v;
async function one(m, op, p) {
  local = {}; session = {}; sent = [];
  let r; try { r = await m.dispatchRpc(op, structuredClone(p)); } catch (e) { r = { threw: String(e) }; }
  if (r?.ok === false) r = { ok: false, code: r.code }; // wording may differ, the code may not
  return { r: plain(sorted(r)), sent: sent.map(plain) };
}
/** The 44 older tools, without the account ones (theirs are the accounts area's). */
const OLDER = [["group.info", { groupId: 5 }], ["group.info", { groupId: 5, fields: ["name"] }], ["group.members", { groupId: 5 }], ["group.members", { groupId: 5, all: true, compact: true }], ["group.join", { groupId: 5 }], ["group.acceptJoin", { groupId: 5, userId: 3 }], ["group.acceptJoin", { groupId: 5, all: true }],
  ["group.updateRole", { groupId: 5, roleId: 9, name: "x", rank: 4 }], ["group.setRolePermissions", { groupId: 5, roleId: 9, permissions: { a: true } }], ["group.setMemberRole", { groupId: 5, roleId: 9, userIds: [3, 4] }], ["group.exile", { groupId: 5, userId: 3 }],
  ["roblox.fetch", { url: "https://groups.roblox.com/v1/groups/5" }], ["roblox.fetch", { url: "https://groups.roblox.com/v1/groups/5/users/3", method: "PATCH", body: { roleId: 9 } }], ["roblox.fetch", { url: "https://example.com/" }],
  ["batch", { steps: [{ op: "group.info", params: { groupId: 5 } }, { op: "group.exile", params: { groupId: 5, userId: 3 } }] }],
  ...["scopes", "list", "get", "create", "update", "revoke"].map((x) => ["apikeys." + x, { get: { apiKeyId: "k" }, create: { name: "K", groupId: 5, scopes: [{ scopeType: "a", targetParts: ["*"], operations: ["read"] }] }, update: { apiKeyId: "k", name: "n" }, revoke: { apiKeyId: "k" } }[x] ?? { groupId: 5 }]),
  ["universes.list", {}], ["universes.list", { groupId: 5, includeArchived: true }], ["universes.list", { search: "x" }], ["universes.fromPlace", { placeId: 5 }], ["universes.fromPlace", { placeIds: [5, 6] }],
  ["users.byNames", { usernames: ["a", "b"] }], ["users.get", {}], ["users.get", { userId: 5, includeGroups: true }], ["users.groups", { userId: 2, groupId: 5 }], ["users.groups", { userIds: [2, 3] }], ["users.groupSearch", { keyword: "x", limit: 30 }],
  ["dev.experiences", { sort: "visits" }], ["dev.games", { universeIds: [5, 6] }], ["dev.places", { universeId: 5 }], ["dev.asset", { assetId: 5, versions: "saved" }], ["dev.monetization", { universeId: 5, includeSales: true }], ["dev.groupRevenue", { groupId: 5 }],
  ["dev.groupTransactions", { groupId: 5 }], ["dev.auditLog", { groupId: 5, actionType: "ChangeRank" }], ["dev.memberLookup", { groupId: 5, userIds: [2], includeRoles: true }], ["dev.badges", { universeId: 5 }], ["dev.badges", { badgeId: 5 }], ["dev.userLookup", { userIds: [2], usernames: ["a"] }]];
/** "mood op action" (or without the mood) -> why it differs. */
const UNREAD = "an answer without what was asked for is an error, not an empty list or 'nothing' (PLAN, decision 15)";
const LOOK = "what you wear can't be read whole: refused and nothing sent, 0.8.0 sent a list without your items (spec B2)";
const MEANT = {
  "apikeys.scopes": UNREAD, "empty dev.memberLookup": UNREAD, "empty dev.userLookup": UNREAD, "dev.games": "it warns when numbers could not be read. 0.8.0 meant to, but its else belonged to the wrong if",
  ...Object.fromEntries(["avatar get", "avatar wear", "avatar remove", "avatar body_colors", "avatar scales", "avatar emotes", "outfits create", "outfits wear"].map((x) => [`empty social.${x}`, LOOK])),
  ...Object.fromEntries(["grant", "revoke", "change"].map((x) => [`empty exp.collaborators ${x}`, "the list could not be read again after the change: it says so instead of calling the change missing"])),
  "refused dev.memberLookup": "shorter words for the same 403", "social.profile logout_others": "the accounts area is not there in this test",
};
const newer = (dry) => defs.flatMap((d) => d.schema.properties.action.enum.map((action) => { const { dryRun: _, ...p } = dryArgs(d, action, "/w"); return [d.op, dry ? { ...p, dryRun: true } : p]; }));
for (const m of ["rich", "empty", "refused"]) for (const dry of [true, false]) test(`same answers and requests as 0.8.0: ${dry ? "dry" : "real"} calls, Roblox's answers are ${m}`, { timeout: 60_000 }, async () => {
  mood = m;
  const other = [], kinds = {}; let same = 0;
  for (const [op, p] of [...newer(dry), ...OLDER.map(([o, q]) => [o, dry ? { ...q, dryRun: true } : q])]) {
    if (p.file || p.icon || p.image) continue; // staged files: the group's own tests
    const key = [op, p.action].filter(Boolean).join(" "), a = await one(was, op, p), b = await one(now, op, p), r = JSON.parse(a.r), kind = r.ok ? "ok" : r.code ?? r.threw;
    kinds[kind] = (kinds[kind] ?? 0) + 1;
    if (op === "dev.userLookup") { a.sent.sort(); b.sent.sort(); } // it asks by id and by name side by side: either may go out first
    if (a.r === b.r && a.sent.join() === b.sent.join()) same++;
    else if (!MEANT[key] && !MEANT[`${m} ${key}`]) other.push(`${m} ${key}\n  was ${a.r?.slice(0, 260)} ${a.sent.join(" | ").slice(0, 300)}\n  now ${b.r?.slice(0, 260)} ${b.sent.join(" | ").slice(0, 300)}`);
  }
  assert.ok(m !== "rich" || kinds.ok > 300, JSON.stringify(kinds)); // else this compares nothing
  assert.equal(other.length, 0, `${same} same, ${other.length} differ: ${JSON.stringify(kinds)}\n${other.join("\n")}`);
});
