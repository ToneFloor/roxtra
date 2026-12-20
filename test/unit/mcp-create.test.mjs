// Part A worker ops (src/background/mcpCreate.ts): every action's URL, method and key body fields, the money guards
// (nothing sent on a mismatch), dry runs, dedupe and idempotency reuse. Fake fetch and fake chrome.storage; no network.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash, randomBytes } from "node:crypto";
import * as esbuild from "esbuild";

const store = {};
globalThis.chrome = {
  cookies: { get: async () => ({ value: "fake-login" }) },
  storage: { local: { get: async (k) => ({ [k]: store[k] }), set: async (o) => { Object.assign(store, o); } } },
};
// One bundle so the staged files and the job store are shared with the module under test.
const b = await esbuild.build({ stdin: { contents: 'export * from "./src/background/mcpCreate.ts"; export { stageChunk } from "./src/background/mcpRoblox.ts"; export { isWrite } from "./src/background/mcpLog.ts";', resolveDir: process.cwd(), loader: "ts" }, bundle: true, format: "esm", write: false });
const M = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
const run = (op, p, f) => M.handleCreateRpc(op, p, f);

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });
function fake(routes) {
  const seen = [];
  const f = async (url, init = {}) => {
    const method = init.method ?? "GET";
    const body = init.body instanceof FormData
      ? Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === "string" ? v : { name: v.name, size: v.size }]))
      : typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    seen.push({ url, method, body });
    for (const [re, h, m] of [...routes, [/users\.roblox\.com\/v1\/users\/authenticated/, () => json({ id: 15 })]]) {
      if (re.test(url) && (!m || m === method)) return h(url, body);
    }
    throw new Error(`unexpected ${method} ${url}`);
  };
  return { f, seen, writes: () => seen.filter((s) => s.method !== "GET") };
}
function stage(fill = randomBytes(1)[0], size = 40) {
  const bytes = Buffer.alloc(size, fill), fileId = randomBytes(12).toString("hex");
  assert.equal(M.stageChunk({ fileId, index: 0, count: 1, data: bytes.toString("base64") }).ok, true);
  return { fileId, name: "shirt.png", mime: "image/png", size, sha256: createHash("sha256").update(bytes).digest("hex"), width: 585, height: 559 };
}
const IC = "https://itemconfiguration.roblox.com/v1";

// ── roxtra_upload ──
test("upload preflight reads group access, upload access and the live fee, and takes the file", async () => {
  const { f, seen } = fake([
    [/canmanagegamesoritems/, () => json({ data: [{ id: 7, name: "G" }] })],
    [/check-item-upload-access/, () => json({ isAllowed: true, deniedReason: 0 })],
    [/upload-fee/, () => json({ price: 80, canAfford: true, balance: 500 })],
  ]);
  const r = await run("create.upload", { action: "preflight", assetType: "Shirt", groupId: 7, file: stage() }, f);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([r.data.canManageGroup, r.data.uploadAccess.isAllowed, r.data.fee.price, r.data.file.width], [true, true, 80, 585]);
  assert.ok(seen.some((s) => s.url === "https://develop.roblox.com/v1/user/groups/canmanagegamesoritems"));
  assert.ok(seen.some((s) => s.url === `${IC}/collectibles/check-item-upload-access?targetType=0&groupId=7`));
  assert.ok(seen.some((s) => s.url === `${IC}/items/upload-fee?assetType=11`));
  assert.ok(seen.every((s) => s.method === "GET"));
});

