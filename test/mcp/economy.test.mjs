// Part D worker ops (groups/economy) and node-side runs (scripts/tools/economy.mjs). Fake responses only; no network.
// Every action asserts its endpoint, method and key body fields; every money path also proves a mismatch sends nothing.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadOld } from "./old.mjs";

const store = {};
globalThis.chrome = {
  cookies: { get: async () => ({ value: `login ${who} ${runs}` }) }, runtime: { onMessage: { addListener() {} } },
  storage: { local: { get: async (k) => ({ [k]: store[k] }), set: async (o) => { Object.assign(store, o); } } },
};
const E = await loadOld({ more: 'export { run as handleEconomyRpc, devexQuote } from "./features/mcp/groups/economy/economy";' });

const json = (data, status = 200) => new Response(data === undefined ? "" : JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
const ME = 1, C = "11111111-2222-3333-4444-555555555555", I1 = "aaaaaaaa-0000-0000-0000-000000000001", I2 = "bbbbbbbb-0000-0000-0000-000000000002", P = "cccccccc-0000-0000-0000-000000000003";
let runs = 0; // a fresh login per run: who is signed in is asked once per login
let who = ME; // the signed-in user
/** As if every finished purchase ended 11 minutes earlier: before that "not owned" is not believed. */
const later = () => { for (const j of Object.values(store["mcp.jobs"] ?? {})) if (j.ids?.ended) j.ids.ended -= 11 * 60_000; };
const openJobs = () => Object.values(store["mcp.jobs"] ?? {}).filter((j) => j.state === "unknown" || j.state === "sending");
/** Runs one op against routes [[urlPart or RegExp, data | (url, init) => Response]]; returns {r, calls, writes}. Unmatched URLs answer {}. */
async function run(op, params, routes = []) {
  runs++;
  const calls = [];
  const f = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? "GET", body: typeof init.body === "string" ? JSON.parse(init.body) : init.body });
    if (url.endsWith("/v1/users/authenticated")) return json({ id: who });
    for (const [m, v] of routes) if (typeof m === "string" ? url.includes(m) : m.test(url)) return typeof v === "function" ? v(url, init) : json(v);
    return json({});
  };
  const r = await E.handleEconomyRpc(op, params, f);
  return { r, calls, writes: calls.filter((c) => c.method !== "GET" && !c.url.endsWith("/catalog/items/details") && !c.url.includes("get-asset-details")) };
}
const last = (calls) => calls[calls.length - 1];
const okData = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r.data; };

// ── Simple reads and writes: [op, params, method, url, body subset, routes] ──
const CASES = [
  ["eco.wallet", { action: "balance" }, "GET", "https://economy.roblox.com/v1/user/currency"],
  ["eco.wallet", { action: "totals", timeFrame: "Week" }, "GET", "https://apis.roblox.com/transaction-records/v1/users/1/transaction-totals?timeFrame=Week&transactionType=summary"],
  ["eco.wallet", { action: "premium" }, "GET", "https://premiumfeatures.roblox.com/v1/users/1/validate-membership"],
  ["eco.trades", { action: "list", tradeType: "Inbound", limit: 30 }, "GET", "https://trades.roblox.com/v1/trades/Inbound?limit=50&sortOrder=Desc"],
  ["eco.trades", { action: "count", tradeType: "Completed" }, "GET", "https://trades.roblox.com/v1/trades/Completed/count"],
  ["eco.trades", { action: "can_trade" }, "GET", "https://trades.roblox.com/v2/users/me/can-trade"],
  ["eco.trades", { action: "can_trade", userId: 9 }, "GET", "https://trades.roblox.com/v2/users/9/can-trade-with"],
  ["eco.trades", { action: "tradable_items", userId: 9 }, "GET", "https://trades.roblox.com/v2/users/9/tradableItems?limit=50"],
  ["eco.trades", { action: "value_settings_get" }, "GET", "https://accountsettings.roblox.com/v1/trade-value"],
  ["eco.trades", { action: "value_settings_set", tradeValue: "High" }, "POST", "https://accountsettings.roblox.com/v1/trade-value", { tradeValue: 4 }],
  ["eco.trades", { action: "decline", tradeId: 77 }, "POST", "https://trades.roblox.com/v1/trades/77/decline", {}],
  ["eco.trades", { action: "cancel", tradeId: 78 }, "POST", "https://trades.roblox.com/v1/trades/78/decline", {}],
  ["eco.buy", { action: "search", keyword: "hat", creatorType: "Group", creatorId: 7, maxPrice: 50 }, "GET", "https://catalog.roblox.com/v2/search/items/details?Keyword=hat&CreatorType=Group&CreatorTargetId=7&MaxPrice=50&limit=30"],
  ["eco.buy", { action: "details", itemType: "Bundle", id: 5 }, "GET", "https://catalog.roblox.com/v1/catalog/items/5/details?itemType=Bundle"],
  ["eco.buy", { action: "details", ids: [5, 6] }, "POST", "https://catalog.roblox.com/v1/catalog/items/details", { items: [{ itemType: "Asset", id: 5 }, { itemType: "Asset", id: 6 }] }],
  ["eco.buy", { action: "details", gamePassId: 8 }, "GET", "https://apis.roblox.com/game-passes/v1/game-passes/8/product-info"],
  ["eco.buy", { action: "resellers", collectibleItemId: C }, "GET", `https://apis.roblox.com/marketplace-sales/v1/item/${C}/resellers?limit=25`],
  ["eco.buy", { action: "resale_data", collectibleItemId: C }, "GET", `https://apis.roblox.com/marketplace-sales/v1/item/${C}/resale-data`],
  ["eco.buy", { action: "owners", collectibleItemId: C }, "GET", `https://inventory.roblox.com/v2/collectible-items/${C}/owners?limit=25&sortOrder=Asc`],
  ["eco.buy", { action: "is_owned", itemType: "Bundle", id: 5 }, "GET", "https://inventory.roblox.com/v1/users/1/items/Bundle/5/is-owned"],
  ["eco.inventory", { action: "list", assetTypeId: 8, userId: 9 }, "GET", "https://inventory.roblox.com/v2/users/9/inventory/8?limit=25&sortOrder=Desc"],
  ["eco.inventory", { action: "collectibles" }, "GET", "https://inventory.roblox.com/v1/users/1/assets/collectibles?limit=25&sortOrder=Desc"],
  ["eco.inventory", { action: "can_view", userId: 9 }, "GET", "https://inventory.roblox.com/v1/users/9/can-view-inventory"],
  ["eco.inventory", { action: "delete_item", assetId: 44 }, "DELETE", "https://inventory.roblox.com/v2/inventory/asset/44"],
  ["eco.inventory", { action: "collection_add", itemType: "Asset", id: 44 }, "POST", "https://inventory.roblox.com/v1/collections/items/Asset/44"],
  ["eco.inventory", { action: "collection_remove", itemType: "Bundle", id: 45 }, "DELETE", "https://inventory.roblox.com/v1/collections/items/Bundle/45"],
  ["eco.private_servers", { action: "list_game", placeId: 3 }, "GET", "https://games.roblox.com/v1/games/3/private-servers?limit=100"],
  ["eco.private_servers", { action: "list_mine", tab: 1 }, "GET", "https://games.roblox.com/v1/private-servers/my-private-servers?privateServersTab=1&itemsPerPage=25"],
  ["eco.private_servers", { action: "get", privateServerId: 12 }, "GET", "https://games.roblox.com/v1/vip-servers/12"],
  ["eco.private_servers", { action: "update", privateServerId: 12, name: " New ", active: false }, "PATCH", "https://games.roblox.com/v1/vip-servers/12", { name: "New", active: false }],
  ["eco.private_servers", { action: "rotate_link", privateServerId: 12 }, "PATCH", "https://games.roblox.com/v1/vip-servers/12", { newJoinCode: true }],
  ["eco.private_servers", { action: "access", privateServerId: 12, friendsAllowed: true, usersToAdd: [5], usersToRemove: [6] }, "PATCH", "https://games.roblox.com/v1/vip-servers/12/permissions", { friendsAllowed: true, usersToAdd: [5], usersToRemove: [6] }],
  ["eco.group_payouts", { action: "restriction", groupId: 7 }, "GET", "https://groups.roblox.com/v1/groups/7/payout-restriction"],
  ["eco.group_payouts", { action: "recurring_get", groupId: 7 }, "GET", "https://groups.roblox.com/v1/groups/7/payouts"],
  ["eco.group_payouts", { action: "eligibility", groupId: 7, userIds: [5, 6] }, "GET", "https://economy.roblox.com/v1/groups/7/users-payout-eligibility?userIds=5&userIds=6"],
  ["eco.favorites", { action: "item_get", itemType: "Asset", id: 4 }, "GET", "https://catalog.roblox.com/v1/favorites/users/1/assets/4/favorite"],
  ["eco.favorites", { action: "item_add", itemType: "Bundle", id: 4 }, "POST", "https://catalog.roblox.com/v1/favorites/users/1/bundles/4/favorite"],
  ["eco.favorites", { action: "item_remove", itemType: "Asset", id: 4 }, "DELETE", "https://catalog.roblox.com/v1/favorites/users/1/assets/4/favorite"],
  ["eco.favorites", { action: "game_get", universeId: 2 }, "GET", "https://games.roblox.com/v1/games/2/favorites"],
  ["eco.favorites", { action: "game_favorite", universeId: 2 }, "POST", "https://games.roblox.com/v1/games/2/favorites", { isFavorited: true }],
  ["eco.favorites", { action: "game_unfavorite", universeId: 2 }, "POST", "https://games.roblox.com/v1/games/2/favorites", { isFavorited: false }],
  ["eco.favorites", { action: "vote_get", universeId: 2 }, "GET", "https://games.roblox.com/v1/games/2/votes/user"],
  ["eco.favorites", { action: "vote", universeId: 2, vote: null }, "PATCH", "https://games.roblox.com/v1/games/2/user-votes", { vote: null }],
  ["eco.favorites", { action: "follow_get", universeId: 2 }, "GET", "https://followings.roblox.com/v1/users/1/universes/2/status"],
  ["eco.favorites", { action: "follow_game", universeId: 2 }, "POST", "https://followings.roblox.com/v1/users/1/universes/2"],
  ["eco.favorites", { action: "unfollow_game", universeId: 2 }, "DELETE", "https://followings.roblox.com/v1/users/1/universes/2"],
];
for (const [op, params, method, url, body] of CASES) {
  test(`${op} ${params.action} -> ${method} ${url.replace(/\?.*/, "")}`, async () => {
    const { r, calls } = await run(op, params);
    okData(r);
    const c = last(calls);
    assert.equal(c.method, method);
    assert.equal(c.url, url);
    if (body) assert.deepEqual(c.body, body);
  });
}

