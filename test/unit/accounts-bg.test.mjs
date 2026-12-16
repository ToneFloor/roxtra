// Audit fix 5: the account worker must never save a login in plain text, and setting a passphrase must encrypt entries saved before.
// Fails if seal()/saveCurrent stop requiring a lock (the first save then succeeds with a plain `cookie` instead of error "needpass").
import assert from "node:assert/strict";
import fs from "node:fs";
import * as esbuild from "esbuild";

const mem = () => { const d = {}; return { d,
  async get(k) { const ks = [].concat(k); return structuredClone(Object.fromEntries(ks.filter((x) => x in d).map((x) => [x, d[x]]))); },
  async set(o) { Object.assign(d, structuredClone(o)); },
  async remove(k) { for (const x of [].concat(k)) delete d[x]; } }; };
const local = mem(), session = mem();
const COOKIE = "_|WARNING:-DO-NOT-SHARE-THIS.--Sharing-this-will-allow-someone-to-log-in-as-you-and-to-steal-your-ROBUX-and-items.|_" + "A1b2".repeat(60);
let live = { name: ".ROBLOSECURITY", value: COOKIE, domain: ".roblox.com", path: "/", sameSite: "no_restriction" };
let handler; let cookieListener; const moved = [];
globalThis.chrome = {
  storage: { local, session, onChanged: { addListener() {} } },
  runtime: { id: "x", getURL: (p) => "chrome-extension://x" + (p.startsWith("/") ? p : "/" + p), onMessage: { addListener(f) { handler = f; } } },
  cookies: { get: async () => live, set: async (c) => { live = { ...live, value: c.value }; return live; }, remove: async () => { live = null; }, onChanged: { addListener(f) { cookieListener = f; } } },
  tabs: { query: async () => [], create: async () => {}, reload: async () => {}, update: async (id, p) => { moved.push([id, p.url]); } },
};
globalThis.fetch = async (url) => new Response(JSON.stringify(String(url).includes("authenticated") ? { id: 5, name: "me", displayName: "Me" } : { data: [{ imageUrl: "https://tr.rbxcdn.com/a/150/150/AvatarHeadshot/Png" }] }), { status: 200 });

const out = await esbuild.build({ entryPoints: ["src/background/accounts.ts"], bundle: true, format: "esm", write: false });
await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
const ask = (sender, op, extra = {}) => new Promise((res) => handler({ type: "rx-acct", op, ...extra }, { id: "x", ...sender }, res));
const RBX = { id: 3, url: "https://www.roblox.com/home" };
const PAGE = { url: "chrome-extension://x/options/accounts.html", frameId: 0 };          // the full Accounts page
const FRAME = { url: "chrome-extension://x/options/switcher.html?t=dark", frameId: 7, tab: RBX }; // the Switch Accounts window on roblox.com
const send = (op, extra) => ask(PAGE, op, extra);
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
for (const op of ops) {
  local.d["rx.accounts"] = structuredClone(lockedStore); Object.assign(session.d, structuredClone(keys)); live = structuredClone(jar);
  const pass = "correct horse battery";
  await ask(op === "addAnother" ? FRAME : PAGE, op, { pass, old: pass, id: "abcdef12", dir: 1, label: "x", cookie: COOKIE, text: file, check: false });
  assert.equal(JSON.stringify(local.d).includes("A1b2A1b2"), false, `${op} left a session in plain text`);
}
moved.length = 0;
local.d["rx.accounts"] = structuredClone(lockedStore); Object.assign(session.d, structuredClone(keys)); live = structuredClone(jar);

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
r = await ask(FRAME, "addAnother"); assert.equal(r.ok, true, r.error);
assert.equal(live, null); assert.equal(local.d["rx.accounts"].accounts[0].userId, 5, "the account that was signed in is saved");
assert.deepEqual(moved, [[3, "https://www.roblox.com/login"]]);
live = structuredClone(jar);

await send("wipe"); r = await send("importAll", { text: file });
assert.equal(r.code, "needpass", "after an erase, an import needs a passphrase first");
assert.equal(JSON.stringify(local.d).includes("A1b2A1b2"), false);

// 4. sign-in change drops the cached user id (audit fix 6)
await session.set({ "rx.pt.uid": { id: 1, t: Date.now() } });
cookieListener({ cookie: { name: "other" } });
assert.ok("rx.pt.uid" in session.d, "other cookies do not clear it");
cookieListener({ cookie: { name: ".ROBLOSECURITY" } });
await new Promise((r) => setTimeout(r, 5));
assert.equal("rx.pt.uid" in session.d, false, "session cookie change clears the cached user id");
// after a browser restart only the stored hint is left; it must go too. Fails if forgetUserId clears session storage only.
local.d["rx.us.last"] = 1;
cookieListener({ cookie: { name: ".ROBLOSECURITY" } });
await new Promise((r) => setTimeout(r, 5));
assert.equal("rx.us.last" in local.d, false, "session cookie change clears the last-account hint");
console.log("accounts-bg ok");