test("upload: a fee that differs from expectedFee refuses and sends nothing; dryRun shows the exact request", async () => {
  const routes = [[/upload-fee\?assetType=12/, () => json({ price: 80, canAfford: true, balance: 500 })], [/user-auth/, () => json({ path: "operations/x" })]];
  const { f, writes } = fake(routes);
  const g = await run("create.upload", { action: "upload", assetType: "Pants", groupId: 7, file: stage(), name: "P", expectedFee: 70 }, f);
  assert.equal(g.code, "price_changed");
  const d = await run("create.upload", { action: "upload", assetType: "Pants", groupId: 7, file: stage(), name: "P", expectedFee: 80, dryRun: true }, f);
  assert.equal(d.ok, true, JSON.stringify(d));
  assert.deepEqual([d.data.dryRun, d.data.method, d.data.url], [true, "POST", "https://apis.roblox.com/assets/user-auth/v1/assets"]);
  assert.deepEqual(d.data.fields.request.creationContext, { creator: { groupId: 7 }, expectedPrice: 80 });
  assert.equal(d.data.fields.fileContent.file, "shirt.png");
  assert.equal(writes().length, 0, "nothing sent");
});

test("upload posts Creator Hub's multipart body once; the same file again returns the job; status resolves asset and moderation", async () => {
  let posts = 0;
  const { f, writes, seen } = fake([
    [/upload-fee\?assetType=11/, () => json({ price: 80, canAfford: true, balance: 500 })],
    [/user-auth\/v1\/assets$/, () => { posts++; return json({ path: "operations/op-1", operationId: "op-1", done: false }); }, "POST"],
    [/user-auth\/v1\/operations\/op-1/, () => json({ done: true, response: { assetId: "555" } })],
    [/items\?itemType=0&itemId=555/, () => json({ item: { moderationStatus: 3 } })],
  ]);
  const file = stage(42);
  const r = await run("create.upload", { action: "upload", assetType: "Shirt", groupId: 7, file, name: "Red", description: "d", expectedFee: 80 }, f);
  assert.equal(r.ok, true, JSON.stringify(r));
  const w = writes()[0];
  assert.equal(w.url, "https://apis.roblox.com/assets/user-auth/v1/assets");
  const req = JSON.parse(w.body.request);
  assert.deepEqual([req.displayName, req.assetType, req.creationContext.creator, req.creationContext.expectedPrice], ["Red", "Shirt", { groupId: 7 }, 80]);
  assert.equal(w.body.fileContent.name, "shirt.png");
  assert.equal(r.data.operationId, "op-1");
  const again = await run("create.upload", { action: "upload", assetType: "Shirt", groupId: 7, file: stage(42), name: "Red", expectedFee: 80 }, f);
  assert.deepEqual([again.data.deduped, again.data.jobId, posts], [true, r.data.jobId, 1], "no second payment");
  const st = await run("create.upload", { action: "status", jobId: r.data.jobId }, f);
  assert.deepEqual([st.data.assetId, st.data.state, st.data.done], [555, "approved", true]);
  const bf = fake([[/get-asset-details/, () => json([]), "POST"]]);
  assert.equal((await run("create.upload", { action: "status", assetIds: [1, 2] }, bf.f)).ok, true);
  assert.deepEqual(bf.seen[0].body, { AssetIds: [1, 2] });
  assert.ok(seen.some((s) => s.url.endsWith("/operations/op-1")));
});

test("upload: a 5xx keeps the job as unknown so a retry does not pay twice; force uploads again", async () => {
  let posts = 0;
  const { f } = fake([
    [/upload-fee/, () => json({ price: 0, canAfford: true, balance: 0 })],
    [/user-auth\/v1\/assets$/, () => { posts++; return posts === 1 ? json({}, 503) : json({ path: "operations/op-2" }); }, "POST"],
  ]);
  const p = () => ({ action: "upload", assetType: "Decal", file: stage(77), name: "D", expectedFee: 0 });
  assert.equal((await run("create.upload", p(), f)).code, "http_error");
  const dup = await run("create.upload", p(), f);
  assert.equal(dup.data.deduped, true); assert.equal(dup.data.state, "sending"); assert.equal(posts, 1);
  const forced = await run("create.upload", { ...p(), force: true }, f);
  assert.equal(forced.data.operationId, "op-2"); assert.equal(posts, 2);
});

