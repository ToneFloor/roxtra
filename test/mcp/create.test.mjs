// Create tools (groups/create): every action's URL, method and key body fields, the money guards
// (nothing sent on a mismatch), dry runs, dedupe and idempotency reuse. Fake fetch and fake chrome.storage; no network.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash, randomBytes } from "node:crypto";
import { loadOld } from "./old.mjs";

const store = {};
let login = "fake-login"; // who is signed in is asked once per login
globalThis.chrome = {
  cookies: { get: async () => ({ value: login }) },
  storage: { local: { get: async (k) => ({ [k]: store[k] }), set: async (o) => { Object.assign(store, o); } } },
};
const M = await loadOld({ more: 'export { run as handleCreateRpc } from "./features/mcp/groups/create/create";' });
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
const IDV = (...list) => [/core-content\/v1\/creator-eligibility\/15$/, () => json({ creatorEligibility: ["AgeEstimationVerified", "ModerationStatusOk", "Has2SVEnabled", ...list], creatorTier: "Trusted", ageBracket: "Over18", warnings: [] })];
test("upload preflight reads group access, ID verification and the live fee, and takes the file", async () => {
  const { f, seen } = fake([
    [/canmanagegamesoritems/, () => json({ data: [{ id: 7, name: "G" }] })],
    IDV("IdVerified"),
    [/upload-fee/, () => json({ price: 80, canAfford: true, balance: 500 })],
  ]);
  const r = await run("create.upload", { action: "preflight", assetType: "Shirt", groupId: 7, file: stage() }, f);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([r.data.canManageGroup, r.data.idVerified, r.data.fee.price, r.data.file.width], [true, true, 80, 585]);
  assert.ok(seen.some((s) => s.url === "https://develop.roblox.com/v1/user/groups/canmanagegamesoritems"));
  assert.ok(!("blocked" in r.data) && /"expectedFee":80/.test(r.data.next));
  assert.ok(seen.some((s) => s.url === `${IC}/items/upload-fee?assetType=11`));
  assert.ok(seen.every((s) => s.method === "GET"));
});

test("clothing without ID verification: preflight shows the block, and an upload stops before anything is sent", async () => {
  const { f, writes } = fake([IDV(), [/upload-fee/, () => json({ canAfford: true, price: 80, balance: 881 })]]);
  const pre = await run("create.upload", { action: "preflight", assetType: "Shirt", file: stage() }, f);
  assert.deepEqual([pre.data.idVerified, pre.data.next], [false, undefined]); assert.match(pre.data.blocked, /ID verification/);
  for (const dryRun of [true, undefined]) {
    const r = await run("create.upload", { action: "upload", assetType: "Shirt", file: stage(), name: "S", expectedFee: 80, dryRun }, f);
    assert.equal(r.code, "id_verification_required");
  }
  assert.equal(writes().length, 0);
  const unread = await run("create.upload", { action: "preflight", assetType: "Shirt", file: stage() }, fake([[/creator-eligibility/, () => json({}, 500)], [/upload-fee/, () => json({ canAfford: true, price: 80, balance: 881 })]]).f);
  assert.deepEqual([unread.data.idVerified, "blocked" in unread.data], [null, false], "unreadable is not a block");
});

test("upload: the fee is only agreed until Roblox finishes; a refused upload never reports it as paid", async () => {
  let op = { done: false };
  const { f } = fake([IDV("IdVerified"), [/upload-fee/, () => json({ canAfford: true, price: 80, balance: 881 })], [/user-auth\/v1\/assets$/, () => json({ path: "operations/op-9", operationId: "op-9", done: false }), "POST"],
    [/operations\/op-9/, () => json({ path: "operations/op-9", operationId: "op-9", ...op })], [/items\?itemType=0&itemId=556/, () => json({ item: { moderationStatus: 1 } })]]);
  const up = await run("create.upload", { action: "upload", assetType: "Shirt", file: stage(), name: "S", expectedFee: 80 }, f);
  assert.deepEqual([up.ok, "feePaid" in up.data, up.data.agreedFee], [true, false, 80]);
  const status = async () => (await run("create.upload", { action: "status", jobId: up.data.jobId }, f)).data;
  assert.ok(!("feePaid" in await status()), "still running");
  op = { done: true, response: { assetId: "556" } };
  assert.equal((await status()).feePaid, 80);
  op = { done: true, error: { code: "PermissionDenied", message: "ID Verification is required to upload avatar items.", details: [] } };
  const two = await run("create.upload", { action: "upload", assetType: "Pants", file: stage(), name: "S", expectedFee: 80 }, f);
  const st = (await run("create.upload", { action: "status", jobId: two.data.jobId }, f)).data;
  assert.deepEqual([st.state, "feePaid" in st, st.error.code], ["failed", false, "PermissionDenied"]); assert.match(st.note, /check the balance/);
});

