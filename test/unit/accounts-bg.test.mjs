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
let handler; let cookieListener;
globalThis.chrome = {
  storage: { local, session, onChanged: { addListener() {} } },
  runtime: { id: "x", getURL: (p) => "chrome-extension://x" + (p.startsWith("/") ? p : "/" + p), onMessage: { addListener(f) { handler = f; } } },
  cookies: { get: async () => live, set: async (c) => { live = { ...live, value: c.value }; return live; }, remove: async () => { live = null; }, onChanged: { addListener(f) { cookieListener = f; } } },
  tabs: { query: async () => [], create: async () => {}, reload: async () => {} },
};
globalThis.fetch = async (url) => new Response(JSON.stringify(String(url).includes("authenticated") ? { id: 5, name: "me", displayName: "Me" } : { data: [{ imageUrl: "https://tr.rbxcdn.com/a/150/150/AvatarHeadshot/Png" }] }), { status: 200 });

const out = await esbuild.build({ entryPoints: ["src/background/accounts.ts"], bundle: true, format: "esm", write: false });
await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
const send = (op, extra = {}) => new Promise((res) => handler({ type: "rx-acct", op, ...extra }, { id: "x", url: "chrome-extension://x/options/accounts.html", frameId: 0 }, res));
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
  await send(op, { pass, old: pass, id: "abcdef12", dir: 1, label: "x", cookie: COOKIE, text: file, check: false });
  assert.equal(JSON.stringify(local.d).includes("A1b2A1b2"), false, `${op} left a session in plain text`);
}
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
