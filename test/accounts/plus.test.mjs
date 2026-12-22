// What 0.8.0's tests did not cover, or got wrong. Every login here is made up.
import assert from "node:assert/strict";
import fs from "node:fs";
import { beforeEach, test } from "node:test";
import { fakeChrome, later, load } from "../kit.mjs";

const fixture = JSON.parse(fs.readFileSync(new URL("./vault-0.8.0.json", import.meta.url), "utf8"));
const V = await load("", { code: `export * from "./features/accounts/vault/crypto"; export * from "./features/accounts/vault/format";` });
const PASS = "made-up passphrase", login = (t) => "_|SYNTHETIC-NOT-A-LOGIN|_" + t.repeat(30);
const PEOPLE = { Aa01: 101, Bb02: 102, Cc03: 103, Ab11: 101 }; // Ab11: account 101 after Roblox renewed its login
const who = (value) => { const id = Object.entries(PEOPLE).find(([t]) => value === login(t))?.[1]; return id ? { id, name: "user" + id, displayName: "User " + id } : null; };
const { lock, key } = await V.makeLock(PASS, 2000);
const rec = async (tag, extra = {}) => { const userId = PEOPLE[tag], id = `account0${userId}`; return { id, userId, name: "user" + userId, displayName: "User " + userId, avatar: "", label: "", color: "#888888", added: 1, enc: await V.seal(key, login(tag), id), ...extra }; };
const vaultOf = async (...accounts) => ({ v: 1, accounts, lock });
const PAGE = { id: "roxtra-test", url: "chrome-extension://roxtra-test/options/accounts.html", frameId: 0 };

let jar, W, calls, fail, answer, reloaded; // jar: the login in the browser. fail(step): throws to act as a worker that died there
const cookie = (tag) => ({ name: ".ROBLOSECURITY", value: login(tag), domain: ".roblox.com", path: "/", sameSite: "lax" });
const local = () => chrome.storage.local.data, session = () => chrome.storage.session.data;
const send = (op, extra = {}, sender = PAGE) => W.handle({ op, ...extra }, sender);
const boot = async () => { W = await load("features/accounts/worker/ops.ts", { worker: true }); await W.start(); };
beforeEach(async () => {
  fakeChrome({ local: { "rx.accounts": await vaultOf(await rec("Aa01"), await rec("Bb02")) }, session: { "rx.accounts.key": key } });
  jar = cookie("Aa01"); calls = 0; fail = () => {}; answer = () => { const w = who(jar?.value); return w ? Response.json(w) : new Response("{}", { status: 401 }); }; reloaded = [];
  chrome.cookies = {
    get: async () => { fail("get"); return jar; }, set: async (c) => { fail("set"); jar = { ...jar, ...c }; fail("set done"); return jar; }, remove: async () => { fail("remove"); jar = null; fail("remove done"); },
  };
  chrome.tabs = { query: async () => [{ id: 1 }, { id: 2, incognito: true }], reload: async (id) => { reloaded.push(id); }, create: async () => {}, update: async () => {} };
  chrome.webNavigation = { getFrame: async () => null };
  globalThis.fetch = async (url) => { if (String(url).includes("thumbnails")) return Response.json({ data: [] }); calls++; fail("ask"); return answer(); };
  await boot();
});

test("a vault saved by 0.8.0: unlock with its passphrase, then switch to a login in it", async () => {
  local()["rx.accounts"] = structuredClone(fixture.stored); delete session()["rx.accounts.key"];
  assert.equal((await send("state", { check: false })).unlocked, false);
  assert.equal((await send("unlock", { pass: "made-up" })).code, "wrong");
  assert.equal((await send("unlock", { pass: fixture.passphrase })).ok, true);
  const to = fixture.stored.accounts.find((a) => a.userId === 102), r = await send("switch", { id: to.id });
  assert.equal(r.ok, true, r.error); assert.equal(jar.value, fixture.logins[102]);
  assert.equal(local()["rx.accounts"].accounts.length, 2);
});

