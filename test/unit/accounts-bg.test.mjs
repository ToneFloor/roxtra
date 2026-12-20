// Audit fix 5: the account worker must never save a login in plain text, and setting a passphrase must encrypt entries saved before.
// Fails if seal()/saveCurrent stop requiring a lock (the first save then succeeds with a plain `cookie` instead of error "needpass").
import assert from "node:assert/strict";
import fs from "node:fs";
import * as esbuild from "esbuild";

const mem = () => { const d = {}; return { d,
  async get(k) { if (k == null) return structuredClone(d); const ks = [].concat(k); return structuredClone(Object.fromEntries(ks.filter((x) => x in d).map((x) => [x, d[x]]))); },
  async set(o) { Object.assign(d, structuredClone(o)); },
  async remove(k) { for (const x of [].concat(k)) delete d[x]; } }; };
const local = mem(), session = mem();
const COOKIE = "_|WARNING:-DO-NOT-SHARE-THIS.--Sharing-this-will-allow-someone-to-log-in-as-you-and-to-steal-your-ROBUX-and-items.|_" + "A1b2".repeat(60);
let live = { name: ".ROBLOSECURITY", value: COOKIE, domain: ".roblox.com", path: "/", sameSite: "no_restriction" };
let handler; let onCommit, onTabGone; let sets = 0; const moved = [];
// ROXTRA's documents in a roblox.com tab as runtime.getContexts reports them: the Switch Accounts frame (id 7)
const SWITCHER_FRAME = { contextType: "TAB", frameId: 7, documentUrl: "chrome-extension://x/options/switcher.html?t=dark" };
const defaultFrames = () => [SWITCHER_FRAME];
let frames = defaultFrames;
const TOKEN = "0123456789abcdef".repeat(2); // the per-window token the window's content script hands its frame
globalThis.chrome = {
  storage: { local, session, onChanged: { addListener() {} } },
  runtime: { id: "x", getURL: (p) => "chrome-extension://x" + (p.startsWith("/") ? p : "/" + p), onMessage: { addListener(f) { handler = f; } },
    // the extension's own documents in a tab (webNavigation does not list extension frames inside a web page)
    getContexts: async ({ contextTypes, tabIds }) => { assert.deepEqual(contextTypes, ["TAB"]); return frames(tabIds[0]); } },
  // no cookies.onChanged on purpose: the worker must not listen to it (Chrome wakes it for every cookie on every site)
  cookies: { get: async () => live, set: async (c) => { sets++; live = { ...live, value: c.value }; return live; }, remove: async () => { live = null; } },
  tabs: { query: async () => [], create: async () => {}, reload: async () => {}, update: async (id, p) => { moved.push([id, p.url]); },
    onRemoved: { addListener(f) { onTabGone = f; }, removeListener(f) { if (onTabGone === f) onTabGone = undefined; } } },
  webNavigation: { onCommitted: { addListener(f) { onCommit = f; }, removeListener(f) { if (onCommit === f) onCommit = undefined; } } },
};
let auth = () => ({ id: 5, name: "me", displayName: "Me" }); // who Roblox says is signed in: a user, or a whole Response
globalThis.fetch = async (url) => { const who = String(url).includes("authenticated") && await auth(); return who instanceof Response ? who : new Response(JSON.stringify(who || { data: [{ imageUrl: "https://tr.rbxcdn.com/a/150/150/AvatarHeadshot/Png" }] }), { status: 200 }); };

const out = await esbuild.build({ entryPoints: ["src/background/accounts.ts"], bundle: true, format: "esm", write: false });
const startWorker = (n) => import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text + "\n//" + n).toString("base64"));
const { mcpAccounts } = await startWorker(1);
await new Promise((r) => setTimeout(r, 5));
// no Switch Accounts window open: the worker must not be woken by every roblox.com navigation or closed tab. Fails if the listeners stay.
assert.equal(onCommit, undefined, "no navigation listener while no window is open"); assert.equal(onTabGone, undefined, "no tab-close listener while no window is open");
const ask = (sender, op, extra = {}) => new Promise((res) => handler({ type: "rx-acct", op, token: TOKEN, ...extra }, { id: "x", ...sender }, res));
const RBX = { id: 3, url: "https://www.roblox.com/home" };
const PAGE = { url: "chrome-extension://x/options/accounts.html", frameId: 0 };          // the full Accounts page
const FRAME = { url: "chrome-extension://x/options/switcher.html?t=dark", frameId: 7, tab: RBX }; // the Switch Accounts window on roblox.com
const send = (op, extra) => ask(PAGE, op, extra);
const CS = { url: RBX.url, frameId: 0, tab: RBX }; // ROXTRA's content script in that tab
const say = (sender, open, token = TOKEN) => new Promise((res) => { if (handler({ type: "rx-acct-window", open, token }, { id: "x", ...sender }, res) !== true) res("ignored"); });
await local.set({ "roxtra.settings": { "accounts.enabled": false } });
await assert.rejects(mcpAccounts.savedUserIds(), e => e.code === "off");
await local.set({ "roxtra.settings": { "accounts.enabled": true } });

// 1. no passphrase: nothing is saved, nothing is written
let r = await send("saveCurrent");
assert.equal(r.ok, false); assert.equal(r.code, "needpass");
assert.equal("rx.accounts" in local.d, false, "nothing stored without a passphrase");
r = await send("preview", { cookie: COOKIE });
assert.equal(r.code, "needpass");

// 2. an entry saved in plain text by an older version survives, then is encrypted when the passphrase is set
local.d["rx.accounts"] = { v: 1, accounts: [{ id: "abcdef12", userId: 7, name: "old", displayName: "Old", avatar: "", label: "", color: "#888888", added: 1, cookie: COOKIE }] };
r = await send("state", { check: false });
assert.equal(r.accounts.length, 1, "existing plain-text entries are kept and listed");
assert.deepEqual(await mcpAccounts.savedUserIds(), [7]);
r = await send("setLock", { pass: "correct horse battery" });
assert.equal(r.ok, true);
const a0 = local.d["rx.accounts"].accounts[0];
assert.ok(a0.enc && !a0.cookie, "old entry is now encrypted, not deleted");
assert.equal(JSON.stringify(local.d).includes("A1b2A1b2"), false, "no plain session text left in storage");

// 3. with the passphrase set, saving works and stays encrypted
r = await send("saveCurrent");
assert.equal(r.ok, true, r.error);
const saved = local.d["rx.accounts"].accounts.find((a) => a.userId === 5);
assert.ok(saved.enc && !saved.cookie);