// ── roxtra_listing ──
const itemRoutes = (extra = {}) => [
  [/items\?itemType=0&itemId=123/, () => json({ item: { name: "Red", description: "Nice", price: 15, saleStatus: 0, moderationStatus: 3, collectibleDetails: { collectibleItemId: "c-1", totalQuantity: 10 }, ...extra } })],
  [/price-floor/, () => json({ priceFloorInRobux: 5 })],
  [/publishing-fees/, () => json({ publishingFeeInRobux: 10 })],
];

test("listing quote reads access, floor, fee (with the sale settings), regional prices and rates", async () => {
  const { f, seen } = fake([...itemRoutes(), [/check-item-publish-access/, () => json({ isAllowed: true })], [/regional-pricing/, () => json({})], [/commission-rates/, () => json({})], [/requirements/, () => json({})]]);
  const r = await run("create.listing", { action: "quote", assetId: 123, price: 15 }, f);
  assert.deepEqual([r.data.priceFloor, r.data.publishingFee, r.data.expectedFee, r.data.belowFloor], [5, 10, 10, false]);
  assert.ok(seen.some((s) => s.url === `${IC}/collectibles/publishing-fees?TargetType=0&TargetID=123&Quantity=0&SaleLocation=1&ResaleRestriction=2&IsFree=false&PublishingType=2`));
  assert.ok(seen.some((s) => s.url === `${IC}/collectibles/price-floor?TargetType=0&TargetId=123&PublishingType=2`));
  assert.ok(seen.some((s) => s.url.includes("regional-pricing/preview?TargetType=0&TargetId=123&PublishingType=2&MinimumPrice=15&PriceOffset=0")));
});

test("listing publish: fee and floor guards send nothing; the body carries the agreed fee and price; a 5xx retry reuses the token", async () => {
  let n = 0;
  const { f, writes } = fake([...itemRoutes(), [/\/v1\/collectibles$/, () => (++n === 1 ? json({}, 500) : json({ status: 0 })), "POST"]]);
  assert.equal((await run("create.listing", { action: "publish", assetId: 123, groupId: 7, price: 15, expectedFee: 9 }, f)).code, "price_changed");
  assert.equal((await run("create.listing", { action: "publish", assetId: 123, groupId: 7, price: 4, expectedFee: 10 }, f)).code, "price_floor");
  const d = await run("create.listing", { action: "publish", assetId: 123, groupId: 7, price: 15, expectedFee: 10, dryRun: true }, f);
  assert.equal(writes().length, 0, "guards and dry run send nothing");
  const body = d.data.body;
  assert.deepEqual([body.targetId, body.targetType, body.publishingType, body.creatorGroupId, body.publisherUserId, body.agreedPublishingFee, body.priceInRobux, body.priceOffset, body.resaleRestriction, body.name],
    [123, 0, 2, 7, 15, 10, 15, 0, 2, "Red"]);
  assert.equal((await run("create.listing", { action: "publish", assetId: 123, groupId: 7, price: 15, expectedFee: 10 }, f)).code, "http_error");
  const ok2 = await run("create.listing", { action: "publish", assetId: 123, groupId: 7, price: 15, expectedFee: 10 }, f);
  assert.equal(ok2.data.status, "published");
  const [a, b2] = writes();
  assert.equal(a.url, `${IC}/collectibles`);
  assert.equal(a.body.idempotencyToken, b2.body.idempotencyToken, "the retry reuses the idempotency token");
  assert.equal((await run("create.listing", { action: "publish", assetId: 123, resellable: true, price: 15, expectedFee: 10 }, f)).code, "bad_request", "resale needs resaleForever");
});

