// Part A node side (scripts/oc/create.mjs): Open Cloud key actions of roxtra_cloud_assets and roxtra_creator_store.
// Throwaway keys file and files; fake fetch; no network. Checks URL, method, key body fields, dry runs and the price guard.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "rx-create-"));
process.env.ROXTRA_KEYS = join(dir, "keys.json");
writeFileSync(process.env.ROXTRA_KEYS, JSON.stringify({ keys: [
  { creatorType: "User", creatorId: 15, cloudAuthInfo: { id: "k1", scopes: [
    { scopeType: "asset", targetParts: ["*"], operations: ["read", "write"] }, { scopeType: "legacy-asset", targetParts: ["*"], operations: ["manage"] },
    { scopeType: "creator-store-product", targetParts: ["*"], operations: ["read", "write"] }] }, apikeySecret: "SECRET-1" },
] }));
const { cloudAssets, creatorStore } = await import("../../scripts/oc/create.mjs");

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });
function fake(routes) {
  const seen = [];
  const f = async (url, init = {}) => {
    const method = init.method ?? "GET";
    let body = init.body;
    if (body instanceof FormData) body = Object.fromEntries([...body.entries()].map(([k, v]) => [k, typeof v === "string" ? JSON.parse(v) : { name: v.name, size: v.size }]));
    else if (typeof body === "string") body = JSON.parse(body);
    else if (Buffer.isBuffer(body)) body = { bytes: body.length };
    seen.push({ url, method, body, key: init.headers?.["x-api-key"] });
    for (const [re, h, m] of routes) if (re.test(url) && (!m || m === method)) return h(url, body);
    throw new Error(`unexpected ${method} ${url}`);
  };
  return { f, seen };
}
const png = () => { const b = Buffer.alloc(33); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b); b.writeUInt32BE(13, 8); b.write("IHDR", 12, "latin1"); b.writeUInt32BE(64, 16); b.writeUInt32BE(64, 20); return b; };
const AP = "https://apis.roblox.com";

test("upload: a small file goes in one multipart POST with the key; dryRun sends nothing", async () => {
  const path = join(dir, "logo.png"); writeFileSync(path, png());
  const { f, seen } = fake([[/\/assets\/v1\/assets$/, () => json({ path: "operations/op-9", done: false }), "POST"]]);
  const dry = await cloudAssets({ action: "upload", assetType: "Image", file: path, name: "Logo", dryRun: true }, { fetch: f });
  assert.deepEqual([dry.dryRun, dry.apiKeyId, dry.body.request.creationContext.creator], [true, "k1", { userId: "15" }]);
  assert.equal(seen.length, 0);
  const r = await cloudAssets({ action: "upload", assetType: "Image", file: path, name: "Logo", expectedFee: 0 }, { fetch: f });
  assert.equal(r.operationId, "op-9");
  const [s] = seen;
  assert.deepEqual([s.method, s.url, s.key], ["POST", `${AP}/assets/v1/assets`, "SECRET-1"]);
  assert.deepEqual(s.body.request, { assetType: "Image", displayName: "Logo", description: "", creationContext: { creator: { userId: "15" }, expectedPrice: 0 } });
  assert.deepEqual(s.body.fileContent, { name: "logo.png", size: 33 });
  assert.ok(!JSON.stringify(r).includes("SECRET"), "the secret never comes back");
});

test("upload: a file over 20 MB uses the multipart flow, chunk by chunk, with no key on the storage URLs", async () => {
  const size = 21 * 1024 * 1024 + 7, bytes = Buffer.alloc(size, 3), path = join(dir, "clip.mp4");
  writeFileSync(path, bytes);
  const chunks = [0, 1, 2, 3, 4].map((i) => ({ url: `https://upload.example.com/c${i}`, contentStart: i * 5 * 1024 * 1024, contentLength: Math.min(5 * 1024 * 1024, size - i * 5 * 1024 * 1024) }));
  const { f, seen } = fake([
    [/assets:multipartUpload$/, () => json({ operationPath: "operations/mp-1", uploadUrls: chunks }), "POST"],
    [/upload\.example\.com/, (u) => new Response("", { status: 200, headers: { etag: `"e-${u.slice(-1)}"` } }), "PUT"],
    [/multipartUploadChunkComplete/, () => json({}), "POST"],
    [/multipartUploadComplete/, () => json({ path: "operations/mp-1", done: false }), "POST"],
  ]);
  const r = await cloudAssets({ action: "upload", assetType: "Video", file: path, name: "Clip", groupId: 7, apiKeyId: "k1" }, { fetch: f });
  assert.equal(r.operationId, "mp-1");
  const start = seen[0].body;
  assert.equal(start.file.filesize, size);
  assert.equal(start.file.md5Checksum, createHash("md5").update(bytes).digest("hex"));
  assert.deepEqual(start.file.chunkPlan, chunks.map((c) => c.contentLength));
  assert.deepEqual(start.asset.creationContext.creator, { groupId: "7" });
  const puts = seen.filter((s) => s.method === "PUT");
  assert.deepEqual(puts.map((p) => p.body.bytes), chunks.map((c) => c.contentLength));
  assert.ok(puts.every((p) => p.key === undefined), "no API key goes to the storage URLs");
  assert.deepEqual(seen.filter((s) => s.url.includes("ChunkComplete")).map((s) => s.body), [1, 2, 3, 4, 5].map((n) => ({ chunkNum: n, eTag: `e-${n - 1}` })));
  assert.match(seen.at(-1).url, /operations\/mp-1:multipartUploadComplete$/);
});