// 3b. no command may bring plain text back. Every name in the worker's own command list is sent, so a new one is covered too.
// Fails if a command writes unlockedStore() to storage again (the old removeLock did).
const ops = /const OPS[^{]*\{([^}]*)\}/.exec(fs.readFileSync("src/background/accounts.ts", "utf8"))[1].split(",").map((s) => s.trim().split(":")[0]).filter(Boolean);
assert.ok(ops.includes("changeLock") && ops.includes("wipe") && ops.length > 10, "command list read from the source");
const lockedStore = structuredClone(local.d["rx.accounts"]), keys = structuredClone(session.d), jar = structuredClone(live);
const file = JSON.stringify({ format: "roxtra-accounts", accounts: [{ userId: 8, name: "n", displayName: "N", cookie: COOKIE }] });
await say(CS, true);
for (const op of ops) {
  local.d["rx.accounts"] = structuredClone(lockedStore); Object.assign(session.d, structuredClone(keys)); live = structuredClone(jar);
  const pass = "correct horse battery";
  await ask(op === "addAnother" ? FRAME : PAGE, op, { pass, old: pass, id: "abcdef12", dir: 1, label: "x", cookie: COOKIE, text: file, check: false });
  assert.equal(JSON.stringify(local.d).includes("A1b2A1b2"), false, `${op} left a session in plain text`);
}
moved.length = 0;
local.d["rx.accounts"] = structuredClone(lockedStore); Object.assign(session.d, structuredClone(keys)); live = structuredClone(jar); await say(CS, true);

// 3c. who may ask. Fails if the sender check lets a content script, web page or wrongly placed extension page through.
const FRAME_OPS = ["state", "switch", "unlock", "saveCurrent", "addAnother"];
const before = JSON.stringify([local.d, session.d, live]);
for (const [why, sender] of [
  ["content script / page on roblox.com", { url: "https://www.roblox.com/home", frameId: 0, tab: RBX }],
  ["content script in a roblox.com iframe", { url: "https://www.roblox.com/options/switcher.html", frameId: 7, tab: RBX }],
  ["different extension host", { ...PAGE, url: "chrome-extension://other/options/accounts.html" }],
  ["look-alike origin", { url: "https://x/options/switcher.html", frameId: 7, tab: RBX }],
  ["no url", { url: undefined, frameId: 0 }],
  ["another extension page", { url: "chrome-extension://x/options/options.html", frameId: 0 }],
  ["Accounts page inside a frame", { ...PAGE, frameId: 7, tab: RBX }],
  ["switcher as a whole tab", { ...FRAME, frameId: 0 }],
  ["switcher framed on another site", { ...FRAME, tab: { id: 3, url: "https://evil.example/" } }],
  ["switcher framed on a look-alike host", { ...FRAME, tab: { id: 3, url: "https://www.roblox.com.evil.example/" } }],
  ["switcher with no tab url", { ...FRAME, tab: { id: 3 } }],
]) for (const op of ops) assert.equal((await ask(sender, op, { id: "abcdef12" })).code, "sender", `${op} must be refused: ${why}`);
// Fails if the window on roblox.com gains an operation it does not need (erase, export, import, remove, passphrase).
for (const op of ops.filter((x) => !FRAME_OPS.includes(x))) assert.equal((await ask(FRAME, op, { id: "abcdef12" })).code, "sender", `${op} must be refused in the window`);
assert.equal((await send("addAnother")).code, "sender", "the sign-in shortcut belongs to the window only");
assert.equal(JSON.stringify([local.d, session.d, live]), before, "refused requests change nothing");
assert.equal(handler({ type: "rx-acct", op: "switch" }, { ...FRAME, id: "other-extension" }, () => assert.fail("answered another extension")), undefined);
r = await ask(FRAME, "state"); assert.equal(r.ok, true); assert.equal(JSON.stringify(r).includes("A1b2A1b2"), false, "the window never receives a session");

// 3d. "Add an account". Fails if it signs out before the current account is safely saved, or forgets to save it.
const full = structuredClone(lockedStore); full.accounts = Array.from({ length: 12 }, (_, i) => ({ ...full.accounts[0], id: `full000${i.toString(16)}`, userId: 900 + i }));
local.d["rx.accounts"] = full;
r = await ask(FRAME, "addAnother"); assert.equal(r.code, "full"); assert.ok(live, "still signed in when saving failed"); assert.equal(moved.length, 0);
local.d["rx.accounts"] = { ...structuredClone(lockedStore), accounts: [] };
const key = session.d["rx.accounts.key"]; delete session.d["rx.accounts.key"];
r = await ask(FRAME, "addAnother"); assert.equal(r.code, "locked"); assert.ok(live, "still signed in while locked");
session.d["rx.accounts.key"] = key;
local.d["rx.us.last"] = 5; // playtime/notifications last saw this account
r = await ask(FRAME, "addAnother"); assert.equal(r.ok, true, r.error);
assert.equal("rx.us.last" in local.d, false, "signing out for another account drops the last-account hint (fails without forgetUserId in addAnother)");
assert.equal(live, null); assert.equal(local.d["rx.accounts"].accounts[0].userId, 5, "the account that was signed in is saved");
assert.deepEqual(moved, [[3, "https://www.roblox.com/login"]]);
live = structuredClone(jar);