test("listing get, update (guarded), unschedule, rename, restock, bulk update and delist", async () => {
  const { f, writes, seen } = fake([...itemRoutes(),
    [/catalog\/items\/123\/details\?itemType=Asset/, () => json({ price: 15 })], [/thumbnails/, () => json({ data: [{ imageUrl: "https://t/x.png" }] })],
    [/restock-eligibility/, () => json({ isEligible: true })], [/restocking-fees\?AdditionalQuantity=5/, () => json({ restockingFeeInRobux: 20, unitRestockingFeeInRobux: 4 })],
    [/./, () => json({}), "PATCH"], [/./, () => json({}), "DELETE"], [/./, () => json({}), "POST"]]);
  const g = await run("create.listing", { action: "get", assetId: 123, expectPrice: 15 }, f);
  assert.deepEqual([g.data.collectibleItemId, g.data.saleStatus, g.data.priceMatches, g.data.thumbnail], ["c-1", "on_sale", true, "https://t/x.png"]);
  assert.equal((await run("create.listing", { action: "update", assetId: 123, price: 20, expectedPrice: 14 }, f)).code, "price_changed");
  assert.equal((await run("create.listing", { action: "update", assetId: 123, price: 3, expectedPrice: 15 }, f)).code, "price_floor");
  assert.equal(writes().length, 0);
  await run("create.listing", { action: "update", assetId: 123, price: 20, expectedPrice: 15 }, f);
  await run("create.listing", { action: "update", assetId: 123, onSale: false }, f);
  await run("create.listing", { action: "unschedule", assetId: 123 }, f);
  await run("create.listing", { action: "rename", assetId: 123, name: "Blue" }, f);
  assert.equal((await run("create.listing", { action: "restock", assetId: 123, quantity: 5, expectedFee: 19 }, f)).code, "price_changed");
  const rq = await run("create.listing", { action: "restock_quote", assetId: 123, quantity: 5 }, f);
  assert.deepEqual([rq.data.restockingFee, rq.data.currentTotal], [20, 10]);
  await run("create.listing", { action: "restock", assetId: 123, quantity: 5, expectedFee: 20 }, f);
  assert.equal((await run("create.listing", { action: "bulk_update", assetTypes: ["Shirt"], payload: { priceInRobux: 9 } }, f)).code, "bad_request", "a bulk price must be confirmed");
  await run("create.listing", { action: "bulk_update", groupId: 7, assetTypes: ["Shirt", "Pants"], payload: { saleStatus: 1 } }, f);
  await run("create.listing", { action: "delist_permanently", assetId: 123 }, f);
  const w = writes().map((x) => [x.method, x.url, x.body]);
  assert.deepEqual(w[0], ["PATCH", `${IC}/collectibles/c-1`, { priceInRobux: 20, priceOffset: 0 }]);
  assert.deepEqual(w[1], ["PATCH", `${IC}/collectibles/c-1`, { saleStatus: 1 }]);
  assert.deepEqual(w[2].slice(0, 2), ["DELETE", `${IC}/collectibles/c-1/sale-schedule`]);
  assert.deepEqual(w[3], ["PATCH", `${IC}/collectibles/update-item-display-information`, { targetType: 0, targetId: "123", name: "Blue", description: "Nice" }]);
  assert.deepEqual(w[4], ["POST", `${IC}/collectibles/c-1/restock`, { newTotalQuantity: 15, agreedRestockingFee: 20 }]);
  assert.deepEqual([w[5][0], w[5][1], w[5][2].groupId, w[5][2].updateTargets, w[5][2].updatePayload, typeof w[5][2].idempotencyKey], ["PATCH", `${IC}/collectibles/bulk-update`, 7, { assetType: [11, 12] }, { saleStatus: 1 }, "string"]);
  assert.deepEqual(w[6].slice(0, 2), ["POST", `${IC}/delist-item?TargetType=0&TargetId=123`]);
  assert.ok(seen.some((s) => s.url === "https://thumbnails.roblox.com/v1/assets?assetIds=123&size=420x420&format=Png"));
  const dry = await run("create.listing", { action: "delist_permanently", assetId: 123, dryRun: true }, f);
  assert.equal(dry.data.dryRun, true); assert.equal(writes().length, 7, "dry run sends nothing");
});