// Breaks when any change writes over a vault it could not read. In 0.8.0 the next passphrase then made every login unreadable for good.
const WRITES = [["setLock", { pass: PASS }], ["changeLock", { old: PASS, pass: PASS + "2" }], ["saveCurrent"], ["preview", { cookie: login("Cc03") }], ["patch", { id: "account0101", label: "x" }], ["move", { id: "account0101", dir: 1 }],
  ["remove", { id: "account0101" }], ["dropUnreadable"], ["exportAll"], ["importAll", { text: JSON.stringify({ format: "roxtra-accounts", accounts: [{ userId: 103, name: "c", cookie: login("Cc03") }] }) }], ["switch", { id: "account0102" }]];
test("a vault we can't read: every operation refuses and nothing changes; only Erase works", async () => {
  const good = local()["rx.accounts"];
  for (const [why, vault] of [["newer version", { ...good, v: 2 }], ["broken lock", { ...good, lock: { ...lock, salt: "" } }], ["no lock", { ...good, lock: undefined }], ["no list", { v: 1, lock }], ["null", null]]) {
    local()["rx.accounts"] = structuredClone(vault);
    const was = JSON.stringify([local(), session(), jar]);
    for (const [op, m] of WRITES) assert.equal((await send(op, m)).code, "damaged", `${why}: ${op}`);
    assert.equal((await send("state")).code, "damaged", why);
    await assert.rejects(W.mcp.list({ check: false }), { code: "damaged" }, "MCP must not say there are no accounts");
    assert.equal(JSON.stringify([local(), session(), jar]), was, `${why}: something changed`);
  }
  assert.equal((await send("wipe")).ok, true); assert.equal("rx.accounts" in local(), false);
});
test("a vault we can't read next to a cut-off check still has a way out", async () => {
  local()["rx.accounts"].v = 2; local()["rx.accounts.restore"] = { had: true, target: "x", enc: { iv: "AAAA", ct: "AAAA" } };
  await boot();
  assert.equal((await send("wipe")).code, "restore");
  const s = await send("state"); assert.equal(s.pendingRecovery, true, s.error); assert.equal(typeof s.resetTicket, "string");
  const was = jar; assert.equal((await send("resetRecovery", { ticket: s.resetTicket })).ok, true);
  assert.deepEqual([local()["rx.accounts"], local()["rx.accounts.restore"], jar], [undefined, undefined, was]);
});
test("a record we can't read survives every operation until the user drops it", async () => {
  const odd = { id: "Not-Ours", userId: 777, enc: await V.seal(key, login("Zz99"), "Not-Ours"), later: true }, there = () => local()["rx.accounts"].accounts.find((a) => a.id === odd.id);
  local()["rx.accounts"].accounts.unshift(odd);
  assert.equal((await send("state", { check: false })).unreadable, 1);
  jar = cookie("Cc03");
  for (const [op, m] of [["saveCurrent"], ["patch", { id: "account0101", label: "x" }], ["move", { id: "account0101", to: 2 }], ["switch", { id: "account0102" }], ["remove", { id: "account0101" }]]) {
    const r = await send(op, m); assert.equal(r.ok, true, `${op}: ${r.error}`); assert.deepEqual(there(), odd, op);
  }
  assert.equal((await send("changeLock", { old: PASS, pass: PASS + "2" })).ok, true);
  assert.equal(await V.unseal(session()["rx.accounts.key"], there().enc, "Not-Ours"), login("Zz99"), "a new passphrase takes it along");
  assert.equal((await send("dropUnreadable")).ok, true); assert.equal(there(), undefined); assert.equal(local()["rx.accounts"].accounts.length, 2);
});
test("one login that won't open: export gives the rest and names it, a new passphrase refuses and changes nothing", async () => {
  local()["rx.accounts"].accounts[1].enc = await V.seal(key, login("Bb02"), "account0999");
  const x = await send("exportAll"); assert.equal(x.ok, true); assert.equal(x.count, 1); assert.deepEqual(x.skipped, ["User 102"]); assert.ok(x.text.includes(login("Aa01")));
  const was = JSON.stringify([local(), session()]), c = await send("changeLock", { old: PASS, pass: PASS + "2" });
  assert.equal(c.code, "damaged"); assert.match(c.error, /User 102/); assert.equal(JSON.stringify([local(), session()]), was);
  const s = await send("switch", { id: "account0102" }); assert.equal(s.code, "damaged"); assert.equal(jar.value, login("Aa01"));
  await chrome.storage.local.set({ "roxtra.settings": { "streamer.preset": "streaming" } }); // breaks when a name is read out on a stream
  for (const [op, m] of [["changeLock", { old: PASS, pass: PASS + "2" }], ["switch", { id: "account0102" }]]) { const r = await send(op, m); assert.equal(r.code, "damaged"); assert.doesNotMatch(r.error, /User 102/, op); }
  await send("remove", { id: "account0102" }); assert.equal((await send("changeLock", { old: PASS, pass: PASS + "2" })).ok, true);
});

