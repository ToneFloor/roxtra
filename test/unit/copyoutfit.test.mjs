// Copy outfit (src/shared/copyOutfit.ts): owned vs missing, totals incl. Plus, the purchase plan (exclusions, resale opt-in),
// the hard cap, and the purchase runner's safety rules with every network call mocked. No network.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/copyOutfit.ts"], bundle: true, format: "esm", write: false });
const C = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// ── grouping ──
assert.equal(C.groupOf(8), "Accessories"); assert.equal(C.groupOf(46), "Accessories");
assert.equal(C.groupOf(11), "Clothing"); assert.equal(C.groupOf(67), "Clothing");
assert.equal(C.groupOf(79), "Head & face"); assert.equal(C.groupOf(18), "Head & face");
assert.equal(C.groupOf(28), "Body"); assert.equal(C.groupOf(51), "Animations"); assert.equal(C.groupOf(61), "Emotes"); assert.equal(C.groupOf(999), "Other");

// ── lines: owned vs missing ──
const items = [
  { id: 1, name: "Hat", typeId: 8 }, { id: 2, name: "Shirt", typeId: 11 }, { id: 3, name: "Free Tee", typeId: 2 },
  { id: 4, name: "Valk", typeId: 8 }, { id: 5, name: "Old Hat", typeId: 8 }, { id: 6, name: "Gone", typeId: 8 },
  { id: 7, name: "Torso", typeId: 27 }, { id: 8, name: "Left Arm", typeId: 29 }, { id: 9, name: "Dance", typeId: 61 }, { id: 1, name: "dup", typeId: 8 },
];
const rows = new Map([
  [1, { id: 1, name: "Hat", price: 100, priceStatus: "" }],
  [2, { id: 2, name: "Shirt", price: 5 }],
  [3, { id: 3, name: "Free Tee", price: 0, priceStatus: "Free" }],
  [4, { id: 4, name: "Valk", price: 0, priceStatus: "Off Sale", itemRestrictions: ["Limited"], lowestResalePrice: 25000 }],
  [5, { id: 5, name: "Old Hat", priceStatus: "Off Sale" }],
  [7, { id: 7, name: "Torso", priceStatus: "Off Sale" }],
  [8, { id: 8, name: "Left Arm", priceStatus: "Off Sale" }],
  [9, { id: 9, name: "Dance", price: 55 }],
]);
const owned = new Map([[1, true], [2, false], [3, false], [4, false], [5, false], [6, null], [7, false], [8, false], [9, false]]);
let lines = C.buildLines(items, rows, owned);
assert.equal(lines.length, 9, "duplicates dropped");
const st = Object.fromEntries(lines.map((l) => [l.id, l.status]));
assert.deepEqual(st, { 1: "owned", 2: "onsale", 3: "free", 4: "limited", 5: "offsale", 6: "unavailable", 7: "offsale", 8: "offsale", 9: "onsale" });
assert.equal(lines.find((l) => l.id === 4).price, 25000, "a Limited is priced at its lowest resale");
assert.equal(lines.find((l) => l.id === 9).group, "Emotes");
assert.deepEqual(C.buildLines([{ id: 6, name: "Gone", typeId: 8 }], rows, new Map()).map((l) => l.owned), [null], "no ownership answer = unknown, never owned");

// ── bundles for body parts ──
assert.deepEqual(C.bundleCandidates(lines), [7, 8]);
lines = C.attachBundles(lines, [
  { id: 192, name: "Korblox", row: { id: 192, name: "Korblox", price: 170 }, owned: false, assetIds: [7, 8, 77] },
  { id: 300, name: "Offsale pack", row: { id: 300, name: "Offsale pack", priceStatus: "Off Sale" }, owned: false, assetIds: [5] },
]);
const b = lines.find((l) => l.key === "Bundle:192");
assert.ok(b && b.status === "onsale" && b.price === 170 && b.covers === 2 && b.group === "Bundles");
assert.equal(lines.find((l) => l.id === 7).via, "Bundle:192");
assert.equal(lines.find((l) => l.id === 7).status, "inbundle");
assert.ok(!lines.some((l) => l.key === "Bundle:300"), "an off-sale bundle covers nothing");
assert.equal(lines.find((l) => l.id === 5).status, "offsale");

