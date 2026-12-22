// Never pay twice for one item: a page and MCP at the same moment, old ownership answers, and what is kept (src/shared/payOnce.ts with the
// real request code of Copy outfit, Quick buy and MCP's buy). Ported from an outside review. No network: fetch, storage and the clock are fakes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, beforeEach } from "node:test";
import * as esbuild from "esbuild";

const MIN = 60_000, DAY = 1440 * MIN, ITEM = "Asset:5", KEY = "rx.pay.1." + ITEM, uuid = (n) => "11111111-2222-3333-4444-" + String(n).padStart(12, "0");
const line = { kind: "Asset", id: 5, key: ITEM, expected: 50, name: "Hat" };
const json = (x, status = 200, headers = {}) => new Response(JSON.stringify(x), { status, headers });
let db, now, posts, reads, onSet, ownership, answer, confirmed;
Date.now = () => now;
globalThis.chrome = { runtime: { onMessage: { addListener() {} } }, cookies: { get: async () => ({ value: "fake-login" }) }, storage: { local: {
  get: async (k) => structuredClone(k === null ? db : Object.fromEntries([k].flat().filter((x) => x in db).map((x) => [x, db[x]]))),
  set: async (o) => { await onSet?.(o); Object.assign(db, structuredClone(o)); },
  remove: async (k) => { for (const x of [k].flat()) delete db[x]; },
} } };
globalThis.document = { querySelector: (s) => s.startsWith("meta") ? { dataset: { userid: "1" } } : null, querySelectorAll: () => [] };
globalThis.window = { dispatchEvent() {} }; globalThis.location = { assign() {} };
globalThis.fakeConfirm = () => confirmed();
globalThis.fetch = async (url, init = {}) => {
  if (url.endsWith("/authenticated")) return json({ id: 1 });
  if (url.endsWith("/currency")) return json({ robux: 500 });
  if (url.endsWith("/is-owned")) { reads.push(init); return ownership(); }
  if (url.endsWith("/assets/5/details")) return json({ AssetId: 5, ProductId: 9, Name: "Hat", Creator: { CreatorTargetId: 7 }, PriceInRobux: 50, IsForSale: true, CollectibleItemId: uuid(5), CollectibleProductId: uuid(6) });
  if (url.includes("/purchase-")) { posts.push(JSON.parse(init.body)); return answer(); }
  throw new Error("not mocked: " + url);
};
/** Bundles a source file, with extra exports; the dialogs and settings are fakes. */
async function load(file, extra = "") {
  const out = await esbuild.build({ stdin: { contents: readFileSync(file, "utf8") + "\n" + extra, loader: "ts", resolveDir: file.slice(0, file.lastIndexOf("/")) }, bundle: true, write: false, format: "esm", plugins: [{ name: "ui", setup(b) {
    b.onResolve({ filter: /^\.\.\/shared\/(dom|confirm|inpage|settingsCore)$/ }, (a) => ({ path: a.path, namespace: "fake" }));
    b.onLoad({ filter: /.*/, namespace: "fake" }, () => ({ contents: 'export const h=()=>({}),injectStyle=()=>{},closeAnimated=()=>{},dockLater=()=>{},loadSettings=async()=>({"buy.plusPrice":false}),watchSettings=()=>{},confirmDialog=()=>globalThis.fakeConfirm()' }));
  } }] });
  return import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
}
const [P, E, C, copy, quickBuy] = await Promise.all([load("src/shared/payOnce.ts"), load("src/background/mcpEconomy.ts"), load("src/shared/copyOutfit.ts"),
  load("src/content/copyOutfit.ts", "export { quote, isOwned };"), load("src/content/quickBuy.ts", "export { flow };")]);
const good = () => json({ purchased: true }), lost = () => json({}, 500);
beforeEach(() => { db = {}; posts = []; reads = []; now = 2_000_000_000; onSet = null; ownership = () => json(false); answer = good; confirmed = async () => true; });