test("writes honour dryRun: the exact request comes back and nothing is sent", async () => {
  for (const [op, params, method, url, body] of CASES.filter((c) => c[2] !== "GET" && c[1].action !== "details")) {
    const { r, writes } = await run(op, { ...params, dryRun: true });
    const d = okData(r);
    assert.equal(writes.length, 0, `${op} ${params.action}`);
    assert.equal(d.method, method); assert.equal(d.url, url);
    if (body) assert.deepEqual(d.body, body);
  }
});

test("resellers and resale_data by assetId go through the collectible id; an asset without one is refused", async () => {
  const details = (extra) => [["/v2/assets/1029025/details", { AssetId: 1029025, ProductType: "Collectible Item", IsLimited: true, ...extra }]];
  for (const [action, tail] of [["resellers", "resellers?limit=25"], ["resale_data", "resale-data"]]) {
    const { r, calls } = await run("eco.buy", { action, assetId: 1029025 }, details({ CollectibleItemId: C }));
    okData(r);
    assert.deepEqual(calls.map((c) => c.url), ["https://economy.roblox.com/v2/assets/1029025/details", `https://apis.roblox.com/marketplace-sales/v1/item/${C}/${tail}`]);
    for (const none of [{}, { CollectibleItemId: null }]) {
      const x = await run("eco.buy", { action, assetId: 1029025 }, details(none));
      assert.equal(x.r.code, "not_collectible"); assert.equal(x.calls.length, 1, "nothing asked after the details");
    }
  }
});

test("bad input is refused before any request", async () => {
  for (const [op, p] of [["eco.trades", { action: "list", tradeType: "Bogus" }], ["eco.trades", { action: "decline" }], ["eco.buy", { action: "owners", collectibleItemId: "x" }],
    ["eco.private_servers", { action: "update", privateServerId: 1, name: "x".repeat(51) }], ["eco.wallet", { action: "devex_request", expectedRobux: 1, expectedCash: "1" }],
    ["eco.trades", { action: "decline", tradeId: 1, twoStepCode: "12ab56" }], ["eco.wallet", { action: "nope" }], ["eco.nope", { action: "x" }]]) {
    const { r, calls } = await run(op, p);
    assert.equal(r.ok, false, JSON.stringify(p));
    assert.equal(calls.filter((c) => !c.url.endsWith("/users/authenticated")).length, 0, JSON.stringify(p));
  }
});

// ── Wallet ──
let txN = 0;
const tx = (id, name, amount, created, pending = false) => ({ id: 1000 + ++txN, transactionType: "Sale", created, isPending: pending, details: { id, name, type: "Asset" }, currency: { amount, type: "Robux" }, agent: { id: 9, type: "User", name: "buyer" } });
test("wallet transactions and sales_by_item: newest first, grouped by item and UTC day, from Sale rows only", async () => {
  const rows = [tx(5, "Hat", 70, "2026-12-19T10:00:00Z"), tx(5, "Hat", 70, "2026-12-19T12:00:00Z", true), tx(6, "Shirt", 3, "2026-12-18T23:00:00Z")];
  let { r, calls } = await run("eco.wallet", { action: "transactions", transactionType: "Sale", limit: 10 }, [["transactions?", { data: rows, nextPageCursor: "n1" }]]);
  assert.equal(calls[1].url, "https://apis.roblox.com/transaction-records/v1/users/1/transactions?transactionType=Sale&limit=10&sortOrder=Desc");
  assert.equal(okData(r).count, 3); assert.equal(r.data.nextCursor, "n1");
  ({ r, calls } = await run("eco.wallet", { action: "sales_by_item", groupId: 7, pages: 2 }, [[/cursor=c2/, { data: [rows[2]], nextPageCursor: null }], ["transactions?", { data: rows.slice(0, 2), nextPageCursor: "c2" }]]));
  assert.equal(calls[0].url, "https://apis.roblox.com/transaction-records/v1/groups/7/transactions?transactionType=Sale&limit=100&sortOrder=Desc");
  const d = okData(r);
  assert.equal(d.complete, true); assert.equal(d.sales, 3);
  assert.deepEqual(d.items[0], { itemId: 5, itemType: "Asset", name: "Hat", sales: 2, robux: 140, pendingRobux: 70, days: { "2026-12-19": 2 } });
  assert.equal(d.from, "2026-12-18T23:00:00.000Z");
});