test("operation, get, update, rollback, archive, restore, quotas and generate_speech: URL, method and body", async () => {
  const { f, seen } = fake([[/./, () => json({ ok: 1 })]]);
  const c = (a) => cloudAssets(a, { fetch: f });
  await c({ action: "operation", operationId: "op-1" });
  await c({ action: "get", assetId: 5, readMask: "moderationResult" });
  await c({ action: "update", assetId: 5, name: "New" });
  await c({ action: "rollback", assetId: 5, version: 3 });
  await c({ action: "archive", assetId: 5 });
  await c({ action: "restore", assetId: 5 });
  await c({ action: "quotas" });
  await c({ action: "generate_speech", universeId: 9, text: "Hello", apiKeyId: "k1" });
  assert.deepEqual(seen.map((s) => [s.method, s.url]), [
    ["GET", `${AP}/assets/v1/operations/op-1`], ["GET", `${AP}/assets/v1/assets/5?readMask=moderationResult`],
    ["PATCH", `${AP}/assets/v1/assets/5?updateMask=displayName`], ["POST", `${AP}/assets/v1/assets/5/versions:rollback`],
    ["POST", `${AP}/assets/v1/assets/5:archive`], ["POST", `${AP}/assets/v1/assets/5:restore`],
    ["GET", `${AP}/cloud/v2/users/15/asset-quotas`], ["POST", `${AP}/cloud/v2/universes/9:generateSpeechAsset`],
  ]);
  assert.deepEqual(seen[2].body.request, { assetId: "5", displayName: "New" });
  assert.deepEqual(seen[3].body, { assetVersion: "assets/5/versions/3" });
  assert.deepEqual(seen[7].body, { text: "Hello" });
  const dry = await c({ action: "archive", assetId: 5, dryRun: true });
  assert.deepEqual([dry.dryRun, dry.method, dry.url], [true, "POST", `${AP}/assets/v1/assets/5:archive`]);
  assert.equal(seen.length, 8, "dry run sends nothing");
  await assert.rejects(c({ action: "operation", operationId: "../x" }), (e) => e.code === "bad_request");
});

test("download saves the bytes to savePath and returns the path", async () => {
  const { f, seen } = fake([
    [/asset-delivery-api\/v1\/assetId\/5\/version\/2/, () => json({ location: "https://cdn.example.com/a" })],
    [/cdn\.example\.com/, () => new Response(Buffer.from("asset-bytes"))],
  ]);
  const out = join(dir, "sub", "a.rbxm");
  const r = await cloudAssets({ action: "download", assetId: 5, version: 2, savePath: out }, { fetch: f });
  assert.deepEqual([r.savedTo, r.bytes], [out, 11]);
  assert.equal(readFileSync(out, "utf8"), "asset-bytes");
  assert.equal(seen[1].key, undefined, "no key to the CDN");
});

test("cookie actions go through the bridge with the same arguments", async () => {
  const calls = [];
  const bridge = async (op, p) => { calls.push([op, p.action]); return { ok: 1 }; };
  await cloudAssets({ action: "share_get", assetId: 5 }, { bridge });
  await creatorStore({ action: "search", query: "x" }, { bridge });
  assert.deepEqual(calls, [["create.cloud_assets", "share_get"], ["create.creator_store", "search"]]);
});

test("creator store: get, publish (only when never listed), update with a price guard that sends nothing on a mismatch", async () => {
  let listed = false;
  const { f, seen } = fake([
    [/creator-store-products\/5$/, () => listed ? json({ basePrice: { currencyCode: "USD", quantity: { significand: 499, exponent: -2 } } }) : json({ code: "NOT_FOUND" }, 404), "GET"],
    [/./, () => json({ ok: 1 })],
  ]);
  const s = (a) => creatorStore(a, { fetch: f });
  await s({ action: "publish", assetId: 5, assetType: "Model", priceCents: 0 });
  const post = seen.find((x) => x.method === "POST");
  assert.equal(post.url, `${AP}/cloud/v2/creator-store-products`);
  assert.deepEqual(post.body, { modelAssetId: "5", basePrice: { currencyCode: "USD", quantity: { significand: 0, exponent: -2 } }, published: true });
  listed = true;
  await assert.rejects(s({ action: "publish", assetId: 5, assetType: "Model" }), (e) => e.code === "already_listed");
  assert.equal((await s({ action: "get", assetId: 5 })).basePrice.quantity.significand, 499);
  const n = seen.length;
  await assert.rejects(s({ action: "update", assetId: 5, priceCents: 999, expectedPrice: 399 }), (e) => e.code === "price_changed");
  assert.equal(seen.filter((x) => x.method === "PATCH").length, 0, "nothing changed");
  await s({ action: "update", assetId: 5, priceCents: 999, expectedPrice: 499 });
  const patch = seen.find((x) => x.method === "PATCH");
  assert.equal(patch.url, `${AP}/cloud/v2/creator-store-products/5?updateMask=basePrice`);
  assert.deepEqual(patch.body, { basePrice: { currencyCode: "USD", quantity: { significand: 999, exponent: -2 } } });
  const dry = await s({ action: "update", assetId: 5, published: false, dryRun: true });
  assert.deepEqual([dry.dryRun, dry.body], [true, { published: false }]);
  assert.ok(seen.length > n);
});