// ── roxtra_creations ──
test("creations: lists, details, folders and publishing preferences hit the right endpoints", async () => {
  let prefs = {};
  const { f, writes, seen } = fake([[/preferences\/publishing/, () => json(prefs), "GET"], [/./, () => json({ ok: 1 }), "GET"], [/./, () => json({}), "POST"], [/./, () => json({}), "PATCH"], [/./, () => json({}), "DELETE"]]);
  const c = (p) => run("create.creations", p, f);
  await c({ action: "list", assetType: "Shirt", groupId: 7, cursor: "n" });
  await c({ action: "list", groupId: 7 });
  await c({ action: "folders", groupId: 7 });
  await c({ action: "folder_items", folderId: "f-1" });
  await c({ action: "prefs_get", groupId: 7 });
  assert.deepEqual(seen.map((s) => s.url).filter((u) => !u.includes("preferences") || u.endsWith("groupId=7")).slice(0, 5), [
    `${IC}/creations/get-assets?assetType=11&groupId=7&limit=50&cursor=n`, `${IC}/items/by-creator?groupId=7&limit=50`, `${IC}/folders?groupId=7`,
    `${IC}/folders/f-1/items?limit=50`, `${IC}/preferences/publishing?groupId=7`]);
  await c({ action: "details", assetIds: [1, 2] });
  await c({ action: "folder_create", name: "Shirts", groupId: 7 });
  await c({ action: "folder_rename", folderId: "f-1", name: "Tops" });
  await c({ action: "folder_delete", folderId: "f-1" });
  await c({ action: "folder_add", folderId: "f-1", assetIds: [5] });
  await c({ action: "folder_remove", folderId: "f-1", assetIds: [5] });
  await c({ action: "prefs_set", groupId: 7, price: 10, autoPublish: true });
  prefs = { priceInRobux: 10 };
  assert.equal((await c({ action: "prefs_set", groupId: 7, price: 12, expectedPrice: 9 })).code, "price_changed");
  await c({ action: "prefs_set", groupId: 7, price: 12, expectedPrice: 10 });
  await c({ action: "prefs_clear", groupId: 7 });
  const w = writes().map((x) => [x.method, x.url, x.body]);
  assert.deepEqual(w, [
    ["POST", `${IC}/creations/get-asset-details`, { AssetIds: [1, 2] }],
    ["POST", `${IC}/folders`, { name: "Shirts", groupId: 7 }],
    ["PATCH", `${IC}/folders/f-1`, { name: "Tops" }],
    ["DELETE", `${IC}/folders/f-1`, undefined],
    ["POST", `${IC}/folders/f-1/items`, { items: [{ id: "5", itemType: "Asset" }] }],
    ["DELETE", `${IC}/folders/f-1/items`, { items: [{ id: "5", itemType: "Asset" }] }],
    ["POST", `${IC}/preferences/publishing`, { creatorGroupId: 7, priceInRobux: 10, priceOffset: 0, autoPublishEnabled: true }],
    ["PATCH", `${IC}/preferences/publishing`, { creatorGroupId: 7, priceInRobux: 12, priceOffset: 0 }],
    ["DELETE", `${IC}/preferences/publishing?groupId=7`, undefined],
  ]);
  assert.equal((await c({ action: "folder_delete", folderId: "../x" })).code, "bad_request");
});