const FIAT = { robuxAt35WatermarkRobux: 10000, robuxAt38WatermarkRobux: 0, effectiveO18Robux: 0, robuxAt35ToUsdRate: 0.0035, robuxAt38ToUsdRate: 0.0038, effectiveO18ToUsdRate: 0, shouldDisplayEffectiveO18Robux: false };
const DEVEX = [
  ["developer-exchange/info", { canProceedToCashout: true, minRobuxToCashOut: 30000, maxRobuxCanCashOut: 50000, lastImbursementSubmissionDate: "2026-01-01T00:00:00Z" }],
  ["developer-exchange/eligibility", { decision: { isEligible: true } }], ["developer-exchange-rate", { rate: 0.0038, "currency-code": "USD" }],
  ["devexEligibleRobux", { eligibleRobux: 50000 }], ["estimated-fiat?robuxAmount=0", FIAT], ["/user/currency", { robux: 60000 }],
];
test("devexQuote splits robux over the rate tiers like the DevEx page", () => {
  const q = E.devexQuote(50000, FIAT);
  assert.deepEqual(q.buckets.map((x) => [x.key, x.robux]), [["R35", 10000], ["R38", 40000]]);
  assert.equal(q.cashUsd, 187); assert.equal(q.standardAmount, 50000); assert.equal(q.o18Amount, 0);
  const o = E.devexQuote(50000, { ...FIAT, shouldDisplayEffectiveO18Robux: true, effectiveO18Robux: 5000, effectiveO18ToUsdRate: 0.005 });
  assert.equal(o.o18Amount, 5000); assert.equal(o.standardAmount, 45000); assert.equal(o.cashUsd, 25 + 35 + 133);
});
test("devex_info reads info, eligibility, rate, eligible robux and the estimate, and quotes the cashable amount", async () => {
  const { r, calls } = await run("eco.wallet", { action: "devex_info" }, DEVEX);
  const d = okData(r);
  for (const u of ["https://economy.roblox.com/v1/developer-exchange/info", "https://billing.roblox.com/v1/developer-exchange/eligibility", "https://billing.roblox.com/v1/developer-exchange-rate",
    "https://apis.roblox.com/creator-devex-data-service/v1/devexEligibleRobux", "https://billing.roblox.com/v1/estimated-fiat?robuxAmount=0"]) assert.ok(calls.some((c) => c.url === u), u);
  assert.equal(d.cashableRobux, 50000); assert.equal(d.quote.cashUsd, 187);
});
test("DevEx: Roblox's 20 billion limit per cash-out is never what you have; the lowest of limit, balance and eligible Robux counts", async () => {
  // Live answers of 2026-12-20 on an account with 881 Robux, but with both of Roblox's own blocks lifted, so only the amount can refuse.
  const info = { canProceedToCashout: true, minRobuxToCashOut: 30000, maxRobuxCanCashOut: 20000000000, lastImbursementSubmissionDate: null };
  const real = [["developer-exchange/info", info], ["devexEligibleRobux", { eligibleRobux: 881, updatedUtc: "2026-12-18T00:00:00Z" }], ["/user/currency", { robux: 881 }], ...DEVEX];
  const d = okData((await run("eco.wallet", { action: "devex_info" }, real)).r);
  assert.deepEqual([d.cashableRobux, d.quote.robux, d.canCashOutNow], [881, 881, false]);
  for (const p of [{}, { robux: 30000, expectedRobux: 30000 }, { robux: 20000000000, expectedRobux: 20000000000 }]) {
    const { r, writes } = await run("eco.wallet", { ...DX, ...p }, real);
    assert.deepEqual([r.ok, r.code, writes.length], [false, "bad_request", 0], JSON.stringify(r)); assert.match(r.error, /881 Robux, below/);
  }
  for (const [lower, cash] of [["/user/currency", { robux: 40000 }], ["devexEligibleRobux", { eligibleRobux: 40000 }]]) {
    const { r, writes } = await run("eco.wallet", DX, [[lower, cash], ...DEVEX]);
    assert.deepEqual([r.code, writes.length], ["price_changed", 0], lower);
  }
  for (const gone of [["/user/currency", {}], ["devexEligibleRobux", {}]]) {
    const { r, writes } = await run("eco.wallet", DX, [gone, ...DEVEX]);
    assert.deepEqual([r.code, writes.length], ["price_unknown", 0], gone[0]);
  }
});
test("wallet groupId: balance and totals are the community's; actions about your own account refuse it", async () => {
  const routes = [["/v1/groups/7/currency", { robux: 0 }], ["/v1/groups/7/revenue/summary/Week", { itemSaleRobux: 0 }], ["/user/currency", { robux: 881 }], ["transaction-totals", { salesTotal: 5 }]];
  let { r, calls } = await run("eco.wallet", { action: "balance", groupId: 7 }, routes);
  assert.deepEqual([okData(r), calls.map((c) => c.url)], [{ robux: 0 }, ["https://economy.roblox.com/v1/groups/7/currency"]]);
  ({ r, calls } = await run("eco.wallet", { action: "totals", timeFrame: "Week", groupId: 7 }, routes));
  assert.deepEqual([okData(r), calls.map((c) => c.url)], [{ itemSaleRobux: 0 }, ["https://economy.roblox.com/v1/groups/7/revenue/summary/Week"]]);
  assert.equal(okData((await run("eco.wallet", { action: "balance" }, routes)).r).robux, 881);
  for (const action of ["premium", "devex_info", "devex_request"]) { const x = await run("eco.wallet", { ...DX, action, groupId: 7 }, DEVEX); assert.deepEqual([x.r.code, x.calls.length], ["bad_request", 0], action); }
});
const DX = { action: "devex_request", expectedRobux: 50000, expectedCash: 187, firstName: "A", lastName: "B", email: "a@b.co", password: "pw-secret" };
test("devex_request sends the page's body once, with the live amount and tier split", async () => {
  const { r, writes } = await run("eco.wallet", DX, DEVEX);
  assert.equal(okData(r).cashUsd, 187);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].url, "https://billing.roblox.com/v1/developer-exchange-request");
  assert.deepEqual(writes[0].body, { firstName: "A", lastName: "B", emailAddress: "a@b.co", password: "pw-secret", robuxAmount: 50000, standardAmount: 50000, o18Amount: 0 });
  assert.ok(!JSON.stringify(store).includes("pw-secret"), "password never stored");
});
test("devex_request guard: a different Robux amount or cash value refuses and sends nothing", async () => {
  for (const [p, code] of [[{ expectedRobux: 49999 }, "price_changed"], [{ expectedCash: 186.99 }, "price_changed"]]) {
    const { r, writes } = await run("eco.wallet", { ...DX, ...p }, DEVEX);
    assert.equal(r.code, code, JSON.stringify(p)); assert.equal(writes.length, 0);
  }
  const { r, writes } = await run("eco.wallet", DX, [["developer-exchange/eligibility", { decision: { isEligible: false, ineligibilityReason: "x" } }], ...DEVEX]);
  assert.equal(r.code, "not_eligible"); assert.equal(writes.length, 0);
});
test("devex_request dryRun shows the quote and body with the password redacted; sends nothing", async () => {
  const { password, ...noPw } = DX;
  const { r, writes } = await run("eco.wallet", { ...noPw, dryRun: true }, DEVEX);
  const d = okData(r);
  assert.equal(writes.length, 0); assert.equal(d.body.password, "(read from passwordFile)"); assert.equal(d.body.robuxAmount, 50000); assert.equal(d.quote.cashUsd, 187);
});
test("devex_request after an unconfirmed send: refused until a newer Roblox submission proves it, then nothing is sent again; force sends", async () => {
  const fail = await run("eco.wallet", DX, [["developer-exchange-request", () => json({}, 503)], ...DEVEX]);
  assert.equal(fail.r.code, "unknown_outcome"); assert.match(fail.r.error, /devex_info/); assert.doesNotMatch(fail.r.error, /same idempotency key/);
  const same = await run("eco.wallet", DX, DEVEX);
  assert.equal(same.r.code, "unknown_outcome"); assert.equal(same.writes.length, 0, "an old submission date does not settle it");
  // another account neither sees nor settles that job
  who = 2;
  try { assert.equal(okData((await run("eco.wallet", DX, DEVEX)).r).robux, 50000); } finally { who = ME; }
  assert.equal(openJobs().filter((j) => j.kind === "devex").length, 1);
  const newer = [["developer-exchange/info", { ...DEVEX[0][1], lastImbursementSubmissionDate: new Date(Date.now() + 1000).toISOString() }], ...DEVEX];
  const look = await run("eco.wallet", { ...DX, dryRun: true }, newer);
  assert.equal(okData(look.r).reconciled, true); assert.equal(openJobs().filter((j) => j.kind === "devex").length, 1, "a dry run settles nothing");
  const again = await run("eco.wallet", DX, newer);
  assert.equal(okData(again.r).reconciled, true); assert.equal(again.writes.length, 0); assert.equal(openJobs().filter((j) => j.kind === "devex").length, 0);
  await run("eco.wallet", DX, [["developer-exchange-request", () => json({}, 503)], ...DEVEX]);
  const forced = await run("eco.wallet", { ...DX, force: true }, DEVEX);
  okData(forced.r); assert.equal(forced.writes.length, 1);
});
test("devex_request: unreadable limits, eligibility or rates refuse; dryRun needs no expected values", async () => {
  for (const [part, data] of [["developer-exchange/info", { canProceedToCashout: true, maxRobuxCanCashOut: 50000 }], ["developer-exchange/eligibility", {}], ["estimated-fiat?robuxAmount=0", { ...FIAT, robuxAt35ToUsdRate: undefined }],
    ["estimated-fiat?robuxAmount=0", { ...FIAT, robuxAt35WatermarkRobux: undefined }]]) {
    const { r, writes } = await run("eco.wallet", DX, [[part, data], ...DEVEX]);
    assert.equal(r.code, "price_unknown", part); assert.equal(writes.length, 0);
  }
  const { password, expectedRobux, expectedCash, ...quote } = DX;
  const d = await run("eco.wallet", { ...quote, dryRun: true }, DEVEX);
  assert.equal(okData(d.r).quote.cashUsd, 187); assert.equal(d.writes.length, 0);
});
test("wallet reports rows it could not read instead of dropping them", async () => {
  const { r } = await run("eco.wallet", { action: "sales_by_item" }, [["transactions?", { data: [tx(5, "Hat", 70, "2026-12-19T10:00:00Z"), { ...tx(5, "Hat", 70, "2026-12-19T10:00:00Z"), currency: {} }], nextPageCursor: null }]]);
  assert.equal(okData(r).sales, 1); assert.equal(r.data.unreadableRows, 1);
});

// ── Trades ──
const offer = (uid, robux, ids) => ({ user: { id: uid, name: "u" + uid }, robux, items: ids.map((id) => ({ collectibleItemInstanceId: id, itemName: "Item", itemTarget: { itemType: "Asset", targetId: "1029025" }, recentAveragePrice: 900, serialNumber: null })) });
const TRADE = { tradeId: 77, status: "Open", participantAOffer: offer(9, 0, [I2]), participantBOffer: offer(ME, 100, [I1]) };
const tradable = (id) => ({ items: [{ collectibleItemId: C, instances: [{ collectibleItemInstanceId: id, isOnHold: false }] }], nextPageCursor: null });
const ROL = ["api.rolimons.com", () => json({ success: true, item_count: 1, items: { 1029025: ["Item", "I", 900, 1500, 1500, 2, 2, -1, -1, -1, 1] } })];
test("trades get: both sides from your view, with Rolimons values and RAP, and the exact accept guard", async () => {
  const { r, calls } = await run("eco.trades", { action: "get", tradeId: 77 }, [["/v2/trades/77", TRADE], ROL]);
  assert.ok(calls.some((c) => c.url === "https://trades.roblox.com/v2/trades/77"));
  const d = okData(r);
  assert.equal(d.you.userId, ME); assert.equal(d.you.totalValue, 1500); assert.equal(d.them.totalRap, 900);
  assert.deepEqual(d.accept, { give: [I1], get: [I2], robuxGive: 100, robuxGet: 0 });
});
test("trades get: a bundle is named as one, and its side has no total value", async () => {
  // breaks when a bundle's RAP counts as its value: an agent would decide by a number the page refuses to give
  const [bundle] = offer(9, 0, [I2]).items; bundle.itemTarget = { itemType: "Bundle", targetId: "55" };
  const { r } = await run("eco.trades", { action: "get", tradeId: 77 }, [["/v2/trades/77", { ...TRADE, participantAOffer: { ...TRADE.participantAOffer, items: [bundle] } }], ROL]);
  const { them, you } = okData(r); assert.deepEqual([them.items[0].assetId, them.items[0].bundleId, them.totalRap, them.totalValue, you.totalValue], [null, 55, 900, null, 1500]);
});
test("trades values reads Rolimons", async () => {
  const d = okData((await run("eco.trades", { action: "values", assetIds: [1029025] }, [ROL])).r);
  assert.deepEqual(d.items[0], { assetId: 1029025, value: 1500, rap: 900, name: "Item" });
});
test("trades count Outbound pages the list (Outbound/count answers 400)", async () => {
  const { r, calls } = await run("eco.trades", { action: "count", tradeType: "Outbound" }, [["Outbound", { data: [{ id: 1 }, { id: 2 }], nextPageCursor: null }]]);
  assert.equal(okData(r).count, 2); assert.equal(calls[0].url, "https://trades.roblox.com/v1/trades/Outbound?limit=100&sortOrder=Desc");
});
test("trades send: ownership re-read on both sides, then the v2 body", async () => {
  const p = { action: "send", userId: 9, give: [I1], get: [I2], robuxGive: 5, robuxGet: 0, twoStepCode: "123456" };
  const { r, writes } = await run("eco.trades", p, [["/users/1/tradableItems", tradable(I1)], ["/users/9/tradableItems", tradable(I2)], ["/trades/send", { tradeId: 99 }]]);
  okData(r);
  assert.equal(writes.length, 1); assert.equal(writes[0].url, "https://trades.roblox.com/v2/trades/send");
  assert.deepEqual(writes[0].body, { senderOffer: { userId: ME, robux: 5, collectibleItemInstanceIds: [I1] }, recipientOffer: { userId: 9, robux: 0, collectibleItemInstanceIds: [I2] } });
});
test("trades send refuses an item its owner cannot trade and sends nothing", async () => {
  const { r, writes } = await run("eco.trades", { action: "send", userId: 9, give: [I1], get: [I2] }, [["/users/1/tradableItems", tradable(I2)], ["/users/9/tradableItems", tradable(I2)]]);
  assert.equal(r.code, "not_owned"); assert.deepEqual(r.details.missing, [I1]); assert.equal(writes.length, 0);
  // more items than are read: nobody knows, so it is not said that they don't have it
  let page = 0; const cut = await run("eco.trades", { action: "send", userId: 9, give: [I1], get: [I2] }, [["/users/1/tradableItems", tradable(I1)], ["/users/9/tradableItems", () => json({ ...tradable(P), nextPageCursor: `c${++page}` })]]);
  assert.equal(cut.r.code, "lookup_failed"); assert.deepEqual(cut.r.details.missing, [I2]); assert.equal(cut.writes.length, 0);
});
test("trades counter: the other user comes from the live trade", async () => {
  const { r, writes } = await run("eco.trades", { action: "counter", tradeId: 77, give: [I1], get: [I2] }, [["/v2/trades/77", TRADE], ["/users/1/tradableItems", tradable(I1)], ["/users/9/tradableItems", tradable(I2)]]);
  okData(r);
  assert.equal(writes[0].url, "https://trades.roblox.com/v2/trades/77/counter"); assert.equal(writes[0].body.recipientOffer.userId, 9);
});
test("trades accept: sends only when the live trade matches give/get/robux exactly", async () => {
  const good = { action: "accept", tradeId: 77, give: [I1], get: [I2], robuxGive: 100, robuxGet: 0 };
  let { r, writes } = await run("eco.trades", good, [["/v2/trades/77", TRADE]]);
  okData(r); assert.equal(writes[0].url, "https://trades.roblox.com/v1/trades/77/accept"); assert.equal(writes[0].method, "POST");
  for (const bad of [{ robuxGive: 99 }, { get: [] }, { give: [I2] }]) {
    ({ r, writes } = await run("eco.trades", { ...good, ...bad }, [["/v2/trades/77", TRADE]]));
    assert.equal(r.code, "trade_changed", JSON.stringify(bad)); assert.equal(writes.length, 0);
  }
  ({ r, writes } = await run("eco.trades", { ...good, dryRun: true }, [["/v2/trades/77", TRADE]]));
  assert.equal(okData(r).dryRun, true); assert.equal(writes.length, 0);
});