// Breaks when the worker can die somewhere in a switch and leave neither the old nor the new login behind, or a marker nobody can clear.
test("the worker dies after any step of a switch or a check: a restart always ends with a login that was really somebody's", async () => {
  const start = structuredClone(local()); let deaths = 0;
  for (const op of [["switch", { id: "account0102" }], ["preview", { cookie: login("Cc03") }]]) for (let n = 1; n < 60; n++) {
    for (const k of Object.keys(local())) delete local()[k];
    Object.assign(local(), structuredClone(start)); jar = cookie("Aa01"); await boot();
    let step = 0, dead = false;
    const area = chrome.storage.local, { set, remove } = area, die = () => { if (dead || ++step === n) { dead = true; throw new Error("worker gone"); } };
    fail = die; area.set = async (o) => { die(); await set(o); }; area.remove = async (k) => { die(); await remove(k); };
    const r = await send(...op);
    fail = () => {}; Object.assign(area, { set, remove });
    if (!dead) { assert.equal(r.ok, true, r.error); assert.ok(n > 8, "(control) there were steps to die in"); break; }
    deaths++; await later();
    await boot();
    const s = await send("state"), at = `${op[0]}, step ${n}`;
    assert.ok(jar, `${at}: signed out`);
    if (s.recovery) { assert.equal(s.recovery.canRestore, true, at); assert.equal((await send("resolveRecovery", { ticket: s.recovery.ticket, action: "restore" })).ok, true, at); }
    else assert.equal(s.ok, true, `${at}: ${s.error}`);
    assert.ok([login("Aa01"), ...(op[0] === "switch" ? [login("Bb02")] : [])].includes(jar.value), `${at}: a login nobody chose stayed in the browser`);
    assert.equal("rx.accounts.restore" in local(), false, at); assert.equal(typeof await W.mcp.loginMark(), "string", at);
    assert.equal(local()["rx.accounts"].accounts.length, 2, at);
  }
  assert.ok(deaths > 16, `only ${deaths} deaths`);
});