test("creations bundles: quote reads the fee; create is fee-guarded and posts the context's operationId", async () => {
  const { f, writes } = fake([[/upload-fee\?bundleType=1/, () => json({ price: 50, canAfford: true })], [/create-context/, () => json({ operationId: "bop-1" }), "POST"],
    [/\/v1\/bundles$/, () => json({ creationStatusId: "cs-1" }), "POST"], [/bundles\/status\/cs-1/, () => json({ status: 2 })]]);
  const p = { bundleType: "Body", name: "Kit", assetIds: [3, 4], groupId: 7 };
  const q = await run("create.creations", { action: "bundle_quote", ...p }, f);
  assert.deepEqual([q.data.creationFee, q.data.context.operationId], [50, "bop-1"]);
  assert.equal(writes().at(-1).body.bundleType, "Body");
  const before = writes().length;
  assert.equal((await run("create.creations", { action: "bundle_create", ...p, expectedFee: 40 }, f)).code, "price_changed");
  assert.equal((await run("create.creations", { action: "bundle_create", ...p, expectedFee: 50, dryRun: true }, f)).data.dryRun, true);
  assert.equal(writes().length, before, "guard and dry run send nothing");
  const r = await run("create.creations", { action: "bundle_create", ...p, expectedFee: 50 }, f);
  assert.equal(r.data.creationStatusId, "cs-1");
  assert.deepEqual(writes().at(-1).body, { bundleType: "Body", name: "Kit", description: "", assetIds: [3, 4], operationId: "bop-1", agreedCreationFee: 50 });
  assert.equal((await run("create.creations", { action: "bundle_create", ...p, expectedFee: 50 }, f)).data.deduped, true);
  assert.equal((await run("create.creations", { action: "bundle_status", creationStatusId: "cs-1" }, f)).data.status, 2);
});

test("creations appeals: content-label status/appeal, violations, eligibility, and appeal_item with its checks", async () => {
  const MAS = "https://apis.roblox.com/moderation-appeal-service";
  const v = (id, asset, extra = {}) => ({ name: `users/15/violations/${id}`, uid: id, state: "VIOLATION_STATE_INITIATED", allowed_appeal_types: ["appeal"], remaining_appeal_attempts: 1, content: { asset_id: String(asset), name: "Shirt" }, ...extra });
  let denied = false;
  const { f, writes, seen } = fake([
    [/content-metadata\/appeal-status/, () => json({ appealStatus: 0 })], [/content-metadata\/appeal$/, () => json({}), "POST"],
    [/v1\/users\/15\/violations\?/, () => json({ violations: [v("v1", 999), v("v2", 123), v("v3", 321, { remaining_appeal_attempts: 0 })], next_page_token: "" })],
    [/v2\/users\/15\/violations\/v2\/appeal-eligibility/, () => json({ isEligible: true })],
    [/v2\/users\/15\/violations\/v2$/, () => json(v("v2", 123))],
    [/v2\/users\/15\/appeals$/, () => denied ? json({ errors: [{}] }, 403) : json({ appeal: { name: "a1" } }), "POST"],
  ]);
  const c = (p) => run("create.creations", p, f);
  assert.equal((await c({ action: "appeal_status", assetId: 123, metadataAppealType: 1 })).ok, true);
  await c({ action: "appeal_metadata", assetId: 123, metadataAppealType: 1 });
  assert.deepEqual(writes()[0].body, { targetType: 0, targetId: 123, appealType: 1 });
  assert.ok(seen.some((s) => s.url === `${IC}/content-metadata/appeal-status?TargetType=0&TargetId=123&AppealType=1`));
  const list = await c({ action: "violations", assetId: 123 });
  assert.deepEqual(list.data.violations.map((x) => x.uid), ["v2"]);
  assert.ok(seen.some((s) => s.url === `${MAS}/v1/users/15/violations?page_size=50`));
  assert.equal((await c({ action: "appeal_eligibility", violationId: "v2" })).data.isEligible, true);
  const dry = await c({ action: "appeal_item", assetId: 123, message: "No logo.", dryRun: true });
  assert.deepEqual([dry.data.url, dry.data.body], [`${MAS}/v2/users/15/appeals`, { appeal: { violation: "users/15/violations/v2", message: "No logo.", appeal_type: "appeal" } }]);
  assert.equal((await c({ action: "appeal_item", violationId: "v2", appealType: "fixed" })).code, "not_eligible", "fixed is not allowed for this violation");
  assert.equal((await c({ action: "appeal_item", assetId: 321 })).code, "not_eligible", "no attempts left");
  assert.equal(writes().length, 1, "refusals and dry runs send nothing");
  const sent = await c({ action: "appeal_item", violationId: "v2" });
  assert.equal(sent.ok, true);
  assert.deepEqual([writes()[1].method, writes()[1].url, writes()[1].body], ["POST", `${MAS}/v2/users/15/appeals`, { appeal: { violation: "users/15/violations/v2", message: "", appeal_type: "appeal" } }]);
  denied = true;
  assert.equal((await c({ action: "appeal_item", violationId: "v2" })).code, "not_eligible", "a 403 is surfaced as not eligible");
  assert.equal((await c({ action: "appeal_item", assetId: 5 })).code, "not_found");
});