// 3e. A switch checks who is signed in NOW. Fails if it trusts the page's older list: the page was drawn before another tab signed in.
const val = (tag) => COOKIE.replace(/A1b2/g, tag), as = (tag) => ({ ...structuredClone(jar), value: val(tag) });
const PEOPLE = { A1b2: { id: 5, name: "me", displayName: "Me" }, B0b2: { id: 20, name: "bob", displayName: "Bob" }, Fr4k: { id: 30, name: "frank", displayName: "Frank" } };
const byJar = () => Object.entries(PEOPLE).find(([t]) => live?.value === val(t))?.[1] ?? new Response("{}", { status: 401 });
local.d["rx.accounts"] = structuredClone(lockedStore); await say(CS, true); auth = byJar;
live = as("B0b2"); r = await send("saveCurrent"); assert.equal(r.ok, true, r.error);
const bob = r.account.id;
{
  const before = JSON.stringify(local.d["rx.accounts"]);
  const first = await send("preview", { cookie: val("Fr4k") });
  const second = await send("preview", { cookie: val("B0b2") });
  const stale = await send("confirmAdd", { ticket: first.ticket });
  const untouched = JSON.stringify(local.d["rx.accounts"]) === before;
  await send("cancelPending", { ticket: first.ticket });
  const current = await send("confirmAdd", { ticket: second.ticket });
  const pending = await send("preview", { cookie: val("Fr4k") });
  const protectedPreview = !JSON.stringify(session.d).includes(val("Fr4k"));
  await send("lockNow");
  const cleared = !session.d["rx.accounts.pending"];
  await send("unlock", { pass: "correct horse battery" });
  const locked = await send("confirmAdd", { ticket: pending.ticket });
  local.d["rx.accounts"] = JSON.parse(before);
  const existing = JSON.stringify(local.d["rx.accounts"]);
  const duplicate = await send("importAll", { text: JSON.stringify({ format: "roxtra-accounts", accounts: [{ userId: 20, name: "bob", cookie: val("Fr4k") }] }) });
  const preserved = existing === JSON.stringify(local.d["rx.accounts"]);
  local.d["rx.accounts"] = JSON.parse(existing);
  live = as("A1b2");
  const wrongSave = await send("saveCurrent", { from: 30 });
  auth = () => { live = as("Fr4k"); auth = byJar; return PEOPLE.A1b2; };
  await ask(FRAME, "addAnother");
  const savedOther = local.d["rx.accounts"].accounts.some(a => a.userId === 30);
  auth = byJar; live = as("A1b2");
  local.d["rx.accounts"] = JSON.parse(existing);
  await send("remove", { id: local.d["rx.accounts"].accounts.find(a => a.userId === 5).id });
  const imported = await send("importAll", { text: JSON.stringify({ format: "roxtra-accounts", accounts: [{ userId: 5, name: "me", cookie: val("Fr4k") }] }) });
  assert.equal(imported.added, 1);
  const unsafe = await send("switch", { id: bob });
  local.d["rx.accounts"] = JSON.parse(existing);
  assert.deepEqual({
    stale: stale.code, untouched, current: current.account?.userId, protectedPreview, cleared, locked: locked.code,
    duplicates: duplicate.duplicates, preserved, wrongSave: wrongSave.code, savedOther, unsafe: unsafe.code,
  }, {
    stale: "expired", untouched: true, current: 20, protectedPreview: true, cleared: true, locked: "expired",
    duplicates: 1, preserved: true, wrongSave: "changed", savedOther: false, unsafe: "unsaved",
  }, "Only the exact preview can be saved or cancelled. Lock invalidates it. Imports preserve existing sessions.");
}
for (const [where, sender] of [["window", FRAME], ["Accounts page", PAGE]]) {
  const tryBob = async (extra) => { sets = 0; return ask(sender, "switch", { id: bob, ...extra }); };
  const refused = async (why, code, extra) => {
    const was = JSON.stringify([local.d, live]); r = await tryBob(extra);
    assert.equal(r.code, code, `${where}, ${why}`); assert.equal(sets, 0, `${where}, ${why}: the cookie was touched`); assert.equal(JSON.stringify([local.d, live]), was, `${where}, ${why}: something changed`);
  };
  live = as("Fr4k"); await refused("Frank is not saved", "unsaved");
  assert.deepEqual(r.current, { userId: 30, name: "frank", displayName: "Frank" }, "the page is told who to ask about"); assert.equal(JSON.stringify(r).includes("Fr4kFr4k"), false);
  await refused("force must be exactly true", "unsaved", { force: "yes" });
  for (const [why, code, answer] of [
    ["offline", "error", () => { throw new TypeError("Failed to fetch"); }], ["too many requests", "rate", () => new Response("{}", { status: 429 })],
    ["Roblox is down", "net", () => new Response("{}", { status: 503 })], ["403 does not mean signed out", "unsaved", () => new Response("{}", { status: 403 })],
    ["an answer without a user", "unsaved", () => new Response("{}", { status: 200 })],
  ]) { auth = answer; await refused(why, code); }
  if (sender === FRAME) { // "Add an account" signs out, so it needs the same sure answer
    live = as("Fr4k"); auth = () => new Response("{}", { status: 403 }); r = await ask(FRAME, "addAnother");
    assert.equal(r.code, "unsaved"); assert.equal(live?.value, val("Fr4k"), "still signed in when Roblox answers 403");
  }
  live = as("A1b2"); let n = 0; auth = () => { if (n++) return byJar(); const was = byJar(); live = as("Fr4k"); return was; }; // Frank signs in during the check
  r = await tryBob(); assert.equal(r.code, "changed", where); assert.equal(sets, 0); assert.equal(live.value, val("Fr4k"));
  auth = byJar;
  await refused("confirmation referred to a different unsaved account", "unsaved", { force: true, from: 99 });
  auth = () => live.value === val("B0b2") ? (live = as("Fr4k"), PEOPLE.B0b2) : byJar();
  live = as("A1b2"); r = await tryBob();
  assert.equal(r.code, "changed", "validation cannot commit after the candidate session changes");
  assert.equal(live.value, val("Fr4k"), "another sign-in during validation wins"); auth = byJar;
  const conflict = await send("state");
  assert.equal((await send("resolveRecovery", { ticket: conflict.recovery.ticket, action: "discard" })).ok, true);
  assert.equal(live.value, val("Fr4k"));
  r = await tryBob({ force: true, from: 30 }); assert.equal(r.ok, true, r.error); assert.equal(live.value, val("B0b2"), `${where}: "Switch without saving" works`);
  live = as("A1b2"); r = await tryBob(); assert.equal(r.ok, true, r.error); assert.equal(live.value, val("B0b2"), `${where}: leaving a saved account needs no question`);
  live = null; r = await tryBob(); assert.equal(r.ok, true, r.error); assert.equal(live.value, val("B0b2"), `${where}: signed out, nothing to lose`);
  live = as("DEAD"); r = await tryBob(); assert.equal(r.ok, true, r.error); assert.equal(live.value, val("B0b2"), `${where}: an expired session is nothing to lose`);
}

// An expired login was replaced elsewhere while "Add an account" was checking it.
live = as("DEAD"); auth = () => { live = as("Fr4k"); return new Response("{}", { status: 401 }); };
r = await ask(FRAME, "addAnother");
assert.equal(r.code, "changed", "never remove the newer login");
assert.equal(live?.value, val("Fr4k")); auth = byJar;

// Low (security report 2026-12-19): an imported file names an account anything; after a switch Roblox's own answer replaces it.
// Fails before the fix: afterSwitch only dropped `unverified` and kept the imported name and display name.
{
  const spoof = await send("importAll", { text: JSON.stringify({ format: "roxtra-accounts", accounts: [{ userId: 30, name: "not_frank", displayName: "Somebody Else", cookie: val("Fr4k") }] }) });
  assert.equal(spoof.added, 1, JSON.stringify(spoof));
  const fr = () => local.d["rx.accounts"].accounts.find((a) => a.userId === 30);
  assert.equal(fr().displayName, "Somebody Else"); assert.equal(fr().unverified, true);
  live = as("A1b2"); r = await send("switch", { id: fr().id }); assert.equal(r.ok, true, r.error);
  assert.deepEqual([fr().name, fr().displayName, fr().unverified], ["frank", "Frank", undefined], "the switch writes Roblox's names over the imported ones");
  const keep = PEOPLE.Fr4k; PEOPLE.Fr4k = { ...keep, displayName: "Frankie" }; // renamed on Roblox later: a verified entry follows too
  live = as("A1b2"); r = await send("switch", { id: fr().id }); assert.equal(r.ok, true, r.error);
  assert.equal(fr().displayName, "Frankie"); PEOPLE.Fr4k = keep;
  live = as("A1b2"); await send("remove", { id: fr().id });
}

