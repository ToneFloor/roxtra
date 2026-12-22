// Never pay twice for one item (src/shared/payOnce.ts), shared by Copy outfit, Quick buy and MCP's buy. The windows: test/e2e-doublebuy.mjs. No network.
import assert from "node:assert/strict";
import { test, beforeEach } from "node:test";
import * as esbuild from "esbuild";

let store = {}, full = false;
const pick = (k) => k === null ? { ...store } : Object.fromEntries((Array.isArray(k) ? k : [k]).filter((x) => x in store).map((x) => [x, store[x]]));
globalThis.chrome = {
  cookies: { get: async () => ({ value: "fake-login" }) }, runtime: { onMessage: { addListener() {} } },
  storage: { local: { get: async (k) => pick(k), set: async (o) => { if (full) throw new Error("full"); Object.assign(store, o); }, remove: async (k) => { for (const x of [k].flat()) delete store[x]; } } },
};
const load = async (f) => { const b = await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false }); return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64")); };
const P = await load("src/shared/payOnce.ts"), E = await load("src/background/mcpEconomy.ts");
beforeEach(() => { store = {}; full = false; });
const MIN = 60_000, lost = { status: 0, body: null }, bought = { status: 200, body: { purchased: true } }, refused = { status: 200, body: { purchased: false, errorMessage: "PriceMismatch" } };
/** One try; how many requests left. */
const pay = async (answer, o = {}) => { let n = 0; const out = await P.payOnce(o.uid ?? 1, o.item ?? "Asset:5", o.readAt ?? Date.now(), async () => { n++; if (answer instanceof Error) throw answer; return answer; }); return [out.kind, n]; };

test("no clear answer blocks that item for that account until an ownership read made 10 minutes later", async () => {
  for (const a of [lost, { status: 408, body: null }, { status: 503, body: {} }, { status: 200, body: "?" }, new Error("cut off"), { status: 200, body: { purchased: true, pending: true } }]) {
    store = {}; await pay(a);
    assert.deepEqual(await pay(bought), ["unknown", 0], JSON.stringify(a));
    assert.deepEqual(await pay(bought, { uid: 2 }), ["bought", 1], "another account");
    assert.deepEqual(await pay(bought, { item: "Bundle:5" }), ["bought", 1], "another item");
    assert.deepEqual(await pay(bought, { readAt: Date.now() + 9 * MIN }), ["unknown", 0]);
    assert.deepEqual(await pay(bought, { readAt: Date.now() + 10 * MIN }), ["bought", 1]);
  }
});
test("a confirm left open for long: its old ownership read says nothing about a payment sent after it", async () => {
  store["rx.pay.1.Asset:5"] = Date.now() - 11 * MIN;
  assert.deepEqual(await pay(bought, { readAt: Date.now() - 12 * MIN }), ["unknown", 0]);
  assert.deepEqual(await pay(bought), ["bought", 1], "a fresh read may be believed");
});
test("a clear refusal blocks nothing; a finished purchase counts as owned for 10 minutes", async () => {
  await pay(refused); assert.equal(await P.lastPaid(1, "Asset:5"), null);
  assert.deepEqual(await pay(bought), ["bought", 1]); assert.deepEqual(await pay(bought), ["refused", 0]);
  assert.deepEqual(await pay(bought, { readAt: Date.now() + 10 * MIN }), ["bought", 1]);
});
test("two tabs at once send one request; a start that can't be saved sends none", async () => {
  const r = await Promise.all([pay(lost), pay(lost)]);
  assert.equal(r[0][1] + r[1][1], 1);
  store = {}; full = true;
  assert.deepEqual(await pay(bought), ["refused", 0]);
});
test("a page does not send what MCP has no clear answer for", async () => {
  const job = { id: "a", kind: "buy", creator: "user:1", state: "unknown", at: Date.now(), ids: { target: "Asset:5" } };
  store["mcp.jobs"] = { a: job };
  assert.deepEqual(await pay(bought), ["unknown", 0]);
  assert.deepEqual(await pay(bought, { uid: 2 }), ["bought", 1]);
  store["mcp.jobs"] = { a: { ...job, state: "done" } };
  assert.deepEqual(await pay(bought), ["bought", 1]);
});

const U = "11111111-2222-3333-4444-555555555555";
const mcpBuy = async (owned, extra = {}) => {
  let sent = 0;
  const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });
  const r = await E.handleEconomyRpc("eco.buy", { action: "buy", id: 5, expectedPrice: 50, ...extra }, async (url) => {
    if (url.endsWith("/users/authenticated")) return json({ id: 1 });
    if (url.includes("/assets/5/details")) return json({ AssetId: 5, Name: "Hat", PriceInRobux: 50, IsForSale: true, ProductId: 9, Creator: { CreatorTargetId: 7, CreatorType: "User" }, CollectibleItemId: U, CollectibleProductId: U });
    if (url.includes("is-owned")) return owned();
    if (url.includes("purchase-item")) { sent++; return json({ purchased: true }); }
    return json({}, 404);
  });
  return [r.ok ? "ok" : r.code, sent];
};
const answers = (d, status = 200) => () => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });
test("MCP buy: ownership that can't be read buys nothing", async () => {
  for (const odd of [{}, null, "false", 0]) assert.deepEqual(await mcpBuy(answers(odd)), ["owned_unknown", 0], JSON.stringify(odd));
  assert.equal((await mcpBuy(answers({}, 500)))[1], 0);
  assert.equal((await mcpBuy(answers({}, 429)))[1], 0);
  assert.deepEqual(await mcpBuy(answers(false)), ["ok", 1]);
});
test("MCP buy: refused while a page's payment has no clear answer, unless forced", async () => {
  await pay(lost);
  assert.deepEqual(await mcpBuy(answers(false)), ["unknown_outcome", 0]);
  assert.deepEqual(await mcpBuy(answers(false), { force: true }), ["ok", 1]);
});