// ── roxtra_badge ──
test("badge: quota, fee-guarded create with idempotency key, update, icon, reorder, delete_owned", async () => {
  let quota = 0;
  const BD = "https://badges.roblox.com/v1";
  const { f, writes } = fake([[/free-badges-quota/, () => json(quota)], [/is-authorized-to-reorder/, () => json(true)],
    [/universes\/9\/badges$/, () => json({ id: 77 }), "POST"], [/./, () => json({}), "PATCH"], [/./, () => json({}), "POST"], [/./, () => json({}), "DELETE"]]);
  assert.deepEqual((await run("create.badge", { action: "quota", universeId: 9 }, f)).data, { freeBadgesLeft: 0, createFee: 100 });
  assert.equal((await run("create.badge", { action: "create", universeId: 9, name: "Win", expectedFee: 0, file: stage() }, f)).code, "price_changed");
  assert.equal((await run("create.badge", { action: "create", universeId: 9, name: "Win", expectedFee: 100, dryRun: true }, f)).data.fields.expectedCost, 100);
  assert.equal(writes().length, 0);
  quota = 2;
  const r = await run("create.badge", { action: "create", universeId: 9, name: "Win", description: "d", expectedFee: 0, file: stage(5) }, f);
  assert.deepEqual([r.data.id, r.data.feePaid], [77, 0]);
  const w0 = writes()[0];
  assert.equal(w0.url, `${BD}/universes/9/badges`);
  assert.deepEqual([w0.body.name, w0.body.expectedCost, w0.body.paymentSourceType, w0.body.isActive, w0.body.files.name], ["Win", "0", "1", "true", "shirt.png"]);
  assert.match(w0.body.idempotencyKey, /^[0-9a-f-]{36}$/);
  await run("create.badge", { action: "update", badgeId: 5, enabled: false }, f);
  await run("create.badge", { action: "icon", badgeId: 5, file: stage() }, f);
  await run("create.badge", { action: "reorder", universeId: 9, badgeIds: [3, 2, 1] }, f);
  await run("create.badge", { action: "delete_owned", badgeId: 5 }, f);
  const w = writes().slice(1).map((x) => [x.method, x.url]);
  assert.deepEqual(w, [["PATCH", `${BD}/badges/5`], ["POST", `${BD}/badges/5/icon`], ["PATCH", `${BD}/universes/9/badges`], ["DELETE", `${BD}/user/badges/5`]]);
  assert.deepEqual(writes()[1].body, { enabled: false });
  assert.ok(writes()[2].body.Files);
  assert.deepEqual(writes()[3].body, { orderingBins: [{ Ids: [3, 2, 1] }] });
});