// A real switch uses the same temporary validation. The previous login must survive every failed probe.
for (const [code, answer] of [
  ["expired", () => new Response("{}", { status: 401 })], ["mismatch", () => PEOPLE.Fr4k],
  ["moderated", () => Response.json({ errors: [{ code: 0, message: "User is moderated" }] }, { status: 403 })],
  ["unverified", () => Response.json({ errors: [{ code: 0, message: "Forbidden" }] }, { status: 403 })],
  ["unverified", () => new Response("Not JSON", { status: 403 })],
  ["error", () => { throw Error("offline"); }], ["net", () => new Response("{}", { status: 503 })],
]) {
  live = as("A1b2"); auth = () => live.value === val("B0b2") ? answer() : byJar();
  assert.equal((await send("switch", { id: bob })).code, code);
  assert.equal(live.value, val("A1b2")); assert.equal(local.d["rx.accounts.restore"], undefined);
}
// Fails if a timed-out identity check keeps the candidate, leaves a marker, or blocks the next operation.
{
  const realFetch = fetch, realTimeout = AbortSignal.timeout;
  live = as("A1b2"); auth = byJar;
  let aborted = false;
  AbortSignal.timeout = ms => live.value === val("B0b2") && ms === 15_000
    ? AbortSignal.abort(new DOMException("late", "TimeoutError")) : realTimeout.call(AbortSignal, ms);
  globalThis.fetch = async (url, init) => {
    if (init?.signal?.aborted) { aborted = true; init.signal.throwIfAborted(); }
    return realFetch(url, init);
  };
  try {
    assert.equal((await send("switch", { id: bob })).ok, false);
    assert.equal(aborted, true);
    assert.equal(live.value, val("A1b2"));
    assert.equal(local.d["rx.accounts.restore"], undefined);
  } finally { globalThis.fetch = realFetch; AbortSignal.timeout = realTimeout; }
}
live = as("A1b2"); auth = byJar;
const [probe, change] = await Promise.all([send("preview", { cookie: val("Fr4k") }), send("switch", { id: bob })]);
assert.equal(probe.info.userId, 30); assert.equal(change.userId, 20); assert.equal(live.value, val("B0b2"));
await send("cancelPending", { ticket: probe.ticket });
assert.equal((await send("confirmAdd", { ticket: probe.ticket })).code, "expired");
live = as("A1b2");
const saveBefore = structuredClone(local.d["rx.accounts"]);
auth = () => { live = as("Fr4k"); return PEOPLE.Fr4k; };
assert.equal((await send("saveCurrent")).code, "changed", "login changed during save");
assert.deepEqual(local.d["rx.accounts"], saveBefore);
auth = byJar;

// Roblox renews a session cookie while answering. Fails if a renewed login of the right account counts as a foreign sign-in
// (the switch then sticks in recovery and every later switch is refused), or if the saved copy keeps the dead cookie.
{
  const keepStore = structuredClone(local.d["rx.accounts"]);
  const me = keepStore.accounts.find((a) => a.userId === 5).id;
  const dead = (tag) => () => live?.value === val(tag) ? new Response("{}", { status: 401 }) : byJar();
  Object.assign(PEOPLE, { N3wb: PEOPLE.B0b2, Rnw2: PEOPLE.B0b2, Rnw3: PEOPLE.B0b2, Rnw4: PEOPLE.B0b2, Rnw5: PEOPLE.B0b2 });
  // 1. the target's login is renewed during the switch check
  live = as("A1b2"); auth = () => { if (live?.value === val("B0b2")) live = as("N3wb"); return byJar(); };
  r = await send("switch", { id: bob });
  assert.equal(r.userId, 20, r.error); assert.equal(live.value, val("N3wb")); assert.equal(local.d["rx.accounts.restore"], undefined);
  auth = byJar; assert.equal((await send("switch", { id: me, force: true, from: 20 })).userId, 5, "another switch is not blocked");
  auth = dead("B0b2"); r = await send("switch", { id: bob });
  assert.equal(r.userId, 20, `the saved copy follows the renewed login: ${r.error}`); assert.equal(live.value, val("N3wb"));
  // 2. signed in with a login Roblox renewed after it was saved: leaving it saves the newer one instead of refusing as "unsaved"
  live = as("Rnw2"); auth = byJar;
  r = await send("switch", { id: me }); assert.equal(r.userId, 5, r.error);
  auth = dead("N3wb"); r = await send("switch", { id: bob }); assert.equal(live.value, val("Rnw2"), r.error);
  // 3. the current login is renewed while it is being identified
  auth = () => { if (live?.value === val("Rnw2")) live = as("Rnw3"); return byJar(); };
  r = await send("switch", { id: me }); assert.equal(r.userId, 5, r.error); assert.equal(local.d["rx.accounts.restore"], undefined);
  auth = dead("Rnw2"); r = await send("switch", { id: bob }); assert.equal(live.value, val("Rnw3"), r.error);
  // a different account appearing mid-check is still a conflict
  live = as("A1b2"); auth = () => live?.value === val("Rnw3") ? (live = as("Fr4k"), PEOPLE.B0b2) : byJar();
  assert.equal((await send("switch", { id: bob })).code, "changed");
  auth = byJar; r = await send("state");
  assert.equal((await send("resolveRecovery", { ticket: r.recovery.ticket, action: "restore" })).ok, true);
  // Selecting the signed-in account after Roblox renewed its login. Fails if the switch reads the saved copy before re-saving the renewal.
  live = as("Rnw4"); auth = dead("Rnw3");
  r = await send("switch", { id: bob }); assert.equal(r.userId, 20, r.error); assert.equal(live.value, val("Rnw4"));
  // The store refuses the write after a renewed switch. Fails if the switch reports failure although the new login is already in.
  const beforeQuota = structuredClone(local.d["rx.accounts"]);
  const realSet = local.set;
  local.set = async (o) => { if ("rx.accounts" in o) throw Error("quota"); return realSet.call(local, o); };
  live = as("A1b2"); auth = () => { if (live?.value === val("Rnw4")) live = as("Rnw5"); return byJar(); };
  try { r = await send("switch", { id: bob }); } finally { local.set = realSet; }
  assert.deepEqual(local.d["rx.accounts"], beforeQuota, "no plaintext fallback on quota failure");
  assert.equal(r.userId, 20, r.error); assert.equal(live.value, val("Rnw5")); assert.equal(local.d["rx.accounts.restore"], undefined);
  auth = dead("Rnw4"); assert.equal((await send("switch", { id: me })).userId, 5, "leaving re-saves the renewal the failed write missed");
  r = await send("switch", { id: bob }); assert.equal(live.value, val("Rnw5"), r.error);
  for (const t of ["N3wb", "Rnw2", "Rnw3", "Rnw4", "Rnw5"]) delete PEOPLE[t];
  local.d["rx.accounts"] = keepStore; live = as("A1b2");
}

// A switch with a failed rollback must block identity reads and survive worker restart.
live = as("A1b2"); auth = () => live.value === val("B0b2") ? PEOPLE.Fr4k : byJar();
const realWrite = chrome.cookies.set;
chrome.cookies.set = async (c) => c.value === val("A1b2") ? null : realWrite(c);
assert.equal((await send("switch", { id: bob })).code, "restore");
assert.ok(local.d["rx.accounts.restore"].enc && !JSON.stringify(local.d["rx.accounts.restore"]).includes(val("A1b2")));
assert.equal(await globalThis.__rxRbx.loginMark(), null);
assert.equal((await send("saveCurrent")).code, "restore", "do not save an unrestored session");
chrome.cookies.set = realWrite; auth = byJar;
await startWorker("restore");
r = await send("state");
assert.ok(r.recovery?.canRestore && live.value === val("B0b2"), "a failed retry stays manual through restart");
assert.ok((await send("resolveRecovery", { ticket: r.recovery.ticket, action: "restore" })).ok);
assert.equal(live.value, val("A1b2")); assert.equal(local.d["rx.accounts.restore"], undefined);