// ── totals incl. Plus ──
const plus10 = (p) => ({ plus: Math.floor(p * 0.9), assumed: true });
let t = C.totals(lines, 1000, plus10);
assert.equal(t.items, 9); assert.equal(t.owned, 1);
assert.deepEqual(t.missing.map((l) => l.key), ["Asset:2", "Asset:3", "Asset:9", "Bundle:192"]);
assert.equal(t.missingRobux, 5 + 0 + 55 + 170);
assert.equal(t.plusRobux, 4 + 0 + 49 + 153, "Plus: floor 10% off per item, free stays free");
assert.equal(t.plusAssumed, true);
assert.equal(t.after, 1000 - 230);
assert.deepEqual(t.limiteds.map((l) => l.id), [4]);
assert.deepEqual(t.cantBuy.map((l) => l.id).sort(), [5, 6]);
t = C.totals(lines, null, null);
assert.equal(t.plusRobux, null); assert.equal(t.after, null);

// ── purchase plan ──
let plan = C.buyPlan(lines, new Set(), new Set());
assert.deepEqual(plan.map((l) => l.key), ["Asset:2", "Asset:3", "Asset:9", "Bundle:192"], "no Limited, no owned, no off-sale");
assert.ok(plan.every((l) => !l.resale));
plan = C.buyPlan(lines, new Set(["Asset:9"]), new Set(["Asset:4"]));
assert.deepEqual(plan.map((l) => l.key), ["Asset:2", "Asset:3", "Asset:4", "Bundle:192"], "excluded line gone, ticked Limited in");
assert.deepEqual(plan.find((l) => l.key === "Asset:4"), { key: "Asset:4", kind: "Asset", id: 4, name: "Valk", expected: 25000, resale: true });
assert.equal(C.planRobux(plan), 5 + 0 + 25000 + 170);
assert.deepEqual(C.buyPlan(lines, new Set(), new Set(["Asset:1", "Asset:5"])).map((l) => l.key).filter((k) => k === "Asset:1" || k === "Asset:5"), [], "opt-in only works on not-owned Limiteds");

// ── cap ──
const many = Array.from({ length: 31 }, (_, i) => ({ key: "Asset:" + i, kind: "Asset", id: i + 1, name: "x", expected: 1, resale: false }));
assert.equal(C.overCap(many, 0).length, 1, "31 items is over the 30 cap");
assert.equal(C.overCap(many.slice(0, 30), 0).length, 0);
assert.match(C.overCap([{ key: "a", expected: 1500 }], 1000)[0], /more than your limit of R\$ 1,000/);
assert.equal(C.overCap([{ key: "a", expected: 1000 }], 1000).length, 0, "exactly the cap is fine");

// ── resale ──
const listing = C.cheapestListing({ data: [
  { collectibleProductId: uuid(2), collectibleItemInstanceId: uuid(3), seller: { sellerId: 9, sellerType: "User", name: "a" }, price: 500 },
  { collectibleProductId: uuid(4), collectibleItemInstanceId: uuid(5), seller: { sellerId: 8, sellerType: "Group", name: "b" }, price: 450 },
  { collectibleProductId: "bad", collectibleItemInstanceId: uuid(6), seller: { sellerId: 7 }, price: 1 },
] });
assert.deepEqual(listing, { price: 450, collectibleProductId: uuid(4), collectibleItemInstanceId: uuid(5), sellerId: 8, sellerType: "Group" });
assert.equal(C.cheapestListing({ data: [] }), null); assert.equal(C.cheapestListing(null), null);
const rr = C.resaleRequest(uuid(1), listing, 10, uuid(99));
assert.equal(rr.url, `https://apis.roblox.com/marketplace-sales/v1/item/${uuid(1)}/purchase-resale`);
assert.deepEqual(rr.body, { collectibleItemId: uuid(1), expectedCurrency: 1, expectedPrice: 450, expectedPurchaserId: "10", expectedPurchaserType: "User", expectedSellerId: 8, expectedSellerType: "Group", idempotencyKey: uuid(99), collectibleProductId: uuid(4), collectibleItemInstanceId: uuid(5), rentalOptionDays: null });
assert.throws(() => C.resaleRequest("x", listing, 10, uuid(1)));