test("trades: an unreadable item or Robux amount blocks accept and its ready-made arguments", async () => {
  const extra = structuredClone(TRADE); extra.participantAOffer.items.push({ userAssetId: 999 });
  const noRobux = structuredClone(TRADE); delete noRobux.participantBOffer.robux;
  const twice = structuredClone(TRADE); twice.participantAOffer.items.push(twice.participantAOffer.items[0]);
  for (const t of [extra, noRobux, twice]) {
    const g = await run("eco.trades", { action: "get", tradeId: 77 }, [["/v2/trades/77", t], ROL]);
    assert.equal(okData(g.r).accept, undefined); assert.ok(g.r.data.note);
    const a = await run("eco.trades", { action: "accept", tradeId: 77, give: [I1], get: [I2], robuxGive: 100, robuxGet: 0 }, [["/v2/trades/77", t]]);
    assert.equal(a.r.code, "bad_response"); assert.equal(a.writes.length, 0);
  }
  const noRap = structuredClone(TRADE); delete noRap.participantAOffer.items[0].recentAveragePrice;
  assert.equal(okData((await run("eco.trades", { action: "get", tradeId: 77 }, [["/v2/trades/77", noRap], ROL])).r).them.totalRap, null);
});
test("trades accept dryRun shows the live trade without the expected sides; a wrong userId is refused", async () => {
  const d = await run("eco.trades", { action: "accept", tradeId: 77, dryRun: true }, [["/v2/trades/77", TRADE]]);
  assert.deepEqual(okData(d.r).live, { give: [I1], get: [I2], robuxGive: 100, robuxGet: 0 }); assert.equal(d.writes.length, 0);
  const x = await run("eco.trades", { action: "counter", tradeId: 77, userId: 10, give: [I1], get: [I2] }, [["/v2/trades/77", TRADE]]);
  assert.equal(x.r.code, "bad_request"); assert.equal(x.writes.length, 0);
});

// ── Buying ──
const ASSET = { AssetId: 5, Name: "Hat", IsForSale: true, PriceInRobux: 50, Creator: { CreatorTargetId: 7, CreatorType: "Group", Name: "G" }, CollectibleItemId: C, CollectibleProductId: P };
test("buy: re-reads the price, checks ownership, sends the collectible purchase with Roblox's guard fields", async () => {
  const { r, calls, writes } = await run("eco.buy", { action: "buy", itemType: "Asset", id: 5, expectedPrice: 50 }, [["/v2/assets/5/details", ASSET], ["is-owned", false], ["purchase-item", { purchased: true, purchaseResult: "Purchase transaction success.", pending: false }]]);
  assert.equal(okData(r).bought, true);
  assert.ok(calls.some((c) => c.url === "https://economy.roblox.com/v2/assets/5/details"));
  assert.equal(writes.length, 1);
  assert.equal(writes[0].url, `https://apis.roblox.com/marketplace-sales/v1/item/${C}/purchase-item`);
  const bd = writes[0].body;
  assert.deepEqual([bd.expectedPrice, bd.expectedCurrency, bd.expectedSellerId, bd.expectedSellerType, bd.expectedPurchaserId, bd.collectibleProductId], [50, 1, 7, "Group", "1", P]);
  assert.match(bd.idempotencyKey, /^[0-9a-f-]{36}$/);
});
test("buy: a purchase Roblox has not finished is not reported as bought, and is not sent twice", async () => {
  later(); const routes = [["/v2/assets/55/details", { ...ASSET, AssetId: 55 }], ["is-owned", false], ["purchase-item", { purchased: true, pending: true, purchaseResult: "Purchase transaction success." }]];
  const { r } = await run("eco.buy", { action: "buy", itemType: "Asset", id: 55, expectedPrice: 50 }, routes);
  assert.deepEqual([okData(r).bought, r.data.pending], [false, true]);
  const again = await run("eco.buy", { action: "buy", itemType: "Asset", id: 55, expectedPrice: 50 }, routes);
  assert.deepEqual([again.r.code, again.writes.length], ["unknown_outcome", 0]);
  const owned = await run("eco.buy", { action: "buy", itemType: "Asset", id: 55, expectedPrice: 50 }, [["/v2/assets/55/details", { ...ASSET, AssetId: 55 }], ["is-owned", true]]);
  assert.equal(okData(owned.r).reconciled, true, "owning it settles the open purchase");
});
test("buy guard: a changed price refuses and sends nothing; dryRun quotes without sending", async () => {
  for (const expectedPrice of [49, 51]) {
    const { r, writes } = await run("eco.buy", { action: "buy", id: 5, expectedPrice }, [["/v2/assets/5/details", ASSET]]);
    assert.equal(r.code, "price_changed"); assert.equal(writes.length, 0);
  }
  const { r, writes } = await run("eco.buy", { action: "buy", id: 5, expectedPrice: 50, dryRun: true }, [["/v2/assets/5/details", ASSET], ["is-owned", false]]);
  const d = okData(r);
  assert.equal(writes.length, 0); assert.equal(d.quote.price, 50); assert.equal(d.body.expectedPrice, 50);
});
test("buy game pass: product-info price, then the economy products route", async () => {
  const GP = { TargetId: 8, ProductId: 81, PriceInRobux: 25, IsForSale: true, Name: "VIP", Creator: { CreatorTargetId: 3, CreatorType: "User" } };
  const { r, calls, writes } = await run("eco.buy", { action: "buy", gamePassId: 8, expectedPrice: 25 }, [["/game-passes/8/product-info", GP], ["is-owned", false], ["purchases/products/81", { purchased: true }]]);
  okData(r);
  assert.ok(calls.some((c) => c.url === "https://inventory.roblox.com/v1/users/1/items/GamePass/8/is-owned"));
  assert.equal(writes[0].url, "https://economy.roblox.com/v1/purchases/products/81");
  assert.deepEqual(writes[0].body, { expectedCurrency: 1, expectedPrice: 25, expectedSellerId: 3 });
});
// Break: use the answer without looking whose it is. Ownership was checked for the asked item only.
test("buy: an answer about another item, bundle or game pass, or without an id, buys nothing", async () => {
  const pass = { TargetId: 21, ProductId: 81, PriceInRobux: 50, IsForSale: true, Name: "VIP", Creator: { CreatorTargetId: 3, CreatorType: "User" } }, { TargetId: _, ...noId } = pass;
  const bundle = { id: 21, name: "B", product: { id: 4, isForSale: true, priceInRobux: 50 }, creator: { id: 3, type: "User", name: "s" } };
  for (const [p, at, answer] of [[{ id: 20 }, "/v2/assets/20/details", { ...ASSET, AssetId: 21 }], [{ id: 20, itemType: "Bundle" }, "/bundles/20/details", bundle], [{ gamePassId: 20 }, "/20/product-info", pass], [{ gamePassId: 20 }, "/20/product-info", noId]]) for (const dryRun of [undefined, true]) {
    const { r, writes } = await run("eco.buy", { action: "buy", expectedPrice: 50, dryRun, ...p }, [[at, answer], ["is-owned", false], ["purchase", { purchased: true }]]);
    assert.equal(r.code, "bad_response", at); assert.equal(writes.length, 0);
  }
});
test("buy after a 5xx: the same item is refused until ownership proves it or force; force reuses the idempotency key", async () => {
  later(); const routes = (r, price = 50, owned = false) => [["/v2/assets/6/details", { ...ASSET, AssetId: 6, PriceInRobux: price }], ["is-owned", owned], ["purchase-item", r]];
  const buy6 = { action: "buy", id: 6, expectedPrice: 50 };
  const a = await run("eco.buy", buy6, routes(() => json({}, 500)));
  assert.equal(a.r.code, "unknown_outcome"); assert.equal(a.writes.length, 1);
  for (const price of [50, 60]) {
    const x = await run("eco.buy", { ...buy6, expectedPrice: price }, routes({ purchased: true }, price));
    assert.equal(x.r.code, "unknown_outcome", "a new price is not a new purchase"); assert.equal(x.writes.length, 0);
  }
  const b2 = await run("eco.buy", { ...buy6, force: true }, routes({ purchased: true }));
  okData(b2.r);
  assert.equal(b2.writes[0].body.idempotencyKey, a.writes[0].body.idempotencyKey);
  const soon = await run("eco.buy", buy6, routes({ purchased: true })); // breaks if a finished purchase only stops calls that were already reading
  assert.deepEqual([soon.r.code, soon.writes.length], ["paid_meanwhile", 0], "bought a moment ago, and Roblox still says not owned");
  later(); await run("eco.buy", buy6, routes(() => { throw Object.assign(new Error("t"), { name: "TimeoutError" }); }));
  const c = await run("eco.buy", buy6, routes({}, 50, true));
  assert.equal(okData(c.r).reconciled, true); assert.equal(c.writes.length, 0); assert.equal(openJobs().filter((j) => j.kind === "buy").length, 0);
});
test("a forced resend that Roblox refuses leaves the first try open; an unreadable ownership check buys nothing", async () => {
  const routes = (r) => [["/v2/assets/9/details", { ...ASSET, AssetId: 9, CollectibleItemId: C.replace("1", "9") }] /* its own sale id, as on Roblox */, ["is-owned", false], ["purchase-item", r]];
  const buy9 = { action: "buy", id: 9, expectedPrice: 50 };
  await run("eco.buy", buy9, routes(() => json({}, 503)));
  assert.equal((await run("eco.buy", { ...buy9, force: true }, routes({ purchased: false, reason: "InsufficientFunds" }))).r.code, "purchase_refused");
  assert.equal((await run("eco.buy", buy9, routes({ purchased: true }))).r.code, "unknown_outcome");
  const x = await run("eco.buy", { ...buy9, id: 10 }, [["/v2/assets/10/details", { ...ASSET, AssetId: 10 }], ["is-owned", () => json({}, 403)]]);
  assert.equal(x.r.ok, false); assert.equal(x.writes.length, 0);
});
test("buy: an ownership check that Roblox answers with an error buys nothing", async () => { // breaks if a failed read counts as "not owned"
  later();
  for (const status of [500, 403]) {
    const x = await run("eco.buy", { action: "buy", id: 77, expectedPrice: 50 }, [["/v2/assets/77/details", { ...ASSET, AssetId: 77, CollectibleItemId: "11111111-2222-3333-4444-000000000077" }], ["is-owned", () => json({}, status)], ["purchase-item", { purchased: true }]]);
    assert.deepEqual([x.r.ok, x.writes.length], [false, 0], String(status));
  }
});
test("conflicting targets are refused before any request", async () => {
  for (const p of [{ action: "buy", id: 5, gamePassId: 8, expectedPrice: 25 }, { action: "resellers", collectibleItemId: C, assetId: 5 }, { action: "details", id: 5, ids: [6] }]) {
    const { r, calls } = await run("eco.buy", p);
    assert.equal(r.code, "bad_request", JSON.stringify(p)); assert.equal(calls.length, 0);
  }
});
test("buy and buy_resale dryRun quote the live price without an expected one; an unreadable price still refuses", async () => {
  const d = await run("eco.buy", { action: "buy", id: 5, dryRun: true }, [["/v2/assets/5/details", ASSET], ["is-owned", false]]);
  assert.equal(okData(d.r).quote.price, 50); assert.equal(d.writes.length, 0);
  const q = await run("eco.buy", { action: "buy_resale", collectibleItemId: C, dryRun: true }, [["/resellers", RESELLERS]]);
  assert.equal(okData(q.r).quote.price, 100); assert.equal(q.writes.length, 0);
});
const RESELLERS = { data: [
  { price: 120, collectibleProductId: P, collectibleItemInstanceId: I1, seller: { sellerId: 30, sellerType: "User" } },
  { price: 100, collectibleProductId: P, collectibleItemInstanceId: I2, seller: { sellerId: 31, sellerType: "User" } }] };