// ── roxtra_cloud_assets / roxtra_creator_store, cookie actions ──
test("cloud assets and creator store cookie actions hit the right endpoints", async () => {
  const AP = "https://apis.roblox.com";
  const { f, seen } = fake([[/./, () => json({})]]);
  const c = (p) => run("create.cloud_assets", p, f);
  await c({ action: "dependencies", assetId: 5 });
  await c({ action: "deep_copy", assetId: 5, name: "Copy" });
  await c({ action: "deep_copy_status", assetId: 5 });
  await c({ action: "audio_metadata", assetIds: [5, 6] });
  await c({ action: "share_get", assetId: 5 });
  await c({ action: "share_grant", assetId: 5, subjectType: "User", subjectId: 20 });
  await c({ action: "share_revoke", assetId: 5, subjectType: "User", subjectId: 20 });
  await c({ action: "package_notes", assetId: 5 });
  await c({ action: "set_package_note", assetId: 5, version: 2, message: "fix" });
  await c({ action: "packages", universeId: 9 });
  await run("create.creator_store", { action: "search", query: "tree" }, f);
  await run("create.creator_store", { action: "seller_ledger", ledger: "payouts" }, f);
  assert.deepEqual(seen.map((s) => [s.method, s.url, s.body]), [
    ["POST", `${AP}/creator-asset-tooling-api/v1/dependencies`, { sourceAssetIdentifier: { sourceAssetId: 5 }, pageSize: 50 }],
    ["POST", `${AP}/creator-asset-tooling-api/v1/deep-copy`, { sourceAssetIdentifier: { sourceAssetId: 5 }, destinationAssetName: "Copy" }],
    ["POST", `${AP}/creator-asset-tooling-api/v1/status`, { operationType: "DeepCopy", sourceAssetIdentifier: { sourceAssetId: 5 } }],
    ["GET", `${AP}/asset-metadata-retrieval-service/v1/audio/metadata?assetIds=5,6`, undefined],
    ["GET", `${AP}/asset-permissions-api/v1/assets/5/permissions`, undefined],
    ["PATCH", `${AP}/asset-permissions-api/v1/assets/permissions`, { subjectType: "User", subjectId: "20", action: "Use", requests: [{ assetId: 5, grantToDependencies: false }] }],
    ["DELETE", `${AP}/asset-permissions-api/v1/assets/5/permissions`, { requests: [{ subjectType: "User", subjectId: "20", action: "Use" }] }],
    ["GET", `${AP}/packages-api/v1/packages/assets/5/versions/notes`, undefined],
    ["POST", `${AP}/packages-api/v1/packages/version-note/5/versions/2`, { message: "fix" }],
    ["GET", `${AP}/packages-api/v1/universes/9/packages?limit=50`, undefined],
    ["GET", `${AP}/toolbox-service/v2/assets:search?searchCategoryType=Model&query=tree&maxPageSize=30`, undefined],
    ["GET", `${AP}/marketplace-fiat-service/v1/seller/payouts?pageInfo.pageSize=25`, undefined],
  ]);
  assert.equal((await c({ action: "share_grant", assetId: 5, subjectType: "User", subjectId: 20, dryRun: true })).data.dryRun, true);
  assert.equal(seen.length, 12, "dry run sends nothing");
  assert.equal((await c({ action: "upload" })).code, "bad_request", "key actions never run in the browser");
});

test("write detection: listed reads are reads, every other action writes, dryRun is a read", () => {
  assert.equal(M.isWrite("create.upload", { action: "status" }), false);
  assert.equal(M.isWrite("create.upload", { action: "upload" }), true);
  assert.equal(M.isWrite("create.upload", { action: "upload", dryRun: true }), false);
  assert.equal(M.isWrite("create.listing", { action: "quote" }), false);
  assert.equal(M.isWrite("create.listing", { action: "update" }), true);
  assert.equal(M.isWrite("create.creations", { action: "violations" }), false);
  assert.equal(M.isWrite("create.creations", { action: "appeal_item" }), true);
  assert.equal(M.isWrite("create.badge", { action: "create" }), true);
});
