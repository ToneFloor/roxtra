// Somebody the owner shares an account with: what they can reach, in the helper and again in the worker. No network, no browser, no real account.
// Each test names the break that makes it fail.
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { pathToFileURL } from "node:url";
import { area, loadOld } from "./old.mjs";

const ME = 77, G = (o = {}) => ({ name: "partner", account: ME, robuxPerDay: 0, allow: [], ...o });

// ── the helper: a copy with its own guests.json, and a pretend browser at the other end of its pipe ──
const home = mkdtempSync(join(tmpdir(), "rx-guest-")), LINK = join(home, "roxtra-mcp", "link-0123456789abcdef");
cpSync(new URL("../../src/features/mcp/helper/", import.meta.url), home, { recursive: true });
mkdirSync(LINK, { recursive: true });
const pipe = process.platform === "win32" ? `\\\\.\\pipe\\rx-guest-${process.pid}` : join(home, "s");
let sent = [], reply = () => ({ ok: true, data: {} });
const browser = net.createServer((s) => { let t = ""; s.on("error", () => {}); s.on("data", (c) => { t += c; if (!t.endsWith("\n")) return; const m = JSON.parse(t); sent.push(m); s.end(JSON.stringify(reply(m)) + "\n"); }); });
await new Promise((ok) => browser.listen(pipe, ok));
writeFileSync(join(LINK, "bridge.json"), JSON.stringify({ pipe, token: "t" }));
after(() => { browser.close(); rmSync(home, { recursive: true, force: true }); });
const from = (f) => import(pathToFileURL(join(home, f)).href);
const { guestDesk, toolsFor, readGuests } = await from("oc/guest.mjs"), { LIVE, TOOLS } = await from("tools/all.mjs"), { SWITCHES, GUEST } = await from("tools/guest.mjs"), { READS } = await from("tools/shared.mjs");
const setGuests = (...guests) => writeFileSync(join(home, "guests.json"), JSON.stringify({ guests }), { mode: 0o600 });
const desk = guestDesk("partner");

// ── the worker, with pretend tool groups ──
let store, calls, signedIn, login, wire;
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
beforeEach(() => {
  store = {}; calls = []; sent = []; signedIn = ME; login = "login-a"; wire = {}; reply = () => ({ ok: true, data: {} });
  globalThis.chrome = { runtime: { id: "ext" }, cookies: { get: async () => ({ value: login }) }, storage: { session: area(), local: {
    get: async (k) => structuredClone(k in store ? { [k]: store[k] } : {}), set: async (o) => { await new Promise((r) => setTimeout(r, 2)); Object.assign(store, structuredClone(o)); } } } };
  globalThis.__accounts = new Proxy({}, { get: (_, k) => async () => { calls.push(["accounts." + k]); return {}; } });
  const group = async (op, p) => { calls.push([op, p]); return { ok: true, data: {} }; };
  globalThis.__groups = { other: group, group, roblox: group, users: group, universes: group, apikeys: group, dev: group, preview: async (op, p) => { calls.push([op, p]); return {}; } };
  globalThis.fetch = async (url, init = {}) => {
    const key = `${init.method ?? "GET"} ${new URL(url).pathname}`; calls.push([key]);
    if (key === "GET /v1/users/authenticated") return json({ id: signedIn, name: "Shared" });
    if (!wire[key]) throw new Error("unexpected " + key);
    return wire[key](init);
  };
});
const MORE = `export { guestCall } from "./features/mcp/worker/call"; export { linesOf } from "./features/mcp/worker/log";`;
const Stub = await loadOld({ groups: true, more: MORE });
const ask = (W, guest, op, params, connected = () => true) => W.guestCall({ guest, op, params }, connected);
const tool = async (name, args) => { const r = await desk.call(name, args); return r.structuredContent; };

