// The accounts part inside the real worker shell: what is there at every start, what loads later, and who gets an answer. Logins are made up.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { fakeChrome, later, load, startWorker } from "../kit.mjs";

const V = await load("", { code: `export * from "./features/accounts/vault/crypto"; export { digest } from "./features/accounts/worker/login";` });
const login = (t) => "_|SYNTHETIC-NOT-A-LOGIN|_" + t.repeat(30), cookie = (t) => ({ name: ".ROBLOSECURITY", value: login(t), domain: ".roblox.com", path: "/", sameSite: "lax" });
const { lock, key } = await V.makeLock("made-up passphrase", 2000);
const PAGE = { id: "roxtra-test", url: "chrome-extension://roxtra-test/options/accounts.html", frameId: 0, tab: { id: 5, url: "chrome-extension://roxtra-test/options/accounts.html" } };
const SITE = { id: "roxtra-test", url: "https://www.roblox.com/home", frameId: 0, tab: { id: 3, url: "https://www.roblox.com/home" } };
let jar, listened;
beforeEach(() => {
  fakeChrome({ local: { "rx.accounts": { v: 1, accounts: [], lock } }, session: { "rx.accounts.key": key } });
  jar = cookie("Aa01"); listened = [];
  const spy = (name) => ({ addListener() { listened.push(name); } });
  chrome.cookies = { get: async () => jar, set: async (c) => (jar = { ...jar, ...c }), remove: async () => { jar = null; }, onChanged: spy("cookies") };
  chrome.webNavigation = { onCommitted: spy("navigation"), getFrame: async () => null }; chrome.tabs.onRemoved = spy("tabs");
  globalThis.fetch = async (url) => String(url).includes("thumbnails") ? Response.json({ data: [] }) : Response.json({ id: 101, name: "sample", displayName: "Sample" });
});
const CODE = `export { worker } from "./features/accounts/worker"; export { accountsForMcp } from "./features/accounts/public";`;

test("starting costs one storage read and no listener of our own; then core knows which login it is", async () => {
  let reads = 0; const get = chrome.storage.local.get; chrome.storage.local.get = async (k) => { reads++; return get(k); };
  const w = await startWorker(CODE);
  await later(5);
  assert.match(await w.api.login.mark(), /^[0-9a-f]{24}$/); assert.deepEqual([reads, listened], [1, []]);
});
test("a check that was cut off is undone at the next start, before anybody hears who is signed in", async () => {
  const target = await V.digest(login("Bb02")); jar = cookie("Bb02");
  chrome.storage.local.data["rx.accounts.restore"] = { had: true, target, enc: await V.seal(key, login("Aa01"), "restore:" + target) };
  const w = await startWorker(CODE);
  assert.equal(await w.api.login.mark(), null); await later(50);
  assert.equal(jar.value, login("Aa01")); assert.equal("rx.accounts.restore" in chrome.storage.local.data, false);
  assert.match(await w.api.login.mark(), /^[0-9a-f]{24}$/);
});
test("the marker can't be read: nobody hears who is signed in, until an operation could look", async () => {
  const get = chrome.storage.local.get; chrome.storage.local.get = async () => { throw new Error("busy"); };
  const warn = console.warn; console.warn = () => {};
  const w = await startWorker(CODE); await later(5); console.warn = warn;
  assert.equal(await w.api.login.mark(), null);
  chrome.storage.local.get = get; await w.send("rx-acct", { op: "state", check: false }, PAGE);
  assert.equal(typeof await w.api.login.mark(), "string");
});
test("our page gets answers, a script on Roblox gets a refusal and may only announce its window", async () => {
  const w = await startWorker(CODE), ask = async (op, sender, more) => (await w.send("rx-acct", { op, ...more }, sender)).value;
  assert.equal((await ask("saveCurrent", PAGE)).action, "added");
  assert.equal((await ask("state", PAGE, { check: false })).accounts.length, 1);
  for (const op of ["state", "switch", "exportAll", "unlock"]) assert.equal((await ask(op, SITE)).code, "sender", op);
  assert.equal((await w.send("rx-acct-window", { open: true, token: "0".repeat(32) }, SITE)).value, true);
  assert.equal((await w.send("rx-acct-window", { open: true, token: "0".repeat(32) }, { ...SITE, frameId: 4 })).ok, false);
  assert.equal((await w.send("rx-acct-open", undefined, SITE)).ok, false);
});
test("MCP reaches the same accounts; the updater waits while an operation runs", async () => {
  const w = await startWorker(CODE), mcp = w.mod.accountsForMcp();
  await mcp.saveCurrent(); assert.deepEqual(await mcp.savedUserIds(), [101]);
  assert.equal(await w.shell.busy(), false);
  let done; const run = mcp.alone(() => new Promise((r) => { done = r; })); await later(5);
  assert.equal(await w.shell.busy(), true); done(); await run; assert.equal(await w.shell.busy(), false);
});
test("a switch makes core forget who was signed in", async () => {
  const w = await startWorker(CODE); let heard = 0; w.api.onForget(() => { heard++; });
  await later(5); await w.send("rx-acct", { op: "saveCurrent" }, PAGE);
  const [{ id }] = (await w.send("rx-acct", { op: "state", check: false }, PAGE)).value.accounts;
  chrome.storage.session.data["rx.pt.uid"] = { id: 9 };
  chrome.tabs.reload = async () => {};
  assert.equal((await w.send("rx-acct", { op: "switch", id }, PAGE)).value.ok, true);
  assert.equal(heard, 1); assert.equal("rx.pt.uid" in chrome.storage.session.data, false);
});