// Restart between temporary write and cleanup. The snapshot contains the old login and only a digest of the candidate.
let interrupted;
live = as("A1b2");
auth = () => { interrupted = structuredClone(local.d["rx.accounts.restore"]); return byJar(); };
r = await send("preview", { cookie: val("B0b2") });
assert.equal(r.ok, true);
assert.ok(interrupted.enc && ![val("A1b2"), val("B0b2")].some(v => JSON.stringify(interrupted).includes(v)));
auth = byJar; await send("cancelPending", { ticket: r.ticket });
const restartWith = async (marker, tag, label) => {
  local.d["rx.accounts.restore"] = structuredClone(marker);
  live = tag ? as(tag) : null; sets = 0;
  await startWorker(label);
  return send("state");
};
// Losing the login between the last two reads must permanently disarm rollback.
const originalGet = chrome.cookies.get;
for (const source of ["preview", "restart", "signed-out preview"]) {
  let reads = 0;
  const signOutOn = (n) => {
    chrome.cookies.get = async () => {
      if (++reads === n) live = null;
      return originalGet();
    };
  };
  if (source === "restart") {
    local.d["rx.accounts.restore"] = structuredClone(interrupted);
    live = as("B0b2");
    signOutOn(2);
    await startWorker("late-at-restart");
    await send("lockNow"); // wait for startup without retrying recovery
    session.d["rx.accounts.key"] = key;
  } else {
    live = source === "preview" ? as("A1b2") : null;
    auth = () => { signOutOn(3); return PEOPLE.B0b2; };
    assert.equal((await send("preview", { cookie: val("B0b2") })).code, "changed");
  }
  chrome.cookies.get = originalGet;
  auth = byJar;
  assert.equal(live, null);
  live = as("B0b2"); sets = 0;
  await startWorker("late-conflict-" + source);
  r = await send("state");
  assert.ok(!sets && live?.value === val("B0b2"), source + ": a subsequent login matching the candidate must survive");
  if (source === "signed-out preview") assert.equal(r.recovery, undefined);
  else {
    assert.ok(r.recovery?.canRestore);
    assert.ok((await send("resolveRecovery", { ticket: r.recovery.ticket, action: "discard" })).ok);
  }
}

// Persistent refusal must offer a way out without retrying on every state read.
let refusals = 0;
chrome.cookies.set = async () => { refusals++; return null; };
r = await restartWith(interrupted, "B0b2", "persistent-refusal");
assert.ok(r.recovery?.canRestore, "a refused restore needs a recovery choice");
r = await send("state");
assert.equal(refusals, 1);
assert.equal(await globalThis.__rxRbx.loginMark(), null);
assert.ok((await send("resolveRecovery", { ticket: r.recovery.ticket, action: "discard" })).ok);
assert.ok(live.value === val("B0b2") && !local.d["rx.accounts.restore"]);
assert.ok(await globalThis.__rxRbx.loginMark());
chrome.cookies.set = realWrite;

// An empty original is not a login to invent. A permanent removal failure still needs an exit.
const removeBefore = chrome.cookies.remove;
live = null;
chrome.cookies.remove = async () => null;
assert.equal((await send("preview", { cookie: val("B0b2") })).code, "restore");
r = await send("state");
assert.equal(r.recovery?.canRestore, false, "refused removal must allow explicit discard");
// Vivaldi reads the same marker back with sorted keys.
local.d["rx.accounts.restore"] = Object.fromEntries(Object.entries(local.d["rx.accounts.restore"]).sort());
assert.ok((await send("resolveRecovery", { ticket: r.recovery.ticket, action: "discard" })).ok, "key order cannot invalidate consent");
assert.ok(live?.value === val("B0b2") && !local.d["rx.accounts.restore"]);
chrome.cookies.remove = async () => { live = as("Fr4k"); };
live = null;
assert.equal((await send("preview", { cookie: val("B0b2") })).ok, false);
chrome.cookies.remove = removeBefore;
live = as("B0b2");
await startWorker("changed-during-remove");
await send("state");
assert.ok(live?.value === val("B0b2"), "a conflicting login observed after removal disables retries");

// If the API reports a different login, a matching candidate on the next read is ambiguous.
chrome.cookies.set = async (c) => {
  await realWrite(c);
  return c.value === val("B0b2") ? as("Fr4k") : live;
};
live = as("A1b2");
assert.equal((await send("preview", { cookie: val("B0b2") })).ok, false);
chrome.cookies.set = realWrite;
r = await send("state");
assert.ok(live?.value === val("B0b2") && r.recovery?.canRestore, "an unexpected cookie result also disables rollback");
assert.ok((await send("resolveRecovery", { ticket: r.recovery.ticket, action: "discard" })).ok);