// ── what is open: written down here by hand, apart from the table in the code ──
const NEVER = /^(?:accounts|apikeys|roblox)\.|^ops\.(?:datastores|memorystore|luau|bans|secrets|webhooks|ads)\b|^eco\.watch\b|^create\.upload:upload$|^create\.creator_store:(?:get|publish|update)$|^create\.cloud_assets:(?:operation|get|download|quotas)$|^exp\.places:instance|translate_text|^ops\.servers:(?:test_get|server_task)$|^ops\.analytics:(?:query|result|dimension_values|benchmarks)$|cloud_list|privacy|security_get/;
const words = (s) => s.trim().split(/\s+/), many = (op, s) => words(s).map((a) => `${op}:${a}`);
const OPEN_WRITES = [
  "group.acceptJoin", "batch", ...many("create.creations", "folder_create folder_rename folder_add folder_remove"), ...many("eco.buy", "buy buy_resale"), ...many("eco.inventory", "collection_add collection_remove"),
  ...many("eco.private_servers", "create update rotate_link access"), ...many("eco.favorites", "item_add item_remove game_favorite game_unfavorite vote follow_game unfollow_game"),
  ...many("social.friends", "send_request accept decline follow unfollow block unblock alias_set"), ...many("social.avatar", "wear remove body_colors scales rig emotes thumbnail_camera redraw"),
  ...many("social.outfits", "create update wear pin unpin look_update"), ...many("social.profile", "theme_set locale_set"), ...many("social.group_settings", "notification_pref primary_set primary_clear"), "social.group_moderation:decline_join",
];
const BY = {
  trades: many("eco.trades", "send counter accept decline cancel value_settings_set"), payouts: many("eco.group_payouts", "one_time"),
  selling: ["create.creations:bundle_create", "eco.inventory:sell", "eco.inventory:unsell", ...many("create.listing", "publish update unschedule rename restock bulk_update"),
    ...many("exp.game_store", "pass_create pass_update product_create product_update gifting_set subscription_update commerce_status affiliate_create affiliate_update")],
  deleting: ["create.creations:folder_delete", "create.badge:delete_owned", "eco.inventory:delete_item", "social.friends:unfriend", "social.outfits:delete", "social.outfits:look_delete"],
  kicking: ["group.exile", ...many("social.group_moderation", "ban unban")], joining: ["group.join"],
  roles: ["group.createRole", "group.updateRole", "group.setRolePermissions", "group.setMemberRole", "social.group_settings:settings_set", ...many("create.cloud_assets", "share_grant share_revoke"),
    ...many("exp.collaborators", "grant revoke change teamcreate_remove playtesters_add playtesters_remove"), ...many("social.group_moderation", "keyword_add keyword_update relationship_request relationship_accept relationship_decline relationship_remove")],
  games: [...many("exp.experience", "update place_update activate deactivate start_place_set start_place_clear rating_submit age_restriction_set geo_restriction_set create add_place"), ...many("exp.experience_media", "thumbnails_order home_personalize"),
    "exp.places:revert", "exp.collaborators:teamcreate_set", ...many("exp.localization", "set_languages source_language_set name_description_set auto_set table_update"), ...many("create.badge", "create update reorder"), ...many("create.cloud_assets", "deep_copy set_package_note"),
    ...many("exp.experience_comms", "template_create template_update template_archive event_create event_update"), ...many("ops.servers", "shutdown_one matchmaking_set"), ...many("ops.configs", "draft_update publish restore experiment_create experiment_schedule experiment_start experiment_complete")],
  messages: [...many("social.messages", "chats chat_unread chat_mark_read chat_messages chat_send inbox inbox_get inbox_mark notifications notifications_unread notifications_clear creator_notifications creator_notifications_read"), ...many("create.creations", "appeal_item appeal_metadata"),
    ...many("social.profile", "display_name_set about_set promotion_channels_set"), ...many("social.group_settings", "shout description social_link_add social_link_update"), ...many("social.group_moderation", "announcement_draft announcement_publish announcement_update")],
};
const PAIRS = {
  "selling deleting": ["create.listing:delist_permanently", "exp.game_store:pass_revoke"], "games deleting": [...many("exp.experience_media", "thumbnail_delete home_delete"), "exp.experience_comms:event_delete"],
  "games messages": ["exp.experience_comms:update_publish"], "messages deleting": ["social.group_settings:social_link_delete", "social.group_moderation:announcement_delete"], "roles deleting": ["social.group_settings:delete_role", "social.group_moderation:keyword_delete"],
};
/** Every call there is: a tool, or a tool and one of its actions. */
const ALL = [...LIVE.values()].flatMap((d) => (d.schema.properties.action?.enum ?? [null]).map((a) => ({ d, a, id: d.op + (a ? `:${a}` : "") })));
const isRead = ({ d, a }) => d.readOnly || (READS[d.tool.name.slice(7)] ?? "").replaceAll("!", "").split(" ").includes(a);
/** Arguments that pass the schema, so a refusal can only come from the guest rules. */
const value = (k, s) => s.enum?.[0] ?? { integer: s.minimum ?? 1, number: 1, boolean: true, array: [], object: {}, string: "11111111-1111-1111-1111-111111111111".slice(0, s.maxLength ?? 36) }[s.type] ?? 1;
const args = ({ d, a }) => a ? { action: a } : d.op === "batch" ? { steps: [{ op: "group.info", params: { groupId: 7 } }] } : Object.fromEntries((d.schema.required ?? []).map((k) => [k, value(k, d.schema.properties[k])]));