test("buy_resale: an id in capitals is the same item as the page's payment without an answer", async () => { // breaks if the record compares spellings
  const item = "abcdef00-2222-3333-4444-555555555555"; store["mcp.jobs"] = { ...store["mcp.jobs"], page: { id: "page", kind: "buy_resale", at: Date.now(), state: "unknown", token: C, creator: `user:${ME}`, ids: { target: item, instance: I2 } } };
  const x = await run("eco.buy", { action: "buy_resale", collectibleItemId: item.toUpperCase(), expectedPrice: 100 }, [["/resellers", RESELLERS], ["purchase-resale", { purchased: true }]]);
  assert.deepEqual([x.r.code, x.writes.length], ["unknown_outcome", 0]); delete store["mcp.jobs"].page;
});
test("buy_resale: cheapest listing re-read; guard on price and seller; purchase-resale body", async () => {
  const { r, writes } = await run("eco.buy", { action: "buy_resale", collectibleItemId: C, expectedPrice: 100, expectedSellerId: 31 }, [["/resellers", RESELLERS], ["purchase-resale", { purchased: true }]]);
  okData(r);
  assert.equal(writes[0].url, `https://apis.roblox.com/marketplace-sales/v1/item/${C}/purchase-resale`);
  assert.deepEqual([writes[0].body.expectedPrice, writes[0].body.expectedSellerId, writes[0].body.collectibleItemInstanceId], [100, 31, I2]);
  for (const p of [{ expectedPrice: 120 }, { expectedSellerId: 30 }]) {
    const x = await run("eco.buy", { action: "buy_resale", collectibleItemId: C, expectedPrice: 100, ...p }, [["/resellers", RESELLERS]]);
    assert.equal(x.r.code, "price_changed", JSON.stringify(p)); assert.equal(x.writes.length, 0);
  }
});

test("buy_resale after a lost reply: another copy at the same price and seller is never bought; owning the copy settles it", async () => {
  const C2 = "22222222-2222-3333-4444-555555555555", other = { data: [{ ...RESELLERS.data[1], collectibleItemInstanceId: I1 }] };
  const p = { action: "buy_resale", collectibleItemId: C2, expectedPrice: 100, expectedSellerId: 31 };
  const a = await run("eco.buy", p, [["/resellers", RESELLERS], ["purchase-resale", () => json({}, 503)]]);
  assert.equal(a.r.code, "unknown_outcome"); assert.equal(a.writes[0].body.collectibleItemInstanceId, I2);
  const b2 = await run("eco.buy", p, [["resellable-instances", { itemInstances: [] }], ["/resellers", other], ["purchase-resale", { purchased: true }]]);
  assert.equal(b2.r.code, "unknown_outcome"); assert.equal(b2.writes.length, 0);
  const c = await run("eco.buy", p, [["resellable-instances", { itemInstances: [{ collectibleInstanceId: I2, collectibleProductId: P }] }], ["/resellers", other]]);
  assert.equal(okData(c.r).reconciled, true); assert.equal(c.r.data.collectibleItemInstanceId, I2); assert.equal(c.writes.length, 0);
  const d = await run("eco.buy", p, [["/resellers", other], ["purchase-resale", { purchased: true }]]);
  okData(d.r); assert.equal(d.writes[0].body.collectibleItemInstanceId, I1, "asked again after the first is settled: a wanted second copy");
});

// ── Inventory resale ──
const COPIES = { itemInstances: [{ collectibleInstanceId: I1, collectibleItemId: C, collectibleProductId: P, serialNumber: 3, saleState: "OffSale" }] };
const SELL = [["resellable-instances", COPIES], ["get-resale-parameters", { priceFloor: 50, resalePercentageFee: 30 }], ["/resale-data", { recentAveragePrice: 400 }]];
test("inventory resellable_copies lists your copies with Roblox's floor and fee", async () => {
  const { r, calls } = await run("eco.inventory", { action: "resellable_copies", collectibleItemId: C }, SELL);
  assert.equal(okData(r).resaleParameters.priceFloor, 50);
  assert.ok(calls.some((c) => c.url === `https://apis.roblox.com/marketplace-sales/v1/item/${C}/resellable-instances?ownerType=User&ownerId=1&limit=100`));
});
test("inventory sell: your copy, Roblox's floor and minPrice checked, then the resale PATCH", async () => {
  const { r, writes } = await run("eco.inventory", { action: "sell", collectibleItemId: C, instanceId: I1, price: 500, minPrice: 300 }, SELL);
  assert.equal(okData(r).rap, 400);
  assert.equal(writes[0].method, "PATCH"); assert.equal(writes[0].url, `https://apis.roblox.com/marketplace-sales/v1/item/${C}/instance/${I1}/resale`);
  assert.deepEqual(writes[0].body, { price: 500, isOnSale: true, sellerId: ME, sellerType: "User", collectibleProductId: P });
  for (const [p, code] of [[{ price: 40, minPrice: 10 }, "price_floor"], [{ price: 200, minPrice: 300 }, "price_floor"], [{ instanceId: I2 }, "not_owned"]]) {
    const x = await run("eco.inventory", { action: "sell", collectibleItemId: C, instanceId: I1, price: 500, minPrice: 300, ...p }, SELL);
    assert.equal(x.r.code, code, JSON.stringify(p)); assert.equal(x.writes.length, 0);
  }
  let page = 0; const more = () => json({ ...COPIES, nextPageCursor: `c${++page}` }), cut = await run("eco.inventory", { action: "sell", collectibleItemId: C, instanceId: I2, price: 500, minPrice: 300 }, [["resellable-instances", more], ...SELL]);
  assert.equal(cut.r.code, "lookup_failed", "more copies than are read: nobody knows"); assert.equal(cut.writes.length, 0);
});
test("inventory sell refuses when Roblox's floor cannot be read", async () => {
  const x = await run("eco.inventory", { action: "sell", collectibleItemId: C, instanceId: I1, price: 500, minPrice: 300 }, [["get-resale-parameters", {}], ...SELL]);
  assert.equal(x.r.code, "price_unknown"); assert.equal(x.writes.length, 0);
});
test("inventory unsell takes the copy off sale", async () => {
  const { r, writes } = await run("eco.inventory", { action: "unsell", collectibleItemId: C, instanceId: I1 }, SELL);
  okData(r);
  assert.deepEqual(writes[0].body, { isOnSale: false, sellerId: ME, sellerType: "User", collectibleProductId: P });
  const d = await run("eco.inventory", { action: "unsell", collectibleItemId: C, instanceId: I1, dryRun: true }, SELL);
  assert.equal(okData(d.r).dryRun, true); assert.equal(d.writes.length, 0);
});