test("decals, images and audio have no upload fee to read: Creator Hub sends expectedPrice 0", async () => {
  const { f, seen, writes } = fake([[/upload-fee/, () => json({ errors: [{ code: 3, message: "The provided asset type or bundle type is not allowed" }] }, 400)], [/user-auth\/v1\/assets$/, () => json({ operationId: "op-3" }), "POST"]]);
  assert.equal((await run("create.upload", { action: "preflight", assetType: "Decal", file: stage() }, f)).data.fee.price, 0);
  const r = await run("create.upload", { action: "upload", assetType: "Decal", file: stage(), name: "D", expectedFee: 0 }, f);
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(JSON.parse(writes()[0].body.request).creationContext.expectedPrice, 0);
  assert.ok(!seen.some((s) => /upload-fee|creator-eligibility/.test(s.url)));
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
  const first = await run("create.upload", p(), f);
  assert.equal(first.code, "unknown_outcome");
  const dup = await run("create.upload", p(), f);
  assert.deepEqual([dup.ok, dup.code, dup.details.jobId, posts], [false, "unknown_outcome", first.details.jobId, 1]);
  const st = await run("create.upload", { action: "status", jobId: first.details.jobId }, f);
  assert.equal(st.data.state, "unknown"); assert.match(st.data.note, /fee may be paid.*force:true/);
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

test("listing publish: fee and floor guards send nothing; the body carries the agreed fee and price; a forced resend after a 5xx reuses the token", async () => {
  let n = 0;
  const { f, writes } = fake([...itemRoutes({ saleStatus: 1 }), [/\/v1\/collectibles$/, () => (++n === 1 ? json({}, 500) : json({ status: 0 })), "POST"]]);
  assert.equal((await run("create.listing", { action: "publish", assetId: 123, groupId: 7, price: 15, expectedFee: 9 }, f)).code, "price_changed");
  assert.equal((await run("create.listing", { action: "publish", assetId: 123, groupId: 7, price: 4, expectedFee: 10 }, f)).code, "price_floor");
  const d = await run("create.listing", { action: "publish", assetId: 123, groupId: 7, price: 15, expectedFee: 10, dryRun: true }, f);
  assert.equal(writes().length, 0, "guards and dry run send nothing");
  const body = d.data.body;
  assert.deepEqual([body.targetId, body.targetType, body.publishingType, body.creatorGroupId, body.publisherUserId, body.agreedPublishingFee, body.priceInRobux, body.priceOffset, body.resaleRestriction, body.name],
    [123, 0, 2, 7, 15, 10, 15, 0, 2, "Red"]);
  assert.equal((await run("create.listing", { action: "publish", assetId: 123, groupId: 7, price: 15, expectedFee: 10 }, f)).code, "unknown_outcome");
  assert.equal((await run("create.listing", { action: "publish", assetId: 123, groupId: 7, price: 15, expectedFee: 10 }, f)).code, "unknown_outcome");
  assert.equal(writes().length, 1, "refused until checked");
  const ok2 = await run("create.listing", { action: "publish", assetId: 123, groupId: 7, price: 15, expectedFee: 10, force: true }, f);
  assert.equal(ok2.data.status, "published");
  const [a, b2] = writes();
  assert.equal(a.url, `${IC}/collectibles`);
  assert.equal(a.body.idempotencyToken, b2.body.idempotencyToken, "the forced resend reuses the idempotency token");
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
test("creations: lists, details and folders hit the right endpoints", async () => {
  const { f, writes, seen } = fake([[/./, () => json({ ok: 1 }), "GET"], [/./, () => json({}), "POST"], [/./, () => json({}), "PATCH"], [/./, () => json({}), "DELETE"]]);
  const c = (p) => run("create.creations", p, f);
  await c({ action: "list", assetType: "Shirt", groupId: 7, cursor: "n" });
  await c({ action: "list", groupId: 7 });
  await c({ action: "folders", groupId: 7 });
  await c({ action: "folder_items", folderId: "f-1" });
  assert.deepEqual(seen.map((s) => s.url), [
    `${IC}/creations/get-assets?assetType=11&groupId=7&limit=50&cursor=n`, `${IC}/items/by-creator?groupId=7&limit=25`, `${IC}/folders?groupId=7`,
    `${IC}/folders/f-1/items?limit=50`]);
  await c({ action: "details", assetIds: [1, 2] });
  await c({ action: "folder_create", name: "Shirts", groupId: 7 });
  await c({ action: "folder_rename", folderId: "f-1", name: "Tops" });
  await c({ action: "folder_delete", folderId: "f-1" });
  await c({ action: "folder_add", folderId: "f-1", assetIds: [5] });
  await c({ action: "folder_remove", folderId: "f-1", assetIds: [5] });
  const w = writes().map((x) => [x.method, x.url, x.body]);
  assert.deepEqual(w, [
    ["POST", `${IC}/creations/get-asset-details`, { AssetIds: [1, 2] }],
    ["POST", `${IC}/folders`, { name: "Shirts", groupId: 7 }],
    ["PATCH", `${IC}/folders/f-1`, { name: "Tops" }],
    ["DELETE", `${IC}/folders/f-1`, undefined],
    ["POST", `${IC}/folders/f-1/items`, { items: [{ id: "5", itemType: "Asset" }] }],
    ["DELETE", `${IC}/folders/f-1/items`, { items: [{ id: "5", itemType: "Asset" }] }],
  ]);
  assert.equal((await c({ action: "folder_delete", folderId: "../x" })).code, "bad_request");
});

test("creations: list sizes stay inside what Roblox accepts", async () => {
  const { f, seen } = fake([[/./, () => json({ ok: 1 }), "GET"]]), c = (p) => run("create.creations", p, f);
  // Sizes Roblox accepts, read live 2026-12-20: 1-30 for all items, exactly 10/25/50/100 by type, 1-50 in a folder.
  for (const [p, want] of [[{ action: "list", limit: 100 }, 30], [{ action: "list", assetType: "Shirt", limit: 30 }, 50], [{ action: "folder_items", folderId: "f-1", limit: 100 }, 50]]) {
    await c(p); assert.equal(new URL(seen.at(-1).url).searchParams.get("limit"), String(want), JSON.stringify(p));
  }
});

test("creations: the publishing preferences actions are gone and send nothing", async () => {
  const { f, seen } = fake([[/./, () => json({ ok: 1 }), "GET"], [/./, () => json({}), "POST"], [/./, () => json({}), "DELETE"]]), c = (p) => run("create.creations", p, f);
  // Roblox answers 500 to the preferences read, also on Creator Hub itself.
  for (const action of ["prefs_get", "prefs_set", "prefs_clear"]) {
    const n = seen.length; assert.equal((await c({ action })).ok, false, action); assert.equal(seen.length, n, action);
  }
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
  assert.deepEqual([r.data.creationStatusId, r.data.agreedFee, "feePaid" in r.data], ["cs-1", 50, false], "bundle_status decides whether it was made");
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

// ── PR #23 review fixes ──
const fresh = () => { store["mcp.jobs"] = {}; };
const jobs = () => Object.values(store["mcp.jobs"] ?? {});
const gone = () => { throw new DOMException("timed out", "TimeoutError"); };

test("restock: the fee counts as paid only when the new total shows", async () => {
  let total = 10, shows = false;
  const { f } = fake([[/items\?itemType=0&itemId=124/, () => json({ item: { collectibleDetails: { collectibleItemId: "c-2", totalQuantity: total } } })], [/restock-eligibility/, () => json({ isEligible: true })],
    [/restocking-fees/, () => json({ restockingFeeInRobux: 20 })], [/\/restock$/, (_, b) => { if (shows) total = b.newTotalQuantity; return json({}); }, "POST"]]);
  const go = () => run("create.listing", { action: "restock", assetId: 124, quantity: 5, expectedFee: 20 }, f);
  const a = await go(); assert.deepEqual([a.data.agreedTotal, a.data.agreedFee, "feePaid" in a.data, "newTotalQuantity" in a.data], [15, 20, false, false]);
  shows = true;
  const b = await go(); assert.deepEqual([b.data.newTotalQuantity, b.data.feePaid], [15, 20]);
});

test("restock after a lost reply never adds a second increment (GPT 2)", async () => {
  fresh();
  let total = 10, reply = 503, applies = true;
  const { f, writes } = fake([
    [/items\?itemType=0&itemId=123/, () => json({ item: { collectibleDetails: { collectibleItemId: "c-1", totalQuantity: total } } })],
    [/restock-eligibility/, () => json({ isEligible: true })], [/restocking-fees/, () => json({ restockingFeeInRobux: 20 })],
    [/\/restock$/, (_, b) => { if (applies) total = b.newTotalQuantity; return json({}, reply); }, "POST"]]);
  const go = (x = {}) => run("create.listing", { action: "restock", assetId: 123, quantity: 5, expectedFee: 20, ...x }, f);
  const totals = () => writes().map((w) => w.body.newTotalQuantity);
  // Applied, but the answer was a 503: the live total of 15 proves it, and nothing is sent again.
  assert.equal((await go()).code, "unknown_outcome");
  const again = await go();
  assert.deepEqual([again.ok, again.data.reconciled, again.data.newTotalQuantity, again.data.currentTotal, totals()], [true, true, 15, 15, [15]]);
  // Not applied: refused, also for another quantity; force sends the same total of 20.
  applies = false;
  assert.equal((await go()).code, "unknown_outcome");
  assert.equal((await go()).code, "unknown_outcome");
  assert.equal((await go({ quantity: 3 })).code, "unknown_outcome");
  assert.equal((await go({ quantity: 3, force: true })).code, "bad_request");
  assert.deepEqual(totals(), [15, 20]);
  total = 17;
  const moved = await go({ force: true });
  assert.deepEqual([moved.code, moved.details.from, moved.details.to, moved.details.currentTotal], ["unknown_outcome", 15, 20, 17]);
  total = 15; reply = 200; applies = true;
  const forced = await go({ force: true });
  assert.deepEqual([forced.ok, forced.data.newTotalQuantity, forced.data.feePaid, totals()], [true, 20, 20, [15, 20, 20]]);
  assert.equal((await go()).data.newTotalQuantity, 25, "a settled restock does not block the next one");
});

// Break: keep what belongs to the item or the game under the manager who sent it.
test("restock, publish, badge and community bundle after a lost reply: another manager's repeat sends nothing", async () => {
  const C = "11111111-2222-3333-4444-555555555555", was = login;
  const cases = [["create.listing", { action: "restock", assetId: 124, quantity: 5, expectedFee: 20 }], ["create.listing", { action: "publish", assetId: 125, price: 9, expectedFee: 10 }],
    ["create.badge", { action: "create", universeId: 5, name: "Winner", expectedFee: 100 }], ["create.creations", { action: "bundle_create", groupId: 7, bundleType: "Shoes", name: "Kit", assetIds: [3, 4], expectedFee: 50 }]];
  try {
    for (const [op, p] of cases) {
      fresh(); let uid = 15; login = `${op} 15`;
      const { f, writes } = fake([[/authenticated/, () => json({ id: uid })], [/itemId=124/, () => json({ item: { collectibleDetails: { collectibleItemId: C, totalQuantity: 10 } } })], [/itemId=125/, () => json({ item: { name: "Red", description: "", saleStatus: 1 } })],
        [/restock-eligibility/, () => json({ isEligible: true })], [/restocking-fees/, () => json({ restockingFeeInRobux: 20 })], [/price-floor/, () => json({ priceFloorInRobux: 5 })], [/publishing-fees/, () => json({ publishingFeeInRobux: 10 })],
        [/free-badges-quota/, () => json(0)], [/\/badges\?/, () => json({ data: [] })], [/upload-fee/, () => json({ price: 50 })], [/create-context/, () => json({ operationId: "op-1" }), "POST"], [/./, () => json({}, 503), "POST"]]);
      const paid = () => writes().filter((w) => !w.url.endsWith("/create-context")).length;
      assert.deepEqual([(await run(op, p, f)).code, paid()], ["unknown_outcome", 1], `${op} ${p.action}`);
      uid = 16; login = `${op} 16`;
      assert.deepEqual([(await run(op, p, f)).code, paid()], ["unknown_outcome", 1], `${op} ${p.action}: second manager`);
    }
  } finally { login = was; }
});

test("publish: only a confirmed success reports feePaid; failed, in progress and unreadable answers do not (Gemini 6)", async () => {
  let item = { name: "Red", description: "", saleStatus: 1 }, answer = { status: 1 };
  const { f, writes } = fake([[/items\?itemType=0/, () => json({ item })], [/price-floor/, () => json({ priceFloorInRobux: 5 })], [/publishing-fees/, () => json({ publishingFeeInRobux: 10 })],
    [/\/v1\/collectibles$/, () => json(answer), "POST"]]);
  const go = (assetId, x = {}) => run("create.listing", { action: "publish", assetId, price: 15, expectedFee: 10, ...x }, f);
  fresh();
  const failed = await go(1);
  assert.deepEqual([failed.ok, failed.code, jobs()[0].state], [false, "publish_failed", "failed"]);
  assert.ok(!JSON.stringify(failed).includes("feePaid"));
  answer = { status: 2 };
  const slow = await go(2), token = writes().at(-1).body.idempotencyToken;
  assert.deepEqual([slow.data.status, "feePaid" in slow.data], ["in_progress", false]);
  assert.equal((await go(2)).code, "unknown_outcome", "an unfinished publish stays open");
  answer = { status: 0 };
  const done = await go(2, { force: true });
  assert.deepEqual([done.data.status, done.data.feePaid, writes().at(-1).body.idempotencyToken], ["published", 10, token]);
  for (const odd of [{}, { status: "0" }, null, { status: 9 }]) { fresh(); answer = odd; assert.equal((await go(3)).code, "unknown_outcome", JSON.stringify(odd)); }
  // The listing appeared since: the open try went through, whatever price is asked now.
  item = { ...item, saleStatus: 0, collectibleDetails: { collectibleItemId: "c-new" } };
  const n = writes().length, live = await go(3, { price: 99 });
  assert.deepEqual([live.data.reconciled, live.data.collectibleItemId, writes().length], [true, "c-new", n]);
});

test("publish: a listing that was there before the unclear try proves nothing", async () => {
  fresh();
  const { f, writes } = fake([...itemRoutes(), [/\/v1\/collectibles$/, () => json({}, 500), "POST"]]);
  const go = () => run("create.listing", { action: "publish", assetId: 123, price: 15, expectedFee: 10 }, f);
  await go();
  assert.equal((await go()).code, "unknown_outcome");
  assert.equal(writes().length, 1);
});

test("upload: an unclear group upload is refused, belongs to its user, and keeps no 2-step code", async () => {
  fresh();
  let uid = 15, answer = gone;
  const { f, writes } = fake([[/authenticated/, () => json({ id: uid })], [/upload-fee/, () => json({ price: 80, canAfford: true })], [/user-auth/, () => answer(), "POST"]]);
  const go = (x = {}) => run("create.upload", { action: "upload", assetType: "Shirt", groupId: 7, file: stage(9), name: "S", expectedFee: 80, twoStepCode: "123456", ...x }, f);
  assert.equal((await go()).code, "unknown_outcome");
  const r = await go({ name: "Other name" });
  assert.deepEqual([r.ok, r.code, writes().length], [false, "unknown_outcome", 1]);
  assert.ok(!JSON.stringify(store).includes("123456"));
  uid = 16; login = "other-login"; answer = () => json({});
  assert.deepEqual([(await go()).code, writes().length], ["unknown_outcome", 1], "another manager of the community: the same upload, not a new one");
  assert.equal((await go({ groupId: 8 })).code, "unknown_outcome", "a 200 without an operation or asset is not a success");
  assert.deepEqual([jobs().length, writes().length], [2, 2]);
  for (const j of jobs()) j.state = "done";
  const n = writes().length;
  assert.deepEqual([(await go()).data.deduped, writes().length], [true, n]);
});

test("bundle: an unclear create is refused; force reuses the operationId; the finished one is returned (one rule for spends)", async () => {
  fresh();
  let answer = gone, ctx = 0;
  const { f, writes } = fake([[/upload-fee\?bundleType=3/, () => json({ price: 50 })], [/create-context/, () => json({ operationId: `op-${++ctx}` }), "POST"], [/\/v1\/bundles$/, () => answer(), "POST"]]);
  const go = (x = {}) => run("create.creations", { action: "bundle_create", bundleType: "Shoes", name: "Kit", assetIds: [3, 4], expectedFee: 50, ...x }, f);
  const sent = () => writes().filter((w) => w.url.endsWith("/bundles")).map((w) => w.body.operationId);
  assert.equal((await go()).code, "unknown_outcome");
  assert.equal((await go({ assetIds: [4, 3], name: "Renamed" })).code, "unknown_outcome");
  assert.deepEqual(sent(), ["op-1"]);
  answer = () => json({ creationStatusId: "cs-9" });
  assert.equal((await go({ force: true })).data.creationStatusId, "cs-9");
  assert.deepEqual(sent(), ["op-1", "op-1"]);
  assert.deepEqual([(await go()).data.deduped, sent().length], [true, 2]);
  // The browser stopped right after the payment, before the ids were saved: still paid, still not sent again.
  for (const j of jobs()) Object.assign(j, { state: "done", ids: { target: j.ids.target } });
  assert.deepEqual([(await go()).data.deduped, sent().length], [true, 2]);
});

test("badge: an unclear create is refused, settled by the live badge list, and force reuses the key", async () => {
  fresh();
  let rows = [{ id: 1, name: "Win", created: "2020-01-01T00:00:00Z" }], answer = gone;
  const { f, writes } = fake([[/free-badges-quota/, () => json(0)], [/badges\?limit=100/, () => json({ data: rows })], [/universes\/9\/badges$/, () => answer(), "POST"]]);
  const go = (x = {}) => run("create.badge", { action: "create", universeId: 9, name: "Win", expectedFee: 100, file: stage(), ...x }, f);
  assert.equal((await go()).code, "unknown_outcome");
  assert.equal((await go()).code, "unknown_outcome", "an old badge of the same name proves nothing; another icon is the same badge");
  assert.equal(writes().length, 1);
  answer = () => json({ id: 77 });
  assert.equal((await go({ force: true })).data.id, 77);
  assert.equal(writes()[0].body.idempotencyKey, writes()[1].body.idempotencyKey);
  answer = gone; await go();
  rows = [{ id: 78, name: "Win", created: new Date().toISOString() }];
  const r = await go();
  assert.deepEqual([r.data.reconciled, r.data.id, writes().length], [true, 78, 3]);
});

test("bulk_update: payload order does not change the call; other fields never reuse the old key; resale needs resaleForever (GPT 12)", async () => {
  fresh();
  let status = 503;
  const { f, writes } = fake([[/bulk-update/, () => json({}, status), "PATCH"]]);
  const go = (payload, x = {}) => run("create.listing", { action: "bulk_update", assetTypes: ["Shirt", "Pants"], payload, ...x }, f);
  const key = (i) => writes().at(i).body.idempotencyKey;
  for (const payload of [{ resaleRestriction: 1 }, { ResaleRestriction: 1 }, { saleStatus: 0, config: { resaleRestriction: 1 } }, { resaleRestriction: "1" }]) {
    assert.equal((await go(payload)).code, "bad_request", JSON.stringify(payload));
  }
  assert.equal((await go({ PriceInRobux: 9 })).code, "bad_request", "a price in any letter case must be confirmed");
  assert.equal((await go({ priceInRobux: "x" }, { expectedPrice: "x" })).code, "bad_request");
  assert.equal(writes().length, 0);
  assert.equal((await go({ saleStatus: 1, isFree: false })).code, "unknown_outcome");
  assert.equal((await go({ isFree: false, saleStatus: 1 }, { assetTypes: ["Pants", "Shirt"] })).code, "unknown_outcome");
  assert.equal(writes().length, 1);
  await go({ isFree: false, saleStatus: 1 }, { force: true });
  assert.equal(key(1), key(0));
  await go({ saleStatus: 0 }, { force: true });
  assert.notEqual(key(2), key(0));
  status = 200;
  assert.equal((await go({ saleStatus: 0 }, { force: true })).ok, true);
  assert.equal(key(3), key(2));
  assert.equal((await go({ resaleRestriction: 1 }, { resaleForever: true })).ok, true);
});

const ME = [/users\/authenticated/, () => json({ id: 15 })];
const priced = (v) => [ME,
  [/items\?itemType=0/, () => json({ item: { name: "Red", price: v.price, collectibleDetails: { collectibleItemId: "c-1", totalQuantity: v.total } } })],
  [/price-floor/, () => json({ priceFloorInRobux: v.floor })], [/publishing-fees/, () => json({ publishingFeeInRobux: v.fee })],
  [/restock-eligibility/, () => json({ isEligible: true })], [/restocking-fees/, () => json({ restockingFeeInRobux: v.fee })],
  [/upload-fee/, () => json({ price: v.fee })], [/free-badges-quota/, () => json(v.quota)], [/./, () => json({ isAllowed: true }), "GET"]];
const PRICED = [
  ["create.upload", { action: "upload", assetType: "Shirt", name: "S" }, (d) => d.quote.fee, 10, "fee"],
  ["create.listing", { action: "publish", assetId: 123, price: 15 }, (d) => d.quote.publishingFee, 10, "fee"],
  ["create.listing", { action: "restock", assetId: 123, quantity: 5 }, (d) => d.quote.restockingFee, 10, "fee"],
  ["create.listing", { action: "update", assetId: 123, price: 15 }, (d) => d.current.price, 12, "price"],
  ["create.listing", { action: "bulk_update", assetTypes: ["Shirt"], payload: { priceInRobux: 9 } }, (d) => d.body.updatePayload.priceInRobux, 9, null],
  ["create.creations", { action: "bundle_create", bundleType: "Body", name: "K", assetIds: [1] }, (d) => d.quote.creationFee, 10, "fee"],
  ["create.badge", { action: "create", universeId: 9, name: "W" }, (d) => d.quote.badgeFee, 100, "quota"],
];
const LIVE_VALUES = { price: 12, total: 10, floor: 5, fee: 10, quota: 0 };
const withFile = (op, p) => op === "create.upload" ? { ...p, file: stage() } : p;

test("dryRun of every priced action returns the live quote without an expected price, and sends nothing", async () => {
  fresh();
  const { f, writes } = fake(priced(LIVE_VALUES));
  for (const [op, p, quote, want] of PRICED) {
    const r = await run(op, withFile(op, { ...p, dryRun: true }), f);
    assert.deepEqual([r.ok, r.ok && quote(r.data)], [true, want], `${p.action}: ${JSON.stringify(r).slice(0, 200)}`);
    if (p.action !== "bulk_update") assert.equal((await run(op, withFile(op, p), f)).code, "bad_request", `${p.action} still needs the expected price to run`);
  }
  assert.equal(writes().length, 0); assert.equal(jobs().length, 0);
});

test("unreadable live fees, floors, totals and prices refuse, in dry runs and quotes too", async () => {
  fresh();
  for (const odd of [undefined, null, "10", -1, 1.5]) {
    for (const [op, p, , , field] of PRICED) {
      if (!field) continue;
      const { f, writes } = fake(priced({ ...LIVE_VALUES, [field]: field === "quota" && odd === undefined ? null : odd }));
      for (const extra of [{ dryRun: true }, { expectedFee: 0, expectedPrice: 0 }]) {
        assert.equal((await run(op, withFile(op, { ...p, ...extra }), f)).code, "price_unknown", `${p.action} ${JSON.stringify(odd)}`);
      }
      assert.equal(writes().length, 0);
    }
    const noFee = fake(priced({ ...LIVE_VALUES, fee: odd, quota: odd ?? null })).f;
    for (const [op, p] of [["create.listing", { action: "quote", assetId: 123 }], ["create.listing", { action: "restock_quote", assetId: 123, quantity: 5 }],
      ["create.creations", { action: "bundle_quote", bundleType: "Body", name: "K", assetIds: [1] }], ["create.badge", { action: "quota", universeId: 9 }]]) {
      assert.equal((await run(op, p, noFee)).code, "price_unknown", `${p.action} ${JSON.stringify(odd)}`);
    }
    assert.equal((await run("create.upload", { action: "preflight", assetType: "Shirt" }, noFee)).data.fee.code, "price_unknown");
    const floor = fake(priced({ ...LIVE_VALUES, floor: odd }));
    for (const action of ["publish", "update"]) {
      assert.equal((await run("create.listing", { action, assetId: 123, price: 1, expectedFee: 10, expectedPrice: 12 }, floor.f)).code, "price_unknown", `${action} floor`);
    }
    const q = await run("create.listing", { action: "quote", assetId: 123, price: 1 }, floor.f);
    assert.deepEqual([q.data.belowFloor, typeof q.data.priceFloor.error], [null, "string"]);
    const total = fake(priced({ ...LIVE_VALUES, total: odd }));
    assert.equal((await run("create.listing", { action: "restock", assetId: 123, quantity: 5, expectedFee: 10 }, total.f)).ok, false);
    assert.equal(floor.writes().length + total.writes().length, 0);
  }
});

test("conflicting targets are refused before any request (GPT 8)", async () => {
  fresh();
  const { f, seen } = fake([[/./, () => json({ item: { collectibleDetails: { collectibleItemId: "c" } } })]]);
  const both = { assetId: 123, bundleId: 77 };
  const refused = [
    ...["quote", "publish", "get", "update", "unschedule", "rename", "restock_quote", "restock", "delist_permanently"].map((action) => ["create.listing", { action, ...both }]),
    ["create.creations", { action: "appeal_metadata", ...both, metadataAppealType: 1 }], ["create.creations", { action: "appeal_item", violationId: "v1", assetId: 123 }],
    ["create.creations", { action: "appeal_eligibility", violationId: "v1", assetId: 123 }],
    ["create.upload", { action: "status", jobId: "j", assetId: 5 }], ["create.upload", { action: "status", operationId: "o", assetId: 5 }], ["create.upload", { action: "status", assetIds: [1], assetId: 5 }],
    ["create.cloud_assets", { action: "share_grant", assetId: 5, assetIds: [6], subjectType: "User", subjectId: 2 }], ["create.cloud_assets", { action: "share_revoke", assetId: 5, assetIds: [6], subjectType: "User", subjectId: 2 }],
    ["create.cloud_assets", { action: "audio_metadata", assetId: 5, assetIds: [6] }], ["create.creator_store", { action: "search", userId: 1, groupId: 2 }],
  ];
  for (const [op, p] of refused) for (const dryRun of [undefined, true]) {
    const r = await run(op, { ...p, ...(dryRun ? { dryRun } : {}) }, f);
    assert.deepEqual([r.ok, r.code, /only one of/.test(r.error)], [false, "bad_request", true], JSON.stringify(p));
  }
  assert.equal(seen.length, 0);
});

test("a refused call still frees the staged file (GPT 15, Gemini 5)", async () => {
  const { f } = fake([]);
  for (const [op, p] of [["create.upload", { action: "upload", assetType: "Nope" }], ["create.upload", { action: "upload", assetType: "Shirt", groupId: -1 }],
    ["create.upload", { action: "status" }], ["create.badge", { action: "create", twoStepCode: "x" }], ["create.badge", { action: "nope" }], ["create.cloud_assets", { action: "share_get" }]]) {
    assert.equal((await run(op, { ...p, file: stage() }, f)).ok, false);
  }
  stage(); // a full staging area would refuse this one
});

test("a browser upload gets 85 seconds, not 15 (Gemini 10)", async () => {
  fresh();
  const real = AbortSignal.timeout, ms = [];
  AbortSignal.timeout = (n) => { ms.push(n); return real.call(AbortSignal, n); };
  try {
    const { f } = fake([[/upload-fee/, () => json({ price: 0 })], [/user-auth/, () => json({ operationId: "op" }), "POST"], [/quota/, () => json(1)], [/badges$/, () => json({ id: 5 }), "POST"]]);
    assert.equal((await run("create.upload", { action: "upload", assetType: "Audio", file: stage(), name: "A", expectedFee: 0 }, f)).ok, true);
    assert.equal(ms.at(-1), 85_000);
    assert.equal((await run("create.badge", { action: "create", universeId: 9, name: "A", expectedFee: 0, file: stage() }, f)).ok, true);
    assert.equal(ms.at(-1), 85_000);
  } finally { AbortSignal.timeout = real; }
});

test("ids that would change a URL path are refused or sent as plain numbers", async () => {
  const { f, seen } = fake([ME, [/./, () => json({})]]);
  for (const x of ["../x", "..", ".", "a/b", "1?x=1", "%2e%2e", "", "1#x"]) {
    for (const [op, p] of [["create.creations", { action: "folder_delete", folderId: x }], ["create.creations", { action: "folder_items", folderId: x }], ["create.creations", { action: "bundle_status", creationStatusId: x }],
      ["create.creations", { action: "appeal_item", violationId: x }], ["create.upload", { action: "status", operationId: x }], ["create.upload", { action: "status", assetId: x }],
      ["create.listing", { action: "delist_permanently", assetId: x }], ["create.badge", { action: "update", badgeId: x, enabled: true }], ["create.badge", { action: "quota", universeId: x }],
      ["create.cloud_assets", { action: "share_get", assetId: x }], ["create.cloud_assets", { action: "package_notes", assetId: 5, version: x }], ["create.cloud_assets", { action: "packages", universeId: x }]]) {
      const r = await run(op, p, f);
      assert.equal(r.code, "bad_request", `${p.action} ${x}`);
    }
  }
  assert.ok(seen.every((s) => s.url.endsWith("/users/authenticated")), "nothing but the login check was sent");
  await run("create.cloud_assets", { action: "package_notes", assetId: 5, version: "0x10" }, f);
  assert.match(seen.at(-1).url, /versionNumbers=16$/);
});

// ── new in the rewrite ──
// Break: go back to refusing more than 50, or send them in one request.
test("share_grant: up to 100 assets, 50 at a time; the second part's failure says the first one is done", async () => {
  let n = 0;
  const go = async (fail, extra = {}) => { const x = fake([[/assets\/permissions$/, () => fail && ++n === 2 ? json({}, 500) : json({ successAssetIds: [] })]]); return { r: await run("create.cloud_assets", { action: "share_grant", subjectType: "User", subjectId: 5, assetIds: Array.from({ length: 80 }, (_, i) => i + 1), ...extra }, x.f), w: x.writes() }; };
  let x = await go(false);
  assert.equal(x.r.ok, true); assert.deepEqual(x.w.map((w) => w.body.requests.length), [50, 30]);
  x = await go(true); assert.equal(x.r.ok, false); assert.match(x.r.error, /1 of 2 parts were done/);
  x = await go(false, { dryRun: true }); assert.equal(x.r.data.requests.length, 2); assert.equal(x.w.length, 0);
});
// Break: send an empty name when the live one is missing.
test("rename keeps the text that is not given, and stops when it cannot be read", async () => {
  const go = async (item) => { const x = fake([[/\/items\?/, () => json({ item })], [/update-item-display/, () => json({})]]); return { r: await run("create.listing", { action: "rename", assetId: 5, description: "new" }, x.f), w: x.writes() }; };
  assert.equal((await go({ name: "Hat" })).w[0].body.name, "Hat");
  const x = await go({}); assert.deepEqual([x.r.code, x.w.length], ["bad_response", 0]);
});