// ── ownedLook ──
const A = (id, t, name = "a" + id) => ({ id, name, assetType: { id: t, name: "T" + t } });
const target = { type: "R15", colors: { headColor3: "#FFFFFF" }, scales: { height: 1 }, assets: [A(1, 8), A(2, 11), A(7, 27), A(8, 29), A(51, 51)] };
const cur = { type: "R6", colors: null, scales: null, assets: [A(100, 8), A(127, 27), A(129, 29), A(151, 51), A(118, 18)] };
const ol = C.ownedLook(target, new Set([1, 8]), cur);
assert.deepEqual(ol.look.assets.map((a) => a.id), [1, 8, 127, 151], "owned target items + your current torso and idle anim (target's not owned); your hat/face are not kept");
assert.deepEqual(ol.left.map((a) => a.id), [2, 7, 51]);
assert.equal(ol.look.type, "R15"); assert.deepEqual(ol.look.colors, target.colors); assert.deepEqual(ol.look.scales, target.scales);

// ── emotes ──
assert.deepEqual(C.emotesOf({ emotes: [{ assetId: 9, assetName: "Dance", position: 1 }, { assetId: -1 }, null] }), [{ id: 9, name: "Dance", typeId: 61 }]);
assert.deepEqual(C.emotesOf({}), []);

// ── runner: every network call mocked ──
function harness(o = {}) {
  const sent = [], quotes = [], keys = [], states = [];
  let stop = false, n = 0;
  const price = o.price ?? {};
  const deps = {
    viewer: async () => (o.viewer ?? 10),
    quote: async (l) => {
      quotes.push(l.key);
      if (o.quoteThrows === l.key) throw new Error("x");
      if (o.owned?.includes(l.key)) return { ok: true, owned: true, price: l.expected, request: () => { throw new Error("must not build"); } };
      if (o.refuseQuote === l.key) return { ok: false, message: "It went off sale. Nothing was bought." };
      const p = price[l.key] ?? l.expected;
      return { ok: true, owned: false, price: p, request: (pid, key) => ({ url: `https://apis.roblox.com/marketplace-sales/v1/item/${l.id}/${l.resale ? "purchase-resale" : "purchase-item"}`, body: { key, pid, expectedPrice: p }, collectible: true }) };
    },
    balance: async () => o.balance ?? 100000,
    send: async (r) => { sent.push(r); if (o.onSend) o.onSend(); const a = o.answer?.[sent.length - 1]; return a ?? { status: 200, body: { purchased: true, purchaseResult: "Purchase transaction success.", pending: false } }; },
    newKey: () => { const k = uuid(++n); keys.push(k); return k; },
    stopped: () => stop,
    progress: (key, state, text) => states.push([key, state, text]),
  };
  return { deps, sent, quotes, keys, states, setStop: () => { stop = true; } };
}
const L = (id, expected, resale = false) => ({ key: "Asset:" + id, kind: "Asset", id, name: "Item " + id, expected, resale });
const P = [L(1, 10), L(2, 20), L(3, 30)];