// Break: open one more action, give a switch one more, forget a check in the helper or in the worker.
test("every call there is, as a new guest, with each switch alone, and with two: refused twice, or let through", async () => {
  const said = new Set([...OPEN_WRITES, ...Object.values(BY).flat(), ...Object.values(PAIRS).flat()]), ids = new Set(ALL.map((c) => c.id));
  for (const id of said) assert.ok(ids.has(id), `${id} exists`);
  assert.deepEqual(Object.keys(BY).sort(), Object.keys(SWITCHES).sort()); assert.ok(ALL.length > 390, String(ALL.length));
  const reads = ALL.filter((c) => isRead(c) && !NEVER.test(c.id) && !BY.messages.includes(c.id)).map((c) => c.id);
  const sets = [[], ...Object.keys(SWITCHES).map((k) => [k]), ...Object.keys(PAIRS).map((k) => k.split(" ")), Object.keys(SWITCHES)];
  for (const allow of sets) {
    const open = new Set([...reads, ...OPEN_WRITES, ...allow.flatMap((k) => BY[k]), ...Object.entries(PAIRS).filter(([k]) => k.split(" ").every((x) => allow.includes(x))).flatMap(([, v]) => v)]);
    setGuests(G({ allow }));
    const shown = new Map(toolsFor(allow).map((t) => [t.name, t]));
    for (const c of ALL) {
      const may = open.has(c.id), at = `${c.id} with ${allow.join("+") || "nothing"} on`, p = args(c);
      sent = []; await tool(c.d.tool.name, p);
      const told = sent.length > 0; // the helper asked the browser
      if (!may) assert.ok(!told, `helper: ${at} must be refused`);
      const t = shown.get(c.d.tool.name);
      assert.equal(!!t && (!c.a || t.inputSchema.properties.action.enum.includes(c.a)), may, `tools/list: ${at}`);
      calls = []; const r = await ask(Stub, G({ allow }), c.d.op, p);
      assert.equal(r.code === "forbidden", !may, `worker: ${at}: ${JSON.stringify(r).slice(0, 200)}`);
      if (!may) assert.deepEqual(calls, [], `worker: ${at} reached something`);
    }
  }
});
test("the helper passes on what is open, with the guest and the tool's op, and no tool runs in its own process", async () => {
  setGuests(G({ allow: ["games"] }));
  for (const [name, a, op] of [["roxtra_group_info", { groupId: 7 }, "group.info"], ["roxtra_servers", { action: "list_public", placeId: 3 }, "ops.servers"], ["roxtra_play", { action: "presence", userIds: [1] }, "social.play"], ["roxtra_places", { action: "revert", placeId: 3, versionNumber: 2 }, "exp.places"]]) {
    sent = []; assert.notEqual((await tool(name, a)).ok, false, name);
    assert.deepEqual(sent.map((m) => [m.op, m.params]), [["guest", { guest: G({ allow: ["games"] }), op, params: a }]]);
  }
});
// Break: compare names loosely, look a name up in a plain object, or let an unlisted tool through.
test("unknown tools, odd letter case and tricky names are refused on both sides", async () => {
  setGuests(G({ allow: Object.keys(SWITCHES) })); const all = G({ allow: Object.keys(SWITCHES) });
  for (const name of ["roxtra_new_tool", "Roxtra_Group_Info", "ROXTRA_ROBLOX_FETCH", "roxtra_accounts_export ", "__proto__", "constructor", "", "roxtra_inspect_roles", "roxtra_compare_roles"]) assert.equal((await tool(name, {})).code, "forbidden", name);
  for (const op of ["group.new", "Group.Info", "ACCOUNTS.EXPORT", "accounts.export ", "__proto__", "constructor", "toString", "", "file.chunk", "meta.log", "meta.capabilities", "guest", "guest.gone"]) assert.equal((await ask(Stub, all, op, { groupId: 7, action: "get" })).code, "forbidden", op);
  for (const action of ["Upload", "status ", "UPLOAD", "constructor", "", ["status"], { toString: "status" }, null, undefined]) {
    assert.equal((await tool("roxtra_upload", { action })).code, "forbidden"); assert.equal((await ask(Stub, all, "create.upload", { action })).code, "forbidden", JSON.stringify(action));
  }
  assert.deepEqual([sent, calls], [[], []]);
});
// Break: check a batch only by its own name, or a step only by `op`.
test("a forbidden step inside a batch stops the whole batch before anything runs", async () => {
  const good = { op: "group.info", params: { groupId: 7 } };
  for (const bad of [{ op: "group.exile", params: { groupId: 7, userId: 5 } }, { tool: "roxtra_group_exile", params: { groupId: 7, userId: 5 } }, { op: "accounts.export", params: {} }, { tool: "roxtra_accounts_export", params: {} }, { op: "eco.buy", params: { action: "buy", id: 1 } },
    { op: "Group.Info", params: { groupId: 7 } }, { op: "batch", params: { steps: [good] } }, { op: "group.info", tool: "roxtra_group_exile", params: { groupId: 7 } }, { params: {} }, null, "group.info", { op: "group.info" }]) {
    setGuests(G()); const steps = [good, bad];
    assert.equal((await tool("roxtra_batch", { steps })).code, "forbidden", JSON.stringify(bad)); assert.equal((await ask(Stub, G(), "batch", { steps })).code, "forbidden", JSON.stringify(bad));
  }
  assert.deepEqual([sent, calls], [[], []]);
  const own = { op: "group.createRole", params: { groupId: 7, name: "x", rank: 2, usingGroupFunds: { $ref: "steps.0.data.x" } } };
  assert.match((await ask(Stub, G({ allow: ["roles"] }), "batch", { steps: [good, own] })).error, /payouts/);
  assert.equal((await ask(Stub, G({ allow: ["kicking"] }), "batch", { steps: [good, { op: "group.exile", params: { groupId: 7, userId: 5 } }] })).ok, true);
});
// Break: let arguments or the environment choose the account, the guest or the limits; let a path or a key through.
test("nothing a guest sends changes who they are, and files, keys, codes and force are closed", async () => {
  setGuests(G(), { ...G({ allow: Object.keys(SWITCHES), robuxPerDay: 9e4 }), name: "other" });
  for (const extra of [{ account: 1 }, { guest: "other" }, { guest: { name: "other", allow: ["trades"] } }, { name: "other" }, { allow: ["trades"] }, { robuxPerDay: 5 }, { level: "owner" }, { userId: 1 }]) assert.equal((await tool("roxtra_group_info", { groupId: 7, ...extra })).ok, false, JSON.stringify(extra));
  assert.deepEqual(sent, []);
  await Stub.guestCall({ guest: G(), op: "group.info", params: { groupId: 7, guest: { name: "other" }, account: 1 } }, () => true);
  assert.equal((await Stub.linesOf("other")).length, 0); assert.equal((await Stub.linesOf("partner"))[0].guest, "partner");
  const all = G({ allow: Object.keys(SWITCHES) }); setGuests(all); sent = []; calls = [];
  for (const k of ["file", "savePath", "passwordFile", "password", "passphrase", "apiKeyId", "savedAccounts", "twoStepCode", "force"]) for (const v of ["/etc/passwd", false, null, 0]) {
    assert.equal((await tool("roxtra_upload", { action: "preflight", assetType: "Shirt", [k]: v })).code, "forbidden", k); assert.equal((await ask(Stub, all, "create.upload", { action: "preflight", [k]: v })).code, "forbidden", k);
  }
  assert.deepEqual([sent, calls], [[], []]);
});
test("group funds, prices of games and Robux in a trade need more than the tool's own switch", async () => {
  const no = async (allow, op, p, why) => { const r = await ask(Stub, G({ allow }), op, p); assert.equal(r.code, "forbidden", JSON.stringify(p)); assert.match(r.error, why); };
  await no(["roles"], "group.createRole", { groupId: 7, name: "x", rank: 2, usingGroupFunds: true }, /payouts/);
  await no(["games"], "create.badge", { action: "create", universeId: 1, name: "x", paymentSource: "Group" }, /payouts/);
  await no(["selling"], "create.listing", { action: "publish", assetId: 1, groupId: 7 }, /payouts/);
  await no(["games"], "exp.experience", { action: "update", universeId: 1, settings: { price: 5 } }, /selling/);
  for (const robuxGive of [1, "1", null, -1]) await no(["trades"], "eco.trades", { action: "send", userId: 5, robuxGive }, /never give Robux/);
  assert.equal((await ask(Stub, G({ allow: ["trades"] }), "eco.trades", { action: "send", userId: 5, robuxGive: 0 })).ok, true);
});
// Break: skip the look at guests.json for a chat that is already open, or let a damaged file mean "no limits".
test("a removed guest with an open chat gets nothing, and so does everybody while the list is damaged", async () => {
  setGuests(G()); assert.notEqual((await tool("roxtra_group_info", { groupId: 7 })).code, "forbidden");
  const file = join(home, "guests.json");
  for (const text of ['{"guests":[]}', "", "null", "{", '{"guests":[null]}', JSON.stringify({ guests: [G({ allow: ["everything"] })] }), JSON.stringify({ guests: [G({ robuxPerDay: null })] }), JSON.stringify({ guests: [G(), G()] })]) {
    writeFileSync(file, text); sent = [];
    for (const t of ["roxtra_group_info", "roxtra_status", "roxtra_help"]) assert.equal((await tool(t, t === "roxtra_group_info" ? { groupId: 7 } : {})).code, "forbidden", text);
    assert.deepEqual(desk.tools(), []); assert.deepEqual(sent, []);
  }
  if (process.platform !== "win32") { setGuests(G()); (await import("node:fs")).chmodSync(file, 0o666); assert.throws(() => readGuests(file), /chmod 600/); (await import("node:fs")).chmodSync(file, 0o600); }
  for (const guest of [null, "partner", {}, G({ account: "77" }), G({ allow: "trades" }), G({ allow: ["constructor"] }), G({ robuxPerDay: -1 }), G({ name: "../x" })]) assert.equal((await ask(Stub, guest, "group.info", { groupId: 7 })).code, "forbidden");
  assert.deepEqual(calls, []);
});
test("the short list: smaller, without file arguments, and the owner's own list is untouched", async () => {
  const mine = toolsFor([]), names = mine.map((t) => t.name);
  assert.ok(names.length < TOOLS.length - 15 && names.includes("roxtra_help"), String(names.length));
  for (const t of mine) for (const k of ["file", "savePath", "passwordFile", "apiKeyId", "twoStepCode", "force"]) assert.ok(!(k in t.inputSchema.properties), `${t.name} ${k}`);
  assert.ok(TOOLS.find((t) => t.name === "roxtra_upload").inputSchema.properties.file);
  setGuests(G()); const help = await tool("roxtra_help", {}); assert.doesNotMatch(JSON.stringify(help), /apikeys\.json|roxtra_accounts_export/);
});