// ── Private servers ──
const PS = { id: 12, name: "S", active: true, link: "l", joinCode: "j", game: { id: 2, name: "G", rootPlace: { id: 3 } }, subscription: { active: false, price: 100, canRenew: true }, permissions: { friendsAllowed: false, users: [] } };
test("private server subscription: turning renewal on needs the live price; off spends nothing", async () => {
  let { r, writes } = await run("eco.private_servers", { action: "subscription", privateServerId: 12, active: true, expectedPrice: 100 }, [["/vip-servers/12", PS]]);
  okData(r);
  assert.equal(writes[0].url, "https://games.roblox.com/v1/vip-servers/12/subscription"); assert.deepEqual(writes[0].body, { active: true, price: 100 });
  ({ r, writes } = await run("eco.private_servers", { action: "subscription", privateServerId: 12, active: true, expectedPrice: 90 }, [["/vip-servers/12", PS]]));
  assert.equal(r.code, "price_changed"); assert.equal(writes.length, 0);
  ({ r, writes } = await run("eco.private_servers", { action: "subscription", privateServerId: 12, active: false }, [["/vip-servers/12", PS]]));
  okData(r); assert.deepEqual(writes[0].body, { active: false, price: 100 });
});
test("private server update: turning a paid one on needs its price, a free one and one that is on already don't", async () => {
  // breaks when an agent can switch a paid server on without knowing that it costs Robux
  const on = (ps, more = {}) => run("eco.private_servers", { action: "update", privateServerId: 12, active: true, ...more }, [["/vip-servers/12", (_, o) => json(o?.method === "PATCH" ? {} : { ...PS, ...ps })]]);
  for (const [ps, more, code, sent] of [[{ active: false }, {}, "bad_request", 0], [{ active: false }, { expectedPrice: 90 }, "price_changed", 0], [{ active: false, subscription: { active: false } }, { expectedPrice: 100 }, "price_unknown", 0],
    [{ active: false }, { expectedPrice: 100 }, null, 1], [{ active: false, subscription: { ...PS.subscription, price: 0 } }, {}, null, 1], [{ active: true }, {}, null, 1]]) {
    const { r, writes } = await on(ps, more);
    if (code) assert.equal(r.code, code); else okData(r);
    assert.equal(writes.length, sent);
  }
  const look = await on({ active: false }, { dryRun: true });
  assert.equal(okData(look.r).monthlyPrice, 100); assert.equal(look.writes.length, 0);
});
test("private server update: a lost answer to turning a paid one on is refused until the live state settles it", async () => {
  // breaks when turning on goes out without a payment record: an agent sends it again and again
  const on = { action: "update", privateServerId: 14, active: true, expectedPrice: 100 }, off = { ...PS, active: false };
  assert.equal((await run("eco.private_servers", on, [["/vip-servers/14", (_, o) => o?.method === "PATCH" ? json({}, 500) : json(off)]])).r.code, "unknown_outcome");
  const no = await run("eco.private_servers", on, [["/vip-servers/14", off]]);
  assert.equal(no.r.code, "unknown_outcome"); assert.equal(no.writes.length, 0);
  const renew = await run("eco.private_servers", { action: "subscription", privateServerId: 14, active: true, expectedPrice: 100 }, [["/vip-servers/14", off]]);
  assert.equal(renew.r.code, "unknown_outcome", "the other way to pay for the same server"); assert.equal(renew.writes.length, 0);
  const now = await run("eco.private_servers", on, [["/vip-servers/14", PS]]);
  assert.equal(okData(now.r).reconciled, true); assert.equal(now.writes.length, 0);
});
test("private server create: Roblox's expectedPrice guard and an idempotency key kept in a job; dryRun sends nothing", async () => {
  const p = { action: "create", universeId: 2, name: "Mine", expectedPrice: 100 };
  const d = await run("eco.private_servers", { ...p, dryRun: true });
  assert.equal(okData(d.r).body.expectedPrice, 100); assert.equal(d.writes.length, 0);
  const a = await run("eco.private_servers", p, [["vip-servers/2", () => json({}, 502)]]);
  assert.equal(a.r.code, "unknown_outcome");
  assert.equal(a.writes[0].url, "https://games.roblox.com/v1/games/vip-servers/2");
  assert.deepEqual({ ...a.writes[0].body, idempotencyKey: "k" }, { name: "Mine", expectedPrice: 100, isPurchaseConfirmed: true, idempotencyKey: "k" });
  const no = await run("eco.private_servers", { ...p, expectedPrice: 120 }, [["vip-servers/2", { id: 55 }]]);
  assert.equal(no.r.code, "unknown_outcome"); assert.equal(no.writes.length, 0);
  const b2 = await run("eco.private_servers", { ...p, force: true }, [["vip-servers/2", { id: 55 }]]);
  assert.deepEqual([okData(b2.r).agreedPrice, "pricePaid" in b2.r.data], [100, false], "no server id in the answer: no claim that it was paid"); assert.equal(b2.writes[0].body.idempotencyKey, a.writes[0].body.idempotencyKey);
  const q = await run("eco.private_servers", { action: "create", universeId: 2, name: "Other", dryRun: true });
  assert.ok(okData(q.r).note); assert.equal(q.writes.length, 0);
});
test("private server renewal: an unclear answer is settled by the live state; an unreadable price refuses", async () => {
  const on = { action: "subscription", privateServerId: 13, active: true, expectedPrice: 100 };
  const a = await run("eco.private_servers", on, [["/13/subscription", () => json({}, 500)], ["/vip-servers/13", PS]]);
  assert.equal(a.r.code, "unknown_outcome");
  assert.equal((await run("eco.private_servers", on, [["/vip-servers/13", PS]])).r.code, "unknown_outcome");
  const c = await run("eco.private_servers", on, [["/vip-servers/13", { ...PS, subscription: { ...PS.subscription, active: true } }]]);
  assert.equal(okData(c.r).reconciled, true); assert.equal(c.writes.length, 0);
  const x = await run("eco.private_servers", { ...on, active: false }, [["/vip-servers/13", { ...PS, subscription: { active: true } }]]);
  assert.equal(x.r.code, "price_unknown"); assert.equal(x.writes.length, 0);
});
test("private server renewal: a server that still shows as expired right after it was renewed is not paid again", async () => { // breaks if only open payments are looked at
  const on = { action: "subscription", privateServerId: 15, active: true, expectedPrice: 100 }, ask = (active, expired, more) => run("eco.private_servers", { ...on, ...more }, [["/vip-servers/15", { ...PS, subscription: { ...PS.subscription, active, expired } }]]);
  assert.equal((await ask(false, true)).writes.length, 1);
  await new Promise((r) => setTimeout(r, 5)); // a call of its own, not one that was reading meanwhile
  for (const more of [{}, { force: true }]) { const { r, writes } = await ask(true, true, more); assert.deepEqual([r.code, writes.length], ["paid_meanwhile", 0]); }
  assert.equal((await ask(false, false)).writes.length, 1, "not expired: not affected");
  later(); assert.equal((await ask(false, true)).writes.length, 1, "10 minutes later it is believed");
});
test("private server create answers a 2-step challenge with twoStepCode", async () => {
  let n = 0;
  const meta = btoa(JSON.stringify({ userId: ME, challengeId: "inner", actionType: "Generic" }));
  const { r, writes } = await run("eco.private_servers", { action: "create", universeId: 3, name: "T", expectedPrice: 1, twoStepCode: "123456" }, [
    ["/authenticator/verify", { verificationToken: "v" }], ["/challenge/v1/continue", {}],
    ["vip-servers/3", () => n++ ? json({ id: 1 }) : new Response("", { status: 403, headers: { "rblx-challenge-id": "outer", "rblx-challenge-type": "twostepverification", "rblx-challenge-metadata": meta } })]]);
  okData(r); assert.equal(writes.filter((w) => w.url.includes("vip-servers/3")).length, 2);
});