const beforeLock = session.d["rx.accounts.key"];
{
  const vault = structuredClone(local.d["rx.accounts"]);
  const old = "correct horse battery", pass = old + "2";
  const first = await send("preview", { cookie: val("B0b2") });
  assert.equal((await send("changeLock", { old: "wrong", pass })).code, "wrong");
  assert.ok((await send("confirmAdd", { ticket: first.ticket })).ok, "wrong pass must leave the preview usable");
  const other = await send("preview", { cookie: val("B0b2") });
  const oldPreview = structuredClone(session.d["rx.accounts.pending"]);
  assert.ok((await send("changeLock", { old, pass })).ok);
  const retired = !session.d["rx.accounts.pending"];
  const stale = await send("confirmAdd", { ticket: other.ticket });
  assert.deepEqual([retired, stale.code], [true, "expired"], "a rotated key must retire the previous preview");
  session.d["rx.accounts.pending"] = oldPreview; // worker interrupted after changing the vault
  assert.equal((await send("confirmAdd", { ticket: other.ticket })).code, "expired");
  local.d["rx.accounts"] = vault;
  session.d["rx.accounts.key"] = beforeLock;
}
delete session.d["rx.accounts.key"];
r = await restartWith(interrupted, "B0b2", "cold-locked");
assert.ok(!r.unlocked && !r.recovery && sets === 0, "restart waits for unlock");
{
  const store = "rx.accounts", marker = "rx.accounts.restore", key = "rx.accounts.key", pending = "rx.accounts.pending";
  const vault = structuredClone(local.d[store]);
  const reset = ticket => send("resetRecovery", { ticket });
  const issue = async () => (await send("state")).resetTicket;
  const original = chrome.cookies;
  let calls = 0;
  chrome.cookies = Object.fromEntries(["get", "set", "remove"].map(k => [k, async () => { calls++; throw Error("unexpected login access"); }]));
  const ticket = r.resetTicket;
  assert.equal(typeof ticket, "string", "locked recovery needs an explicit manager-only reset");
  await say(CS, true);
  const framed = await ask(FRAME, "state");
  assert.ok(framed.pendingRecovery && !framed.resetTicket);
  await say(CS, false);
  assert.equal((await send("wipe")).code, "restore");
  assert.equal((await reset()).ok, false);
  assert.equal((await ask(FRAME, "resetRecovery", { ticket })).code, "sender");
  assert.equal((await ask({ ...PAGE, frameId: 1 }, "resetRecovery", { ticket })).code, "sender");
  await issue();
  assert.equal((await reset(ticket)).ok, false, "replaced prompt");
  const changedMarker = await issue();
  local.d[marker].manual = true;
  assert.equal((await reset(changedMarker)).ok, false);
  local.d[marker] = structuredClone(interrupted);
  const changedVault = await issue();
  local.d[store].accounts.pop();
  assert.equal((await reset(changedVault)).ok, false);
  local.d[store] = structuredClone(vault);
  const unlocked = await issue();
  assert.ok((await send("unlock", { pass: "correct horse battery" })).ok);
  assert.equal((await reset(unlocked)).ok, false, "unlocked since prompt");
  await send("lockNow");
  session.d[key] = "stale"; session.d[pending] = {};
  for (const area of [session, local]) {
    const active = await issue(), remove = area.remove;
    area.remove = async () => { throw Error("storage unavailable"); };
    assert.equal((await reset(active)).ok, false);
    area.remove = remove;
    assert.ok(local.d[marker] && local.d[store]?.lock, "failed reset preserves recoverable pair");
    assert.equal(await globalThis.__rxRbx.loginMark(), null);
  }
  session.d[key] = "stale"; session.d[pending] = {};
  const current = await issue();
  const [done, replay] = await Promise.all([reset(current), reset(current)]);
  assert.ok(done.ok && !replay.ok);
  assert.ok(!local.d[store] && !local.d[marker] && !session.d[key] && !session.d[pending]);
  assert.equal(calls, 0, "no login reads or writes even on failed or stale reset");
  chrome.cookies = original;
  assert.ok(await globalThis.__rxRbx.loginMark(), "identity resumes only after success");
  local.d[store] = vault;
  assert.equal((await reset(current)).ok, false, "old reset cannot erase a new vault");
  assert.ok(local.d[store]?.lock);
  await restartWith(interrupted, "B0b2", "cold-locked-again");
}
session.d["rx.accounts.key"] = beforeLock;
await send("state");
assert.ok(live?.value === val("A1b2"), "unlocked rollback after session key loss");
r = await restartWith(interrupted, "B0b2", "our-write");
assert.equal(live?.value, val("A1b2")); assert.equal(sets, 1);
assert.equal(local.d["rx.accounts.restore"], undefined);
r = await restartWith(interrupted, "A1b2", "already-back");
assert.equal(sets, 0, "already restored: no rewrite or expiry extension");
for (const [label, marker, tag] of [
  ["new login", interrupted, "Fr4k"], ["sign-out", interrupted, null],
  ["legacy", { had: true, value: val("A1b2") }, "Fr4k"],
]) {
  r = await restartWith(marker, tag, label);
  assert.equal(sets, 0, label + ": never overwrite another sign-in or sign-out");
  assert.equal(live?.value, tag ? val(tag) : undefined);
  assert.ok(r.recovery?.canRestore, "offer the prior login only through the Accounts page");
  assert.equal(JSON.stringify(r).includes("A1b2A1b2"), false);
  assert.equal(await globalThis.__rxRbx.loginMark(), null);
  if (label === "legacy") assert.ok(local.d["rx.accounts.restore"].enc && !local.d["rx.accounts.restore"].value);
  for (const op of ["wipe", "changeLock", "saveCurrent", "exportAll"]) assert.equal((await send(op)).code, "restore");
  const ticket = r.recovery.ticket;
  assert.equal((await ask(FRAME, "resolveRecovery", { ticket, action: "restore" })).code, "sender");
  assert.equal((await ask(FRAME, "state")).recovery, undefined);
  assert.equal((await send("resolveRecovery", { ticket, action: "other" })).ok, false);
  assert.equal((await send("resolveRecovery", { ticket, action: "restore" })).ok, true);
  assert.equal(live.value, val("A1b2")); assert.equal(local.d["rx.accounts.restore"], undefined);
}
r = await restartWith(interrupted, "Fr4k", "different-backup");
local.d["rx.accounts.restore"] = { had: true, value: val("B0b2") };
assert.equal((await send("resolveRecovery", { ticket: r.recovery.ticket, action: "discard" })).code, "changed");
assert.ok(local.d["rx.accounts.restore"] && live.value === val("Fr4k"));
r = await restartWith(interrupted, "Fr4k", "stale-confirmation");
const oldTicket = r.recovery.ticket;
live = null;
for (const action of ["restore", "discard"]) {
  assert.equal((await send("resolveRecovery", { ticket: oldTicket, action })).code, "changed");
  assert.equal(live, null); assert.ok(local.d["rx.accounts.restore"]);
}
r = await send("state"); const ticket = r.recovery.ticket;
const unlockedKey = session.d["rx.accounts.key"]; await send("lockNow");
assert.equal((await send("resolveRecovery", { ticket, action: "restore" })).code, "locked");
assert.equal((await send("state")).recovery, undefined);
session.d["rx.accounts.key"] = unlockedKey;
const writeCookie = chrome.cookies.set;
for (const write of [async () => null, async (c) => ({ ...c })]) {
  chrome.cookies.set = write;
  r = await send("state");
  assert.equal((await send("resolveRecovery", { ticket: r.recovery.ticket, action: "restore" })).ok, false);
  assert.equal(live, null); assert.ok(local.d["rx.accounts.restore"]);
}
chrome.cookies.set = writeCookie;
r = await send("state");
assert.ok((await send("resolveRecovery", { ticket: r.recovery.ticket, action: "discard" })).ok);
assert.equal(live, null); assert.equal(local.d["rx.accounts.restore"], undefined);
r = await restartWith({ had: false, value: "" }, "Fr4k", "legacy no original");
assert.equal(live.value, val("Fr4k")); assert.equal(r.recovery, undefined);

// Rejected or no-op cookie writes cannot validate the unchanged original as a candidate.
for (const write of [async () => null, async (c) => ({ ...c })]) {
  live = as("A1b2"); chrome.cookies.set = write;
  let calls = 0; auth = () => { calls++; return byJar(); };
  assert.equal((await send("preview", { cookie: val("B0b2") })).ok, false);
  assert.equal(calls, 0); assert.equal(live.value, val("A1b2")); assert.equal(local.d["rx.accounts.restore"], undefined);
}
chrome.cookies.set = writeCookie; auth = byJar;
for (const [label, tag, status] of [["removed on rejection", null, 401], ["rotated", "R0ta", 200], ["changed despite network error", "Fr4k", 503]]) {
  live = as("A1b2"); auth = () => { live = tag ? as(tag) : null; return new Response(JSON.stringify(PEOPLE.B0b2), { status }); };
  const [failed, queued] = await Promise.all([send("preview", { cookie: val("B0b2") }), send("preview", { cookie: val("Fr4k") })]);
  assert.equal(failed.ok, false, label); assert.equal(queued.ok, false, label);
  assert.equal(live?.value, tag ? val(tag) : undefined);
  auth = byJar; r = await send("state");
  assert.equal((await send("resolveRecovery", { ticket: r.recovery.ticket, action: "restore" })).ok, true);
  assert.equal(live.value, val("A1b2"));
}