// ── the worker with the real tool groups ──
const Real = await loadOld({ more: MORE });
const roles = G({ allow: ["roles"], robuxPerDay: 40 }), role = (name) => ({ groupId: 9, name, rank: 20, expectedPrice: 25 }), POST = "POST /v1/groups/9/rolesets/create";
const shop = (post = () => json({ id: 5 })) => { wire = { [POST]: post, "GET /v1/groups/9/roles": () => json({ roles: [] }), "GET /v1/groups/configuration/metadata": () => json({ roleConfiguration: { cost: 25 } }) }; };
const posts = () => calls.filter(([k]) => k === POST).length, spent = async (g = roles) => (await ask(Real, g, "guest.status", {})).data.robuxSpentToday;

// Break: look at the account only at the start of the chat, after the read cache, or not before a write that waited in line.
test("another account signed in: nothing is read or changed, also when it changes while a call waits", async () => {
  shop(); signedIn = 5; login = "login-b";
  for (const [op, p] of [["group.info", { groupId: 9 }], ["group.createRole", role("a")]]) { const r = await ask(Real, roles, op, p); assert.equal(r.code, "wrong_account"); }
  assert.deepEqual([...new Set(calls.map(([k]) => k))], ["GET /v1/users/authenticated"]);
  const s = await ask(Real, roles, "guest.status", {}); assert.equal(s.data.ready, false);
  signedIn = ME; login = "login-c"; calls = [];
  const plenty = { ...roles, robuxPerDay: 1000 }; // so only the account can stop the second one
  const first = ask(Real, plenty, "group.createRole", role("slow")), next = ask(Real, plenty, "group.createRole", { ...role("late"), rank: 21 });
  wire[POST] = async () => { signedIn = 5; login = "login-d"; return json({ id: 5 }); }; // somebody signs in to another account meanwhile
  await first; assert.notEqual((await next).ok, true); assert.equal(posts(), 1);
});
// Break: compare before the lock, forget jobs without an answer, count refused ones, or treat a missing price as 0.
test("the Robux limit: 0 by default, counted per day, and a payment without an answer counts", async () => {
  login = "login-e"; shop();
  assert.equal((await ask(Real, { ...roles, robuxPerDay: 0 }, "group.createRole", role("a"))).code, "limit_reached"); assert.equal(posts(), 0);
  assert.equal((await ask(Real, roles, "group.createRole", { groupId: 9, name: "a", rank: 20 })).code, "price_unknown"); assert.equal(posts(), 0);
  shop(() => json({ errors: [] }, 400)); await ask(Real, roles, "group.createRole", role("refused")); assert.equal(await spent(), 0, "Roblox refused it");
  shop(() => json({}, 504)); assert.equal((await ask(Real, roles, "group.createRole", role("lost"))).code, "unknown_outcome"); assert.equal(await spent(), 25);
  shop(); assert.equal((await ask(Real, roles, "group.createRole", role("more"))).code, "limit_reached"); assert.equal(posts(), 2);
  assert.equal((await ask(Real, { ...roles, name: "second" }, "group.createRole", role("other"))).ok, true, "each guest has their own limit");
  for (const j of Object.values(store["mcp.jobs"])) j.at -= 86_400_000;
  assert.equal(await spent(), 0); assert.equal((await ask(Real, roles, "group.createRole", role("tomorrow"))).ok, true);
});
test("two chats at once can't pass the limit, also when they reach the payment record at the same moment", async () => {
  login = "login-f"; shop();
  const r = await Promise.all(["a", "b", "c"].map((n, i) => ask(Real, roles, "group.createRole", { ...role(n), rank: 20 + i })));
  assert.deepEqual(r.map((x) => x.code ?? "ok").sort(), ["limit_reached", "limit_reached", "ok"]); assert.equal(posts(), 1);
  store = {};
  const both = await Promise.allSettled([1, 2].map((n) => Real.paymentLedger.reserve({ uid: ME, kind: "buy", target: `Asset:${n}`, quote: 25, since: Date.now() }, { id: `t${n}`, guest: { name: "partner", robux: 25, perDay: 40 } })));
  assert.deepEqual(both.map((x) => x.status).sort(), ["fulfilled", "rejected"]);
});
// Break: drop today's payments when the record is full: the limit would start again.
test("a full payment record keeps a guest's payments of today", async () => {
  const old = Object.fromEntries(Array.from({ length: 260 }, (_, i) => [`j${i}`, { id: `j${i}`, kind: "buy", state: "done", at: Date.now() - 1000 + i, creator: `user:${ME}`, ids: { target: `Asset:${i}` } }]));
  store["mcp.jobs"] = { ...old, first: { id: "first", kind: "buy", state: "done", at: Date.now() - 5000, creator: `user:${ME}`, ids: { target: "Asset:9999" }, guest: { name: "partner", robux: 30 } } };
  await Real.saveJob({ kind: "upload", state: "created" }); assert.ok(store["mcp.jobs"].first); assert.ok(Object.keys(store["mcp.jobs"]).length <= 200);
});
test("a payout counts for the limit too, and recurring ones are never possible", async () => {
  login = "login-g"; const g = G({ allow: ["payouts"], robuxPerDay: 40 });
  wire = { "GET /v1/groups/9/currency": () => json({ robux: 1000 }) };
  const elig = async (init, url) => json({ usersGroupPayoutEligibility: { 5: "Eligible" } }), was = globalThis.fetch;
  globalThis.fetch = async (u, i = {}) => { const { pathname } = new URL(u); calls.push([`${i.method ?? "GET"} ${pathname}`]); return pathname.includes("eligib") ? elig() : pathname.endsWith("/payouts") ? json({}) : pathname.includes("transaction-records") ? json({ data: [] }) : (calls.pop(), was(u, i)); };
  const pay = (amount) => ask(Real, g, "eco.group_payouts", { action: "one_time", groupId: 9, recipients: [{ userId: 5, amount }], expectedTotal: amount });
  assert.equal((await pay(41)).code, "limit_reached"); const r = await pay(30); assert.equal(r.ok, true, JSON.stringify(r)); assert.equal((await pay(30)).code, "limit_reached");
  assert.equal(calls.filter(([k]) => k.startsWith("POST") && k.endsWith("/payouts")).length, 1);
});
// Break: keep sending after the guest was cut off.
test("cut off in the middle of a long call: no new request goes out", async () => {
  login = "login-h"; let on = true, n = 0;
  globalThis.fetch = async (u, i = {}) => { const { pathname } = new URL(u); if (pathname.endsWith("/authenticated")) return json({ id: ME }); if (i.method && i.method !== "GET") { if (++n === 2) on = false; return json({}); } return json({ data: [{ user: { userId: 1 }, role: { id: 1 } }], roles: [{ id: 6, name: "r", rank: 3 }] }); };
  const r = await ask(Real, G({ allow: ["roles"] }), "group.setMemberRole", { groupId: 9, roleId: 6, userIds: [11, 12, 13, 14, 15, 16] }, () => on);
  assert.equal(r, null, "nobody is there to answer"); assert.equal(n, 2);
});
// Break: leave out who did it, show a guest the others, or let a guest's reads push out what they changed.
test("the activity list says which guest did it; each sees their own; reads can't push out changes", async () => {
  await new Promise((r) => setTimeout(r, 600)); store = {}; // the lists of the tests before this one are saved half a second late
  login = "login-i"; const S = await loadOld({ groups: true, more: MORE + "\nexport {};//log" });
  await ask(S, G({ allow: ["kicking"] }), "group.exile", { groupId: 7, userId: 55 });
  await ask(S, G({ allow: ["kicking"] }), "batch", { steps: [{ op: "group.exile", params: { groupId: 7, userId: 56 } }] });
  await ask(S, { ...G(), name: "second" }, "group.info", { groupId: 8 });
  for (let i = 0; i < 130; i++) await ask(S, G(), "group.info", { groupId: 100 + i });
  await new Promise((r) => setTimeout(r, 600));
  const log = store["mcp.log"]; assert.equal(log.length, 100);
  assert.deepEqual(log.filter((e) => e.undo !== undefined).map((e) => [e.tool, e.guest, e.target]), [["roxtra_group_exile", "partner", "community 7, user 55"], ["roxtra_batch", "partner", "group_exile community 7, user 56"]]);
  const lines = (await ask(S, { ...G(), name: "second" }, "guest.status", {})).data.activity; assert.ok(lines.every((e) => e.guest === "second"));
});
// Break: ignore the helper's word that the guest was cut off.
test("the browser stops a guest's call when the helper says they were cut off, and leaves the other calls alone", async () => {
  login = "login-j"; const event = () => { const ls = new Set(); return { addListener: (f) => ls.add(f), emit: (...a) => { for (const f of ls) f(...a); } }; };
  const port = { sent: [], onMessage: event(), onDisconnect: event(), postMessage(m) { port.sent.push(m); if (m.reqId) queueMicrotask(() => port.onMessage.emit({ ok: true, connected: true, reqId: m.reqId })); }, disconnect() {} };
  store["mcp.connected"] = true; chrome.runtime.connectNative = () => port; chrome.permissions = { contains: async () => true };
  const S = await loadOld({ groups: true, more: MORE + `\nexport { mcpStart } from "./features/mcp/gate";` }); await S.mcpStart();
  let next, out = 0; globalThis.fetch = async (u) => { if (new URL(u).pathname.endsWith("/authenticated")) return json({ id: ME }); out++; return json({}); };
  const steps = async (op, p, f) => { await f("https://groups.roblox.com/v1/x", {}); await new Promise((r) => { next = r; }); await f("https://groups.roblox.com/v1/x", {}); return { ok: true, data: {} }; };
  globalThis.__groups.group = steps;
  const until = async (fn) => { for (let i = 0; i < 300 && !fn(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(fn()); };
  const call = (id) => port.onMessage.emit({ type: "rpc", id, op: "guest", params: { guest: G(), op: "group.info", params: { groupId: out + 1 } } });
  call("one"); await until(() => next); port.onMessage.emit({ type: "rpc", id: "one-gone", op: "guest.gone", params: { id: "one" } }); next(); await new Promise((r) => setTimeout(r, 50)); assert.equal(out, 1);
  next = null; call("two"); await until(() => next); next(); await until(() => port.sent.some((m) => m.id === "two" && m.ok)); assert.equal(out, 3);
});