// ── Payouts ──
const PAY = (funds = 999, elig = { 2: "Eligible", 3: "Eligible", 5: "Eligible", 6: "Eligible" }) => [["/currency", { robux: funds }], ["users-payout-eligibility", { usersGroupPayoutEligibility: elig }]];
test("payout one_time: total guard, the payout page's body plus the documented IdempotencyKey, twoStepCode never stored", async () => {
  const p = { action: "one_time", groupId: 7, recipients: [{ userId: 5, amount: 10 }, { userId: 6, amount: 15 }], expectedTotal: 25, twoStepCode: "123456" };
  const { r, writes } = await run("eco.group_payouts", p, PAY());
  okData(r);
  assert.equal(writes[0].url, "https://groups.roblox.com/v1/groups/7/payouts");
  const { IdempotencyKey, ...body } = writes[0].body;
  assert.match(IdempotencyKey, /^[0-9a-f-]{36}$/);
  assert.deepEqual(body, { PayoutType: "FixedAmount", Recipients: [{ recipientId: 5, recipientType: "User", amount: 10 }, { recipientId: 6, recipientType: "User", amount: 15 }] });
  assert.ok(!JSON.stringify(store).includes("123456"));
  const x = await run("eco.group_payouts", { ...p, expectedTotal: 24 }, PAY());
  assert.equal(x.r.code, "price_changed"); assert.equal(x.writes.length, 0);
  const { expectedTotal, ...noTotal } = p;
  const d = await run("eco.group_payouts", { ...noTotal, dryRun: true }, PAY());
  assert.equal(okData(d.r).funds, 999); assert.equal(d.r.data.total, 25); assert.equal(d.writes.length, 0);
});
test("payout one_time checks funds and eligibility before paying; a failed or unreadable check pays nothing", async () => {
  const p = { action: "one_time", groupId: 8, recipients: [{ userId: 5, amount: 25 }], expectedTotal: 25 };
  for (const [routes, code] of [[PAY(24), "insufficient_funds"], [PAY(99, { 5: "PayoutRestricted" }), "not_eligible"], [PAY(99, {}), "not_eligible"], [[["/currency", {}], ...PAY()], "price_unknown"],
    [[["users-payout-eligibility", {}], ...PAY()], "price_unknown"], [[["/currency", () => json({}, 403)], ...PAY()], "http_error"]]) {
    const { r, writes } = await run("eco.group_payouts", p, routes);
    assert.equal(r.code, code, JSON.stringify(routes[0])); assert.equal(writes.length, 0);
  }
});
test("payout one_time after a lost reply: reordered or changed recipients are not a new payout; force keeps the key; the ledger settles it", async () => {
  const p = { action: "one_time", groupId: 9, recipients: [{ userId: 2, amount: 4 }, { userId: 3, amount: 3 }], expectedTotal: 7 };
  const lost = [["/groups/9/payouts", () => json({}, 503)], ...PAY()];
  const a = await run("eco.group_payouts", p, lost);
  assert.equal(a.r.code, "unknown_outcome"); assert.match(a.r.error, /GroupPayout/);
  for (const recipients of [[...p.recipients].reverse(), [{ userId: 2, amount: 7 }]]) {
    const x = await run("eco.group_payouts", { ...p, recipients }, PAY());
    assert.equal(x.r.code, "unknown_outcome"); assert.equal(x.writes.length, 0);
  }
  const f = await run("eco.group_payouts", { ...p, force: true }, lost);
  assert.equal(f.writes[0].body.IdempotencyKey, a.writes[0].body.IdempotencyKey);
  const row = (id, amount) => ({ transactionType: "GroupPayout", created: new Date(Date.now() + 1000).toISOString(), agent: { id, type: "User" }, currency: { amount: -amount, type: "Robux" } });
  const half = await run("eco.group_payouts", p, [["/groups/9/transactions", { data: [row(2, 4)], nextPageCursor: null }], ...PAY()]);
  assert.equal(half.r.code, "unknown_outcome"); assert.equal(half.writes.length, 0);
  const done = await run("eco.group_payouts", p, [["/groups/9/transactions", { data: [row(2, 4), row(3, 3)], nextPageCursor: null }], ...PAY()]);
  assert.equal(okData(done.r).reconciled, true); assert.equal(done.writes.length, 0);
});
// Break: keep the payout under the manager who sent it.
test("payout one_time after a lost reply: another manager of the community is refused too, and the transactions settle it for both", async () => {
  const p = { action: "one_time", groupId: 19, recipients: [{ userId: 5, amount: 100 }], expectedTotal: 100 };
  try {
    assert.equal((await run("eco.group_payouts", p, [["/groups/19/payouts", () => json({}, 503)], ...PAY()])).r.code, "unknown_outcome");
    who = 77;
    const b = await run("eco.group_payouts", p, PAY()); assert.equal(b.r.code, "unknown_outcome"); assert.equal(b.writes.length, 0);
    const row = { transactionType: "GroupPayout", created: new Date(Date.now() + 1000).toISOString(), agent: { id: 5, type: "User" }, currency: { amount: -100, type: "Robux" } };
    const c = await run("eco.group_payouts", p, [["/groups/19/transactions", { data: [row], nextPageCursor: null }], ...PAY()]);
    assert.equal(okData(c.r).reconciled, true); assert.equal(c.writes.length, 0);
  } finally { who = ME; }
});
test("payout set_recurring refuses to write over a split it could not read whole", async () => {
  const good = { user: { userId: 5 }, percentage: 20 };
  for (const data of [{ data: [good, { user: { userId: 6 } }] }, { data: [good, good] }, {}, { data: [good], nextPageCursor: "n" }]) {
    const { r, writes } = await run("eco.group_payouts", { action: "set_recurring", groupId: 7, recipients: [{ userId: 8, percent: 30 }] }, [["/groups/7/payouts", data]]);
    assert.equal(r.code, "bad_response", JSON.stringify(data)); assert.equal(writes.length, 0);
  }
});
test("payout set_recurring: read, merge, write; percent 0 removes one; replaceAll replaces; over 100% refuses", async () => {
  const cur = ["/groups/7/payouts", (u, i) => json(i.method === "POST" ? {} : { data: [{ user: { userId: 5 }, percentage: 20 }, { user: { userId: 6 }, percentage: 10 }] })];
  let { r, writes } = await run("eco.group_payouts", { action: "set_recurring", groupId: 7, recipients: [{ userId: 6, percent: 0 }, { userId: 8, percent: 30 }] }, [cur]);
  assert.deepEqual(okData(r).removed, [6]);
  assert.equal(writes[0].url, "https://groups.roblox.com/v1/groups/7/payouts/recurring");
  assert.deepEqual(writes[0].body, { PayoutType: "Percentage", Recipients: [{ recipientId: 5, recipientType: "User", amount: 20 }, { recipientId: 8, recipientType: "User", amount: 30 }] });
  ({ r, writes } = await run("eco.group_payouts", { action: "set_recurring", groupId: 7, recipients: [{ userId: 8, percent: 30 }], replaceAll: true }, [cur]));
  assert.deepEqual(writes[0].body.Recipients, [{ recipientId: 8, recipientType: "User", amount: 30 }]);
  ({ r, writes } = await run("eco.group_payouts", { action: "set_recurring", groupId: 7, recipients: [{ userId: 8, percent: 80 }] }, [cur]));
  assert.equal(r.ok, false); assert.equal(writes.length, 0);
});

// ── New: what 0.8.0 got wrong ──
// Break: cut the list at 50 (0.8.0 answered "done" for 60 people and sent 50).
test("private server access: everybody is sent, in parts; a part that fails says who is done", async () => {
  const many = Array.from({ length: 60 }, (_, i) => 100 + i), p = { action: "access", privateServerId: 12, friendsAllowed: true, usersToAdd: many, usersToRemove: [5] };
  const all = await run("eco.private_servers", p);
  assert.deepEqual(all.writes.map((w) => w.body), [{ friendsAllowed: true, usersToAdd: many.slice(0, 50), usersToRemove: [5] }, { usersToAdd: many.slice(50) }]); assert.equal(okData(all.r).added, 60);
  let n = 0; const half = await run("eco.private_servers", p, [["permissions", () => ++n === 1 ? json({}) : json({}, 400)]]);
  assert.equal(half.r.code, "http_error"); assert.match(half.r.error, /1 of 2 parts/); assert.deepEqual(half.r.details.added, many.slice(0, 50));
  assert.equal((await run("eco.private_servers", { ...p, dryRun: true })).writes.length, 0);
  assert.equal((await run("eco.private_servers", { ...p, usersToAdd: [1, "x"] })).r.code, "bad_request", "no name is dropped without a word");
});
// Break: send the trade outside the payment record (0.8.0), or settle from a list that cannot be read.
const LISTS = (o) => ["Outbound", "Completed", "Inactive"].map((t) => [`/v1/trades/${t}`, o[t] ?? { data: [], nextPageCursor: null }]);
const iso = (ms) => new Date(ms).toISOString();
const openTrades = () => openJobs().filter((j) => j.kind.startsWith("trade_"));
test("trade send and counter after a lost answer: never sent again while it is unclear; the trade lists settle it", async () => {
  for (const [action, extra, url, id] of [["send", { userId: 9 }, "/trades/send", 501], ["counter", { tradeId: 77 }, "/trades/77/counter", 502]]) {
    const p = { action, give: [I1], get: [I2], robuxGive: 100, ...extra }, has = [["/users/1/tradableItems", tradable(I1)], ["/users/9/tradableItems", tradable(I2)], ["/v2/trades/77", TRADE]];
    const lost = await run("eco.trades", p, [[url, () => { throw new TypeError("Failed to fetch"); }], ...has]);
    assert.equal(lost.r.code, "unknown_outcome"); assert.doesNotMatch(lost.r.error, /force/); assert.equal(lost.writes.length, 1);
    const again = await run("eco.trades", p, [...LISTS({}), ...has]);
    assert.deepEqual([again.r.code, again.writes.length], ["unknown_outcome", 0], "too early to say it is not there");
    for (const j of openTrades()) j.at -= 120_000;
    const at = openTrades()[0].at;
    for (const bad of [{ Inactive: { data: [{ id: 1, created: "?" }] } }, { Completed: {} }, { Outbound: { data: [{ id: 1, user: { id: 3 }, created: iso(at + 1) }], nextPageCursor: "more" } }])
      assert.deepEqual([(await run("eco.trades", p, [...LISTS(bad), ...has])).r.code, openTrades().length], ["unknown_outcome", 1], JSON.stringify(bad));
    const found = await run("eco.trades", p, [...LISTS({ Completed: { data: [{ id, user: { id: 9 }, created: iso(at + 500) }], nextPageCursor: null } }), [`/v2/trades/${id}`, TRADE], ...has]);
    assert.deepEqual([okData(found.r).reconciled, found.r.data.tradeId, found.writes.length, openTrades().length], [true, id, 0, 0]);
    // the same loss again, and this time nothing went out
    await run("eco.trades", p, [[url, () => json({}, 503)], ...has]); for (const j of openTrades()) j.at -= 120_000;
    const free = await run("eco.trades", p, [...LISTS({ Outbound: { data: [{ id: 8, user: { id: 9 }, created: iso(at - 900_000) }], nextPageCursor: "older" } }), [url, { id: 9 }], ...has]);
    assert.equal(okData(free.r).sent, true); assert.equal(free.writes.length, 1); assert.equal(openTrades().length, 0);
  }
});
// Break: treat an answer that is not true or false as "not owned".
test("buy: an ownership answer that cannot be read buys nothing", async () => {
  const x = await run("eco.buy", { action: "buy", id: 5, expectedPrice: 50 }, [["/v2/assets/5/details", ASSET], ["is-owned", { odd: 1 }]]);
  assert.equal(x.r.ok, false); assert.equal(x.writes.length, 0);
});