// A conflict observed by the first check stays ambiguous even if the candidate reappears before cleanup.
const readCookie = chrome.cookies.get;
live = as("A1b2");
auth = () => {
  chrome.cookies.get = async () => { chrome.cookies.get = readCookie; return null; };
  return PEOPLE.B0b2;
};
r = await send("preview", { cookie: val("B0b2") });
assert.equal(r.code, "changed");
assert.ok(live?.value === val("B0b2"), "a sign-out was observed, so don't undo a subsequent login");
auth = byJar;
await startWorker("observed-conflict");
r = await send("state");
assert.ok(r.recovery?.canRestore);
assert.ok((await send("resolveRecovery", { ticket: r.recovery.ticket, action: "discard" })).ok);

// 3f. The window is answered only in a tab where our launcher opened it. Fails if a page script that frames switcher.html gets an answer.
const FRAME4 = { ...FRAME, tab: { ...RBX, id: 4 } };
const shut = async (why, sender = FRAME) => { for (const op of FRAME_OPS) { live = as("A1b2"); r = await ask(sender, op, { id: bob, pass: "correct horse battery" }); assert.deepEqual(r, { ok: false, code: "sender", error: "Not allowed.", current: null }, `${op}: ${why}`); assert.equal(live.value, val("A1b2")); } };
const opened = async (why) => assert.equal((await ask(FRAME, "state")).ok, true, why);
await say(CS, false); await shut("never opened, or closed again");
for (const [why, sender] of [["the framed page itself", FRAME], ["a frame inside the tab", { ...CS, frameId: 7 }], ["another site", { url: "https://evil.example/", frameId: 0, tab: RBX }],
  ["a look-alike host", { url: "https://www.roblox.com.evil.example/", frameId: 0, tab: RBX }], ["no tab", { url: RBX.url, frameId: 0 }]]) { assert.equal(await say(sender, true), "ignored", why); await shut(why); }
assert.equal(handler({ type: "rx-acct-window", open: true }, { ...CS, id: "other-extension" }, () => assert.fail("answered another extension")), undefined); await shut("another extension");
await say(CS, true); await opened("opened by the launcher");
assert.equal(typeof onCommit, "function", "a window is open: navigations are watched"); assert.equal(typeof onTabGone, "function", "and closed tabs"); await shut("open in tab 3 says nothing about tab 4", FRAME4);
await say({ ...CS, tab: { ...RBX, id: 4 } }, true); assert.equal((await ask(FRAME4, "state")).ok, true); await say({ ...CS, tab: { ...RBX, id: 4 } }, false);
// M2 (security report 2026-12-19): the open window answers only ROXTRA's own frame. Each line fails before the fix, where one
// flag per tab let any framed switcher.html in that tab through.
{
  const noTok = (op) => new Promise((res) => handler({ type: "rx-acct", op, id: bob }, { id: "x", ...FRAME }, res));
  for (const op of FRAME_OPS) assert.equal((await noTok(op)).code, "sender", op + ": a framed request without the token");
  for (const op of FRAME_OPS) assert.equal((await ask(FRAME, op, { token: "f".repeat(32), id: bob })).code, "sender", op + ": a wrong token");
  await opened("the right token still works");
  frames = () => [...defaultFrames(), { ...SWITCHER_FRAME, frameId: 9, documentUrl: "chrome-extension://x/options/switcher.html?t=light" }];
  await shut("a second switcher.html frame in the tab (one the page made)");
  frames = () => [{ ...SWITCHER_FRAME, frameId: 8 }];
  await shut("the one switcher frame is not the one asking");
  frames = () => [];
  await shut("no switcher frame listed");
  // Vivaldi: getContexts lists nothing in tabs; the worker's client list (all tabs) must hold exactly one switcher.html
  const client = (q) => ({ url: "chrome-extension://x/options/switcher.html?t=" + q });
  let list = [client("dark")]; globalThis.clients = { matchAll: async () => list };
  await opened("Vivaldi: the one switcher.html client");
  list = [client("dark"), client("light")]; await shut("Vivaldi: a second switcher.html anywhere");
  list = [{ url: "chrome-extension://x/options/accounts.html" }]; await shut("Vivaldi: no switcher.html client");
  delete globalThis.clients;
  frames = () => [{ ...SWITCHER_FRAME, documentId: "D2" }];
  await shut("same frame id, another document", { ...FRAME, documentId: "D1" });
  frames = () => [{ ...SWITCHER_FRAME, documentId: "D1" }, { contextType: "TAB", frameId: 0, documentUrl: "chrome-extension://x/options/accounts.html" }];
  await opened("other ROXTRA pages in the tab do not count");
  frames = () => { throw new Error("no such tab"); };
  await shut("the frame list cannot be read");
  frames = defaultFrames;
  await opened("one ROXTRA frame right under the page: answered again");
  assert.equal(await say(CS, true, "short"), "ignored", "opening needs a well-formed token"); await opened("a bad open leaves the window as it was");
}
await opened("closing it in tab 4 leaves tab 3 alone"); await shut("closed in tab 4", FRAME4);
onCommit({ tabId: 3, frameId: 7 }); await opened("a frame that loads is not a navigation of the tab");
await startWorker(2); await opened("the worker slept and started again");
onCommit({ tabId: 3, frameId: 0 }); await shut("the tab went to another page");
await say(CS, true); onTabGone(3); await shut("the tab was closed");
await new Promise((r) => setTimeout(r, 5)); assert.equal(onCommit, undefined, "last window gone: listeners dropped again");
auth = () => PEOPLE.A1b2; live = structuredClone(jar);

await send("wipe"); r = await send("importAll", { text: file });
assert.equal(r.code, "needpass", "after an erase, an import needs a passphrase first");
assert.equal(JSON.stringify(local.d).includes("A1b2A1b2"), false);