test("a check saves a login Roblox renewed, but only for a checked account, unlocked, and when it stayed in place", async () => {
  const saved = async () => V.unseal(key, local()["rx.accounts"].accounts[0].enc, "account0101"), old = structuredClone(local()["rx.accounts"]);
  jar = cookie("Ab11");
  delete session()["rx.accounts.key"]; await send("state"); assert.equal(await saved(), login("Aa01"), "locked");
  session()["rx.accounts.key"] = key;
  local()["rx.accounts"].accounts[0].unverified = true; await send("state"); assert.equal(await saved(), login("Aa01"), "from a file, not checked");
  local()["rx.accounts"] = structuredClone(old); answer = () => { jar = cookie("Cc03"); return Response.json(who(login("Ab11"))); };
  await send("state"); assert.equal(await saved(), login("Aa01"), "somebody else signed in during the check"); assert.equal(await V.unseal(key, local()["rx.accounts"].accounts[0].enc, "account0101"), login("Aa01"));
  jar = cookie("Ab11"); answer = () => Response.json(who(jar.value));
  const s = await send("state"); assert.equal(s.current.userId, 101); assert.equal(await saved(), login("Ab11"));
  assert.equal(local()["rx.accounts"].accounts.length, 2);
});
test("the list comes without a request, with a guess who is signed in; locked it gives no guess", async () => {
  let s = await send("state", { check: false }); assert.deepEqual([s.likely, s.current, s.accounts.length, calls], [101, null, 2, 0]);
  jar = cookie("Cc03"); s = await send("state", { check: false }); assert.deepEqual([s.likely, s.signedIn], [undefined, true]);
  jar = cookie("Aa01"); await send("lockNow"); s = await send("state", { check: false }); assert.deepEqual([s.likely, s.unlocked, calls], [undefined, false, 0]);
});
test("labels, order and remove work while locked", async () => {
  await send("lockNow");
  assert.equal((await send("patch", { id: "account0101", label: "Main" })).accounts[0].label, "Main");
  assert.deepEqual((await send("move", { id: "account0101", to: 1 })).accounts.map((a) => a.userId), [102, 101]);
  assert.equal((await send("move", { id: "account0101", to: "1" })).code, "bad");
  assert.deepEqual((await send("remove", { id: "account0102" })).accounts.map((a) => a.userId), [101]);
});
test("a cookie that was checked can be saved for 5 minutes", async () => {
  const p = await send("preview", { cookie: login("Cc03") }); assert.equal(p.ok, true, p.error); assert.equal(jar.value, login("Aa01"));
  session()["rx.accounts.pending"].t -= 5 * 60_000 + 1;
  assert.equal((await send("confirmAdd", { ticket: p.ticket })).code, "expired"); assert.equal(local()["rx.accounts"].accounts.length, 2);
});
test("incognito: refused, and its tabs are left alone", async () => {
  const was = JSON.stringify([local(), session(), jar]);
  for (const op of Object.keys(W.OPS).filter((o) => o !== "addAnother")) assert.equal((await send(op, { id: "account0102", pass: PASS }, { ...PAGE, tab: { id: 9, incognito: true } })).code, "private", op);
  assert.equal(JSON.stringify([local(), session(), jar]), was);
  assert.equal((await send("switch", { id: "account0102" })).ok, true); assert.deepEqual(reloaded, [1]);
});
test("MCP: export without logins works while locked; recovery status changes nothing", async () => {
  await send("lockNow");
  const x = await W.mcp.exportAll({ includeCookies: false }); assert.equal(x.count, 2); assert.equal(JSON.stringify(x).includes("SYNTHETIC"), false);
  await assert.rejects(W.mcp.exportAll(), { code: "locked" });
  await send("unlock", { pass: PASS });
  // a check that was cut off after our own write: a restart would undo it, "status" only says so
  const target = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(login("Bb02"))))].map((b) => b.toString(16).padStart(2, "0")).join("");
  delete session()["rx.accounts.key"]; local()["rx.accounts.restore"] = { had: true, target, enc: await V.seal(key, login("Aa01"), "restore:" + target) }; jar = cookie("Bb02");
  await boot(); session()["rx.accounts.key"] = key;
  const was = JSON.stringify([local(), jar]), s = await W.mcp.recovery("status");
  assert.deepEqual([s.recovering, s.unlocked, s.canRestore, s.signedIn], [true, true, true, true]); assert.equal(JSON.stringify([local(), jar]), was);
  assert.equal((await W.mcp.recovery("restore")).resolved, true); assert.equal(jar.value, login("Aa01"));
});
test("nothing is ever answered that contains a login, except the export", async () => {
  for (const op of Object.keys(W.OPS).filter((o) => o !== "exportAll")) {
    const r = await send(op, { id: "account0102", pass: PASS, old: PASS, dir: 1, cookie: login("Cc03"), text: "{}", ticket: "x" });
    assert.equal(/SYNTHETIC/.test(JSON.stringify(r)), false, op);
  }
});
test("after a cut-off check another sign-in was seen: signing in to the checked account later is the user's own, never undone", async () => {
  const target = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(login("Bb02"))))].map((b) => b.toString(16).padStart(2, "0")).join("");
  local()["rx.accounts.restore"] = { had: true, target, enc: await V.seal(key, login("Aa01"), "restore:" + target) };
  jar = cookie("Cc03"); await boot();
  jar = cookie("Bb02"); await boot();
  const s = await send("state");
  assert.equal(jar.value, login("Bb02")); assert.equal(s.recovery?.canRestore, true);
});

