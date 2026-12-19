// MCP bridge account functions (mcpAccounts in src/background/accounts.ts) against in-memory storage. Synthetic accounts only.
// Security report 2026-12-19: fails if the bridge works while the switcher is turned off, or if the approval preview's
// account lookup could pick a different account than the switch itself.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as esbuild from "esbuild";

const mem = () => { const d = {}; return { d,
  async get(k) { if (k == null) return structuredClone(d); const ks = [].concat(k); return structuredClone(Object.fromEntries(ks.filter((x) => x in d).map((x) => [x, d[x]]))); },
  async set(o) { Object.assign(d, structuredClone(o)); },
  async remove(k) { for (const x of [].concat(k)) delete d[x]; } }; };
const local = mem(), session = mem();
const ev = { addListener() {}, removeListener() {} };
globalThis.chrome = {
  storage: { local, session, onChanged: ev },
  runtime: { id: "x", getURL: (p) => "chrome-extension://x" + (p.startsWith("/") ? p : "/" + p), onMessage: ev },
  cookies: { get: async () => null, set: async (c) => c, remove: async () => {} },
  tabs: { query: async () => [], create: async () => {}, reload: async () => {}, onRemoved: ev },
  webNavigation: { onCommitted: ev },
};
globalThis.fetch = async () => new Response("{}", { status: 200 });
const out = await esbuild.build({ entryPoints: ["src/background/accounts.ts"], bundle: true, format: "esm", write: false });
const { mcpAccounts } = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

// Synthetic login in the shape the store accepts (same fixture style as accounts-bg.test.mjs).
const COOKIE = "_|WARNING:-DO-NOT-SHARE-THIS.--Sharing-this-will-allow-someone-to-log-in-as-you-and-to-steal-your-ROBUX-and-items.|_" + "Zz90".repeat(60);
const acct = (id, userId, name, label = "") => ({ id, userId, name, displayName: name, avatar: "", label, color: "#888888", added: 1, cookie: COOKIE });
local.d["rx.accounts"] = { v: 1, accounts: [acct("abcdef01", 111, "alpha"), acct("abcdef02", 222, "bravo", "Alt"), acct("abcdef03", 333, "111")] };
const setOn = (on) => local.set({ "roxtra.settings": { "accounts.enabled": on } });

test("switcher off: every bridge account function refuses or reports nothing", async () => {
  await setOn(false);
  const l = await mcpAccounts.list({ check: false });
  assert.deepEqual([l.enabled, l.accounts], [false, []], "no saved accounts listed while off");
  for (const [name, run] of [["unlock", () => mcpAccounts.unlock("pw")], ["switchTo", () => mcpAccounts.switchTo({ id: "abcdef01" })],
    ["saveCurrent", () => mcpAccounts.saveCurrent()], ["exportAll", () => mcpAccounts.exportAll({})], ["exportAll no cookies", () => mcpAccounts.exportAll({ includeCookies: false })],
    ["recovery restore", () => mcpAccounts.recovery("restore")], ["resolve", () => mcpAccounts.resolve({ id: "abcdef01" })], ["savedUserIds", () => mcpAccounts.savedUserIds()]])
    await assert.rejects(run(), (e) => e.code === "off", name);
  assert.equal((await mcpAccounts.recovery("status")).recovering, false, "status still answers (startup recovery runs while off)");
});

test("resolve uses the switch's own order: id, then userId, then name or label", async () => {
  await setOn(true);
  assert.equal((await mcpAccounts.list({ check: false })).accounts.length, 3);
  assert.equal((await mcpAccounts.resolve({ id: "abcdef02", userId: 111 })).id, "abcdef02", "id wins over userId, as in switchTo");
  assert.equal((await mcpAccounts.resolve({ userId: 111, name: "bravo" })).id, "abcdef01", "userId wins over name");
  assert.equal((await mcpAccounts.resolve({ name: "ALT" })).id, "abcdef02", "label match, case-insensitive");
  assert.equal(await mcpAccounts.resolve({ userId: 999 }), null);
  const r = await mcpAccounts.resolve({ id: "abcdef01" });
  assert.ok(!JSON.stringify(r).includes("Zz90"), "no login in the preview lookup");
});