const mcp = (more = {}) => E.handleEconomyRpc("eco.buy", { action: "buy", id: 5, expectedPrice: 50, ...more }, fetch);
const quick = () => quickBuy.flow({ type: "Asset", id: 5 }, document);
/** Copy outfit buys the one line; what each line said ends up in `words`. */
const page = async (words = []) => { let at; return C.runPurchases([line], 1, { viewer: async () => 1, quote: (l) => copy.quote(1, l, at = now), balance: async () => 500,
  send: (r, l) => P.payOnce(1, l.key, at, async () => { const x = await fetch(r.url, { method: "POST", body: JSON.stringify(r.body) }); return { status: x.status, body: await x.json() }; }),
  progress: (_k, _s, text) => words.push(text), newKey: () => crypto.randomUUID(), stopped: () => false }); };
/** Runs `other` once, just before the first save that `match` is true for. */
const justBefore = (match, other) => { onSet = async (o) => { if (match(o)) { onSet = null; await other(); } }; };

test("A: MCP pays while a page is about to save: the page takes its record back and sends nothing", async () => {
  answer = lost;
  justBefore((o) => KEY in o, async () => assert.equal((await mcp()).code, "unknown_outcome"));
  assert.equal((await page()).unknown, ITEM);
  assert.equal(posts.length, 1); assert.equal(db[KEY], undefined);
});
test("A: a page pays while MCP is about to save: MCP closes its job and sends nothing, forced or not", async () => {
  for (const force of [false, true]) {
    db = {}; posts = []; answer = lost;
    justBefore((o) => "mcp.jobs" in o, async () => { now++; await page(); });
    assert.equal((await mcp({ force })).code, "unknown_outcome");
    assert.equal(posts.length, 1, `force ${force}`); assert.deepEqual(Object.values(db["mcp.jobs"]).map((j) => j.state), ["failed"]);
  }
});
test("I: a second tab with an ownership answer from before a finished purchase sends nothing, and says why", async () => {
  const asked = Promise.withResolvers(), go = Promise.withResolvers(), words = [];
  ownership = async () => { ownership = () => json(false); asked.resolve(); await go.promise; return json(false); };
  const second = page(words); await asked.promise;
  assert.deepEqual((await page()).bought, [ITEM]);
  go.resolve(); assert.deepEqual((await second).skipped, [ITEM]);
  assert.equal(posts.length, 1); assert.equal(words.at(-1), "You bought this a moment ago. Nothing was bought now.");
});
test("I: for 10 minutes after a finished purchase \"not owned\" is not believed: Copy outfit, its window, Quick buy and MCP", async () => {
  await page(); now += 9 * MIN;
  await page(); await quick(); assert.match((await mcp()).error, /bought this a moment ago/);
  assert.equal(posts.length, 1);
  const unclear = new Set(); assert.equal(await copy.isOwned(1, "Asset", 5, unclear), true); assert.equal(unclear.size, 0);
  now += 2 * MIN; await page(); assert.equal(posts.length, 2, "then it is");
});
test("I: a Quick buy confirm left open while MCP buys the item sends nothing", async () => {
  confirmed = async () => { assert.equal((await mcp()).ok, true); return true; };
  await quick(); assert.equal(posts.length, 1);
});
test("G: saving a payment drops the records older than a day, and only those", async () => {
  db = { "rx.pay.1.Asset:1": now - DAY - 1, "rx.pay.2.Asset:2": { done: now - DAY - 1 }, "rx.pay.1.Asset:3": now - DAY + MIN, "other": 1 };
  await page();
  assert.deepEqual(Object.keys(db).sort(), ["other", "rx.pay.1.Asset:3", KEY].sort());
});
test("B: a forced MCP retry without an answer blocks a page for 10 minutes from the retry", async () => {
  answer = lost; await mcp(); const first = Object.values(db["mcp.jobs"])[0].at;
  now += 11 * MIN; await mcp({ force: true });
  await page(); await quick(); assert.equal(posts.length, 2);
  assert.equal(Object.values(db["mcp.jobs"])[0].at, first, "the first try's time stays: payout and cash-out re-reads look from there");
});
test("D: four 403 answers are a refusal, not a lost payment", async () => {
  answer = () => json({}, 403, { "x-csrf-token": "mock" });
  await quick(); assert.equal(posts.length, 4); assert.equal(db[KEY], undefined);
});
test("E: the ownership read before a purchase never comes from the browser's cache", async () => {
  await page(); db = {}; await quick(); await mcp({ dryRun: true });
  assert.deepEqual(reads.map((r) => r.cache), ["no-store", "no-store", "no-store"]);
});