// ── from the review of 2026-12-21. 0.8.0 had all five ──
const saved = async (i, k = key) => { const a = local()["rx.accounts"].accounts[i]; return V.unseal(k, a.enc, a.id); };
/** Roblox renews the login of one person while it answers. */
const renewing = (from, to) => { answer = () => { const w = who(jar?.value); if (jar?.value === login(from)) jar = cookie(to); return w ? Response.json(w) : new Response("{}", { status: 401 }); }; };

test("MCP with force: a login Roblox renewed for a saved account is saved before it is replaced; an unsaved one may go", async () => {
  jar = cookie("Ab11");
  assert.equal((await W.mcp.switchTo({ id: "account0102", force: true })).userId, 102);
  assert.equal(await saved(0), login("Ab11")); assert.equal(jar.value, login("Bb02"));
  jar = cookie("Cc03");
  await assert.rejects(W.mcp.switchTo({ id: "account0102" }), (e) => e.code === "unsaved"); assert.equal(jar.value, login("Cc03"));
  assert.equal((await W.mcp.switchTo({ id: "account0101", force: true })).userId, 101); assert.equal(jar.value, login("Ab11"));
});
test("a pasted login that Roblox renews during its check never stays signed in, and the newer one is what gets saved", async () => {
  local()["rx.accounts"].accounts.shift(); // account 101 is not saved here
  for (const before of [null, cookie("Bb02")]) {
    jar = before; renewing("Aa01", "Ab11");
    const p = await send("preview", { cookie: login("Aa01") }); assert.equal(p.ok, true, p.error);
    assert.equal(jar?.value, before?.value, "the browser has the login it had"); assert.equal(local()["rx.accounts.restore"], undefined);
    assert.equal((await send("confirmAdd", { ticket: p.ticket })).ok, true);
    assert.equal(await saved(1), login("Ab11")); local()["rx.accounts"].accounts.pop();
  }
});
test("a cut-off switch, and the old account is still there with a renewed login: kept and saved, never offered to be put back", async () => {
  const cutOff = async (now) => { jar = cookie(now); local()["rx.accounts.restore"] = { had: true, manual: true, target: "x", enc: await V.seal(key, login("Aa01"), "restore:x") }; await boot(); };
  await cutOff("Ab11");
  assert.ok(local()["rx.accounts.restore"], "control: still unfinished after the start");
  const s = await send("state"); assert.equal(s.recovery, undefined); assert.equal(s.current.userId, 101);
  assert.equal(jar.value, login("Ab11")); assert.equal(await saved(0), login("Ab11")); assert.equal(local()["rx.accounts.restore"], undefined);
  // somebody else is signed in, or Roblox does not answer: still a question
  local()["rx.accounts"].accounts[0] = await rec("Aa01"); await cutOff("Cc03");
  assert.equal((await send("state")).recovery.canRestore, true); assert.equal(jar.value, login("Cc03"));
  await cutOff("Ab11"); answer = () => new Response("{}", { status: 503 });
  assert.equal((await send("state")).recovery.canRestore, true); assert.equal(await saved(0), login("Aa01"));
});
test("a new passphrase that was written is never called a failure", async () => {
  const set = chrome.storage.session.set; chrome.storage.session.set = async () => { throw new Error("quota"); };
  assert.equal((await send("changeLock", { old: PASS, pass: PASS + "2" })).ok, true); chrome.storage.session.set = set;
  assert.equal((await send("state", { check: false })).unlocked, false, "locked, not broken");
  assert.equal((await send("unlock", { pass: PASS + "2" })).ok, true); assert.equal(await saved(0, session()["rx.accounts.key"]), login("Aa01"));
});
test("MCP exports no logins while a cut-off check is unfinished", async () => {
  local()["rx.accounts.restore"] = { had: true, manual: true, target: "x", enc: await V.seal(key, login("Aa01"), "restore:x") }; jar = cookie("Cc03"); await boot();
  await assert.rejects(W.mcp.exportAll({}), (e) => e.code === "restore");
  assert.equal((await W.mcp.exportAll({ includeCookies: false })).count, 2);
});
