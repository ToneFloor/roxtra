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
globalThis.chrome = {
  storage: { local, session, onChanged: { addListener() {} } },
  runtime: { id: "x", getURL: (p) => "chrome-extension://x" + (p.startsWith("/") ? p : "/" + p), onMessage: { addListener(f) { handler = f; } } },
  // no cookies.onChanged on purpose: the worker must not listen to it (Chrome wakes it for every cookie on every site)
  cookies: { get: async () => live, set: async (c) => { sets++; live = { ...live, value: c.value }; return live; }, remove: async () => { live = null; } },
  tabs: { query: async () => [], create: async () => {}, reload: async () => {}, update: async (id, p) => { moved.push([id, p.url]); },
    onRemoved: { addListener(f) { onTabGone = f; }, removeListener(f) { if (onTabGone === f) onTabGone = undefined; } } },
  webNavigation: { onCommitted: { addListener(f) { onCommit = f; }, removeListener(f) { if (onCommit === f) onCommit = undefined; } } },
};
let auth = () => ({ id: 5, name: "me", displayName: "Me" }); // who Roblox says is signed in: a user, or a whole Response
globalThis.fetch = async (url) => { const who = String(url).includes("authenticated") && auth(); return who instanceof Response ? who : new Response(JSON.stringify(who || { data: [{ imageUrl: "https://tr.rbxcdn.com/a/150/150/AvatarHeadshot/Png" }] }), { status: 200 }); };

const out = await esbuild.build({ entryPoints: ["src/background/accounts.ts"], bundle: true, format: "esm", write: false });
const startWorker = (n) => import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text + "\n//" + n).toString("base64"));
await startWorker(1);
await new Promise((r) => setTimeout(r, 5));
// no Switch Accounts window open: the worker must not be woken by every roblox.com navigation or closed tab. Fails if the listeners stay.
assert.equal(onCommit, undefined, "no navigation listener while no window is open"); assert.equal(onTabGone, undefined, "no tab-close listener while no window is open");
const ask = (sender, op, extra = {}) => new Promise((res) => handler({ type: "rx-acct", op, ...extra }, { id: "x", ...sender }, res));
const RBX = { id: 3, url: "https://www.roblox.com/home" };
const PAGE = { url: "chrome-extension://x/options/accounts.html", frameId: 0 };          // the full Accounts page
const FRAME = { url: "chrome-extension://x/options/switcher.html?t=dark", frameId: 7, tab: RBX }; // the Switch Accounts window on roblox.com
const send = (op, extra) => ask(PAGE, op, extra);
const CS = { url: RBX.url, frameId: 0, tab: RBX }; // ROXTRA's content script in that tab
const say = (sender, open) => new Promise((res) => { if (handler({ type: "rx-acct-window", open }, { id: "x", ...sender }, res) !== true) res("ignored"); });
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
  r = await tryBob({ force: true }); assert.equal(r.ok, true, r.error); assert.equal(live.value, val("B0b2"), `${where}: "Switch without saving" works`);
  live = as("A1b2"); r = await tryBob(); assert.equal(r.ok, true, r.error); assert.equal(live.value, val("B0b2"), `${where}: leaving a saved account needs no question`);
  live = null; r = await tryBob(); assert.equal(r.ok, true, r.error); assert.equal(live.value, val("B0b2"), `${where}: signed out, nothing to lose`);
  live = as("DEAD"); r = await tryBob(); assert.equal(r.ok, true, r.error); assert.equal(live.value, val("B0b2"), `${where}: an expired session is nothing to lose`);
}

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
console.log("accounts-bg ok");