// 4. sign-in change drops the cached user id (audit fix 6). Checked when the id is used (no cookies.onChanged listener):
// fails if userId() trusts its 10-minute cache after the session cookie changed, so a new account would get the old one's id.
const { userId, loginMark } = globalThis.__rxRbx;
const who = (id) => async (url) => { assert.ok(String(url).includes("authenticated")); return new Response(JSON.stringify({ id }), { status: 200 }); };
live = as("A1b2"); delete session.d["rx.pt.uid"];
assert.equal(await userId(who(1), Date.now()), 1);
assert.equal(typeof session.d["rx.pt.uid"].c, "string"); assert.equal(JSON.stringify(session.d["rx.pt.uid"]).includes("A1b2"), false, "only a hash of the cookie is kept");
assert.equal(await userId(() => assert.fail("same login: the cache is used"), Date.now()), 1);
live = as("Fr4k"); local.d["rx.us.last"] = 1; // another account signed in
assert.equal(await userId(who(2), Date.now()), 2, "new login: the id is looked up again");
assert.equal("rx.us.last" in local.d, false, "and the last-account hint is dropped (it outlives a browser restart)");
live = null; assert.equal(await loginMark(), "", "signed out: no cookie");
let asked = 0; await userId(async () => { asked++; return new Response("{}", { status: 401 }); }, Date.now()).catch(() => undefined);
assert.equal(asked, 1, "signed out: the cached id is not used");
await assert.rejects(userId(who(42), Date.now()), { status: 0 }, "a successful API reply alone cannot establish a login");
assert.equal(session.d["rx.pt.uid"], undefined, "no identity cached without a login cookie");
// 5. A check swaps the live session for one request. Fails if playtime/notifications look up the id during that moment: they
// would cache and poll the pasted account as if it were the signed-in one (userId() must not answer while a swap is in place).
await send("setLock", { pass: "correct horse battery" });
live = as("A1b2"); delete session.d["rx.pt.uid"]; delete local.d["rx.us.mark"];
const jarWho = async () => { const w = byJar(); return w instanceof Response ? w : new Response(JSON.stringify(w), { status: 200 }); };
let during = "not asked";
auth = async () => { during = await userId(jarWho, Date.now()).then((id) => id, (e) => e); return byJar(); };
r = await send("preview", { cookie: val("B0b2") }); auth = byJar;
assert.equal(r.ok, true, r.error); assert.equal(r.info.userId, 20);
assert.ok(during instanceof Error, `the id lookup during the swap must not answer, got ${during}`);
assert.notEqual(session.d["rx.pt.uid"]?.id, 20, "the pasted account's id is never cached");
assert.equal(await userId(jarWho, Date.now()), 5, "after the check: the signed-in account again");

// A whole preview can finish inside WHO. The same cookie at both ends is insufficient.
delete session.d["rx.pt.uid"];
await assert.rejects(userId(async () => {
  const checked = await send("preview", { cookie: val("B0b2") });
  assert.equal(checked.info.userId, 20);
  await send("cancelPending", { ticket: checked.ticket });
  return who(20)("authenticated");
}, Date.now()), { status: 0 }, "swap began and ended during WHO");
assert.equal(session.d["rx.pt.uid"], undefined);
await assert.rejects(userId(async () => {
  live = as("Fr4k"); return who(5)("authenticated");
}, Date.now()), { status: 0 }, "site changed session during WHO");
assert.equal(session.d["rx.pt.uid"], undefined);
live = as("A1b2"); session.d["rx.pt.uid"] = { id: 99, t: Date.now() };
assert.equal(await userId(jarWho, Date.now()), 5, "legacy unmarked cache entry is untrusted");
const read = chrome.cookies.get;
chrome.cookies.get = async () => { throw Error("unavailable"); };
await assert.rejects(userId(jarWho, Date.now()), { status: 0 }, "unreadable login cannot reuse the cache");
chrome.cookies.get = read;
const getLocal = local.get; let reads = 0;
local.get = async (k) => { reads++; return getLocal(k); };
assert.equal(await userId(jarWho, Date.now()), 5);
local.get = getLocal;
assert.equal(reads, 0, "no storage.local lookups on a cache hit");

// 6. A check that could not put the session back keeps its restore marker. Fails if the next check overwrites it with the
// swapped session: the original login would then be lost for good (the next put-back restores the wrong one).
const realSet = chrome.cookies.set; let nSet = 0;
chrome.cookies.set = async (c) => (++nSet === 2 ? null : realSet(c)); // the put-back (2nd set) is refused once
r = await send("preview", { cookie: val("B0b2") });
assert.equal(r.code, "restore", r.error); assert.equal(live.value, val("B0b2")); assert.ok(local.d["rx.accounts.restore"]?.enc);
r = await send("preview", { cookie: val("Fr4k") });
chrome.cookies.set = realSet;
assert.equal(r.ok, true, r.error); assert.equal(live.value, val("A1b2"), "the original session is back, not the one swapped in before");
assert.equal("rx.accounts.restore" in local.d, false);
await send("cancelPending", { ticket: r.ticket });

// A no-op removal must not strand a candidate as a signed-in account.
live = null;
const removeCookie = chrome.cookies.remove;
chrome.cookies.remove = async () => null;
r = await send("preview", { cookie: val("B0b2") });
assert.equal(r.code, "restore", "candidate still present after removal");
assert.equal(local.d["rx.accounts.restore"].had, false);
assert.equal(await loginMark(), null);
chrome.cookies.remove = removeCookie;
await send("state");
assert.equal(live, null); assert.equal(await loginMark(), "");

// A malformed crash marker is not evidence the user was signed out.
r = await restartWith({ had: true, value: " " }, "A1b2", "invalid-legacy");
assert.equal(r.recovery.canRestore, false, "malformed legacy data must not be offered as a login");
live = as("A1b2"); local.d["rx.accounts.restore"] = { had: true };
await startWorker("invalid-marker");
r = await send("state");
assert.equal(r.recovery.canRestore, false, "no invented login for an unusable marker");
assert.equal((await send("resolveRecovery", { ticket: r.recovery.ticket, action: "restore" })).ok, false);
r = await send("state");
assert.ok((await send("resolveRecovery", { ticket: r.recovery.ticket, action: "discard" })).ok);
assert.equal(live.value, val("A1b2"));
assert.equal((await send("lockNow")).ok, true);
assert.equal(session.d["rx.accounts.key"], undefined);

// No passphrase existed in the oldest profiles. Keep that one backup usable until explicitly resolved.
delete local.d["rx.accounts"];
r = await restartWith({ had: true, value: val("A1b2") }, null, "legacy-no-vault");
assert.ok(r.recovery?.canRestore && live === null);
assert.ok((await send("resolveRecovery", { ticket: r.recovery.ticket, action: "restore" })).ok);
assert.ok(live.value === val("A1b2") && !local.d["rx.accounts.restore"]);

// 7. Only switcher code may access the cookie API.
const srcFiles = fs.readdirSync("src", { recursive: true }).filter((f) => /\.ts$/.test(f)).map((f) => "src/" + f.replace(/\\/g, "/"));
const code = (f) => fs.readFileSync(f, "utf8").replace(/^\s*\/\/.*$/gm, "");
const usesCookies = srcFiles.filter((f) => /\bcookies\??\.\w/.test(code(f)));
assert.deepEqual(usesCookies, ["src/background/accountSession.ts"], "cookies API outside the switcher");
assert.deepEqual(srcFiles.filter((f) => /\b(getLive|setLive|removeLive|K_RESTORE)\b/.test(code(f))).sort(),
  ["src/background/accountSession.ts", "src/background/accounts.ts", "src/shared/accounts.ts"], "raw login helpers stay in the switcher");
console.log("accounts-bg ok");