// ── Watch ──
test("watch: add stores a baseline, check twice (the second shows no changes), changes are reported, remove", async () => {
  let price = 50;
  const routes = [["/catalog/items/details", () => json({ data: [{ id: 5, name: "Hat", price, priceStatus: null }] })], ["Inbound/count", { count: 2 }], ["Inbound?", { data: [{ id: 1 }] }]];
  const d = await run("eco.watch", { action: "add", kind: "item", itemType: "Asset", id: 5, dryRun: true }, routes);
  assert.equal(okData(d.r).dryRun, true); assert.equal((await run("eco.watch", { action: "list" })).r.data.watches.length, 0);
  const w = okData((await run("eco.watch", { action: "add", kind: "item", itemType: "Asset", id: 5 }, routes)).r).watch;
  okData((await run("eco.watch", { action: "add", kind: "trades" }, routes)).r);
  assert.deepEqual(okData((await run("eco.watch", { action: "check" }, routes)).r).changed, []);
  price = 60;
  for (let i = 0; i < 2; i++) assert.equal(okData((await run("eco.watch", { action: "check", dryRun: true }, routes)).r).changed.length, 1, "a dry run keeps the baseline");
  const c = okData((await run("eco.watch", { action: "check" }, routes)).r);
  assert.deepEqual(c.changed, [{ watchId: w.id, kind: "item", targetId: 5, changes: { price: { from: 50, to: 60 } } }]);
  assert.deepEqual(okData((await run("eco.watch", { action: "check" }, routes)).r).changed, []);
  okData((await run("eco.watch", { action: "remove", watchId: w.id })).r);
  assert.equal(okData((await run("eco.watch", { action: "list" })).r).watches.length, 1);
});

// Break: one request per watch, or a list that cannot be read replaced by an empty one.
test("watch: ten items are checked with one request; damaged watches are never overwritten", async () => {
  store["eco.watches"] = Array.from({ length: 10 }, (_, i) => ({ id: "w" + i, kind: "item", itemType: "Asset", targetId: i + 1, at: 1, last: { price: 5 } }));
  const c = await run("eco.watch", { action: "check" }, [["/catalog/items/details", { data: Array.from({ length: 9 }, (_, i) => ({ id: i + 1, itemType: "Asset", price: i === 3 ? 6 : 5 })) }]]);
  assert.equal(c.calls.length, 1); assert.deepEqual(okData(c.r).changed.map((x) => x.watchId), ["w3"]); assert.deepEqual(c.r.data.errors.map((x) => x.watchId), ["w9"]);
  store["eco.watches"] = "damaged"; assert.equal((await run("eco.watch", { action: "add", kind: "trades" }, [["Inbound", { count: 1 }]])).r.ok, false); assert.equal(store["eco.watches"], "damaged"); store["eco.watches"] = [];
});

// Break: half an answer stored as what was there, so later checks tell changes that never happened.
test("watch: only half of it could be read: it says why, and what was there stays", async () => {
  const was = [{ id: "t", kind: "trades", at: 1, last: { count: 2, newest: [1] } }, { id: "a", kind: "asset", targetId: 5, at: 1, last: { status: "Ok", name: "Hat", price: 50, priceStatus: null } }];
  store["eco.watches"] = structuredClone(was);
  const { r } = await run("eco.watch", { action: "check" }, [["Inbound/count", { count: 2 }], ["Inbound?", () => json({}, 500)], ["get-asset-details", [{ assetId: 5, status: "Ok", name: "Hat" }]], ["/catalog/items/details", () => json({}, 500)]]);
  assert.deepEqual([okData(r).changed, r.data.errors.map((x) => x.watchId)], [[], ["t", "a"]]); assert.deepEqual(store["eco.watches"], was); store["eco.watches"] = [];
});

// Break: a price the catalog left out is stored as none, so two checks tell changes that never happened. Or a real "no price" is kept quiet.
test("watch: an asset the catalog leaves out keeps its price, and one that really has none any more is told", async () => {
  let sold = [];
  const routes = [["get-asset-details", [{ assetId: 5, status: "Ok", name: "Hat" }]], ["/catalog/items/details", () => json({ data: sold })]], changes = async () => okData((await run("eco.watch", { action: "check" }, routes)).r).changed.map((c) => c.changes);
  store["eco.watches"] = [{ id: "a", kind: "asset", targetId: 5, at: 1, last: { status: "Ok", name: "Hat", price: 50, priceStatus: null } }, { id: "b", kind: "asset", targetId: 5, at: 1, last: { status: "Ok", name: "Hat" } }];
  assert.deepEqual(await changes(), []); assert.equal(store["eco.watches"][0].last.price, 50);
  sold = [{ id: 5, itemType: "Asset", price: 50 }]; assert.deepEqual(await changes(), []); assert.equal(store["eco.watches"][1].last.price, 50, "learned, without a word");
  sold = [{ id: 5, itemType: "Asset", priceStatus: "Off Sale" }]; const off = { price: { from: 50, to: null }, priceStatus: { from: null, to: "Off Sale" } };
  assert.deepEqual(await changes(), [off, off]); store["eco.watches"] = [];
});

// ── Node side (scripts/tools/economy.mjs) ──
const dir = mkdtempSync(join(tmpdir(), "rx-eco-"));
after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
process.umask(0o077); // a keys file that others can read is refused
writeFileSync(join(dir, "keys.json"), JSON.stringify({ keys: [{ name: "mine", cloudAuthInfo: { id: "k-user", scopes: [{ scopeType: "user.inventory-item", targetParts: ["*"], operations: ["read"] }] }, apikeySecret: "SECRET-U" }] }));
process.env.ROXTRA_KEYS = join(dir, "keys.json");
const T = await import("../../scripts/tools/economy.mjs");
const def = (n) => T.DEFS.find((d) => d.tool.name === n);
test("economy.mjs: 8 tools, help group covers them", () => {
  assert.equal(T.DEFS.length, 8);
  for (const d of T.DEFS) { assert.match(d.tool.name, T.HELP[0][1]); assert.equal(d.op, "eco." + d.tool.name.slice(7)); }
});
test("wallet devex_request reads the password from passwordFile and passes it only to the worker", async () => {
  const pw = join(dir, "pw.txt");
  writeFileSync(pw, "\uFEFF hunter2 \r\n"); // Notepad's BOM and line end go, spaces are part of the password
  let sent;
  const bridge = async (op, params) => { sent = { op, params }; return { ok: 1 }; };
  await def("roxtra_wallet").run({ ...DX, password: undefined, passwordFile: pw }, { bridge });
  assert.equal(sent.op, "eco.wallet"); assert.equal(sent.params.password, " hunter2 "); assert.equal(sent.params.passwordFile, undefined);
  const missing = await def("roxtra_wallet").run({ action: "devex_request", passwordFile: join(dir, "nope") }, { bridge });
  assert.equal(missing.code, "bad_file"); assert.ok(!JSON.stringify(missing).includes("hunter2"));
  await def("roxtra_wallet").run({ action: "balance" }, { bridge });
  assert.deepEqual(sent.params, { action: "balance" });
});
test("inventory cloud_list calls Open Cloud with the saved key; other actions go to the worker", async () => {
  const real = globalThis.fetch;
  let seen;
  globalThis.fetch = async (url, init) => { seen = { url, key: init.headers["x-api-key"] }; return json({ inventoryItems: [] }); };
  try {
    const r = await def("roxtra_inventory").run({ action: "cloud_list", userId: 9, filter: "assetIds=1" }, { bridge: async () => assert.fail("no bridge") });
    assert.deepEqual(r.data, { inventoryItems: [] });
    assert.equal(seen.url, "https://apis.roblox.com/cloud/v2/users/9/inventory-items?maxPageSize=100&filter=assetIds%3D1"); assert.equal(seen.key, "SECRET-U");
  } finally { globalThis.fetch = real; }
  let op; await def("roxtra_inventory").run({ action: "list", assetTypeId: 8 }, { bridge: async (o) => { op = o; } });
  assert.equal(op, "eco.inventory");
});

test("copy ids in another spelling: the stored payment is settled, and trades find the copies", async () => { // breaks if either side of the comparison keeps its capitals
  const item = "abcdef00-2222-3333-4444-555555555551", mine = [["/resellable-instances", { itemInstances: [{ collectibleItemInstanceId: I2.toUpperCase(), collectibleProductId: P }] }], ["/resellers", RESELLERS], ["purchase-resale", { purchased: true }]];
  const go = async (instance) => { store["mcp.jobs"] = { ...store["mcp.jobs"], caps: { id: "caps", kind: "buy_resale", at: Date.now(), state: "unknown", token: C, creator: `user:${ME}`, ids: { target: item.toUpperCase(), instance } } }; return run("eco.buy", { action: "buy_resale", collectibleItemId: item, expectedPrice: 100 }, mine); };
  for (const id of [I2, I2.toUpperCase()]) { const x = await go(id); assert.equal(okData(x.r).reconciled, true, id); assert.equal(x.writes.length, 0); }
  mine[0] = ["/resellable-instances", { itemInstances: [{ collectibleItemInstanceId: "?" }] }];
  assert.equal((await go(undefined)).r.code, "unknown_outcome", "two unreadable ids are not the same copy"); delete store["mcp.jobs"].caps;
  const t = await run("eco.trades", { action: "send", userId: 9, give: [I1.toUpperCase()], get: [I2] }, [["/users/1/tradableItems", tradable(I1)], ["/users/9/tradableItems", tradable(I2.toUpperCase())], ["/trades/send", { tradeId: 99 }]]);
  okData(t.r); assert.deepEqual(t.writes[0].body.senderOffer.collectibleItemInstanceIds, [I1]);
});