{ // happy path: one request per line, each with its own idempotency key
  const H = harness();
  const r = await C.runPurchases(P, 10, H.deps);
  assert.deepEqual(r.bought, ["Asset:1", "Asset:2", "Asset:3"]);
  assert.equal(H.sent.length, 3, "exactly one purchase request per confirmed line");
  assert.equal(new Set(H.keys).size, 3);
  assert.deepEqual(H.sent.map((s) => s.body.key), H.keys);
  assert.equal(r.failed, null); assert.equal(r.unknown, null);
}
{ // price change on line 2: nothing sent for 2 or 3
  const H = harness({ price: { "Asset:2": 25 } });
  const r = await C.runPurchases(P, 10, H.deps);
  assert.deepEqual(r.bought, ["Asset:1"]); assert.equal(r.failed, "Asset:2"); assert.deepEqual(r.notSent, ["Asset:3"]);
  assert.equal(H.sent.length, 1); assert.match(r.reason, /price changed from R\$ 20 to R\$ 25/);
  assert.deepEqual(H.quotes, ["Asset:1", "Asset:2"], "line 3 is not even re-read");
}
{ // Roblox refuses line 1 (insufficient balance): stop at once
  const H = harness({ answer: [{ status: 200, body: { purchased: false, purchaseResult: "x", pending: false, errorMessage: "InsufficientBalance" } }] });
  const r = await C.runPurchases(P, 10, H.deps);
  assert.equal(H.sent.length, 1); assert.equal(r.failed, "Asset:1"); assert.deepEqual(r.notSent, ["Asset:2", "Asset:3"]);
}
for (const status of [0, 500, 503]) { // unclear answer (timeout / 5xx): never retried, nothing else sent
  const H = harness({ answer: [undefined, { status, body: null }] });
  const r = await C.runPurchases(P, 10, H.deps);
  assert.equal(H.sent.length, 2, `status ${status}: line 2 sent once, never again`);
  assert.equal(r.unknown, "Asset:2"); assert.deepEqual(r.notSent, ["Asset:3"]);
  assert.match(r.reason, /may or may not have gone through/);
}
{ // a thrown send (network error) counts as no answer: no retry
  const H = harness();
  H.deps.send = async (req) => { H.sent.push(req); throw new Error("net"); };
  const r = await C.runPurchases(P, 10, H.deps);
  assert.equal(H.sent.length, 1); assert.equal(r.unknown, "Asset:1");
}
{ // already owned at buy time: skipped without a request, the run goes on
  const H = harness({ owned: ["Asset:2"] });
  const r = await C.runPurchases(P, 10, H.deps);
  assert.deepEqual(r.skipped, ["Asset:2"]); assert.deepEqual(r.bought, ["Asset:1", "Asset:3"]); assert.equal(H.sent.length, 2);
}
{ // AlreadyOwned from Roblox: skipped, run goes on
  const H = harness({ answer: [{ status: 200, body: { purchased: false, errorMessage: "AlreadyOwned" } }] });
  const r = await C.runPurchases(P, 10, H.deps);
  assert.deepEqual(r.skipped, ["Asset:1"]); assert.equal(H.sent.length, 3);
}
{ // the item went off sale (quote refused): stop
  const H = harness({ refuseQuote: "Asset:1" });
  const r = await C.runPurchases(P, 10, H.deps);
  assert.equal(H.sent.length, 0); assert.equal(r.failed, "Asset:1");
}
{ // re-read failed: stop, nothing sent
  const H = harness({ quoteThrows: "Asset:1" });
  const r = await C.runPurchases(P, 10, H.deps);
  assert.equal(H.sent.length, 0); assert.equal(r.failed, "Asset:1");
}
{ // account switched: nothing sent
  const H = harness({ viewer: 11 });
  const r = await C.runPurchases(P, 10, H.deps);
  assert.equal(H.sent.length, 0); assert.match(r.reason, /account changed/);
  assert.deepEqual(H.quotes, [], "not even re-read for another account");
}
{ // balance below the price: stop before sending
  const H = harness({ balance: 15 });
  const r = await C.runPurchases(P, 10, H.deps);
  assert.equal(H.sent.length, 1, "line 1 (R$ 10) fits, line 2 (R$ 20) does not"); assert.equal(r.failed, "Asset:2");
}
{ // Stop: the line being bought finishes, nothing after it is sent
  const H = harness();
  H.deps.send = async (req) => { H.sent.push(req); H.setStop(); return { status: 200, body: { purchased: true } }; };
  const r = await C.runPurchases(P, 10, H.deps);
  assert.equal(H.sent.length, 1); assert.equal(r.stoppedByUser, true); assert.deepEqual(r.notSent, ["Asset:2", "Asset:3"]);
}
{ // resale only for lines planned as resale (the plan only has them when ticked)
  const H = harness();
  const resalePlan = C.buyPlan(lines, new Set(), new Set());
  await C.runPurchases(resalePlan, 10, H.deps);
  assert.ok(H.sent.every((s) => !s.url.endsWith("/purchase-resale")), "no resale request without the tick");
  const H2 = harness();
  await C.runPurchases(C.buyPlan(lines, new Set(), new Set(["Asset:4"])), 10, H2.deps);
  assert.equal(H2.sent.filter((s) => s.url.endsWith("/purchase-resale")).length, 1, "exactly one resale request for the ticked Limited");
}
{ // excluded lines: no request at all
  const H = harness();
  await C.runPurchases(C.buyPlan(lines, new Set(["Asset:2", "Bundle:192"]), new Set()), 10, H.deps);
  assert.ok(!H.sent.some((s) => /\/item\/(2|192)\//.test(s.url)), "nothing for excluded lines");
  assert.equal(H.sent.length, 2);
}
console.log("copyoutfit: ok");
