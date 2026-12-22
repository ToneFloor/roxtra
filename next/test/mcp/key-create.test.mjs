// Part A node side (scripts/oc/create.mjs): Open Cloud key actions of roxtra_cloud_assets and roxtra_creator_store.
// Throwaway keys file and files; fake fetch; no network. Checks URL, method, key body fields, dry runs and the price guard.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "rx-create-"));
after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
process.env.ROXTRA_KEYS = join(dir, "keys.json");
process.umask(0o077); // a keys file that others can read is refused
writeFileSync(process.env.ROXTRA_KEYS, JSON.stringify({ keys: [
  { creatorType: "User", creatorId: 15, cloudAuthInfo: { id: "k1", scopes: [
    { scopeType: "asset", targetParts: ["*"], operations: ["read", "write"] }, { scopeType: "legacy-asset", targetParts: ["*"], operations: ["manage"] },
    { scopeType: "creator-store-product", targetParts: ["*"], operations: ["read", "write"] }] }, apikeySecret: "SECRET-1" },
  { creatorType: "User", creatorId: 15, cloudAuthInfo: { id: "k2", scopes: [{ scopeType: "universe", targetParts: ["8"], operations: ["write"] }] }, apikeySecret: "SECRET-2" },
  { creatorType: "User", creatorId: 15, cloudAuthInfo: { id: "k3", scopes: [{ scopeType: "universe", targetParts: ["9"], operations: ["write"] }] }, apikeySecret: "SECRET-3" },
] }));
const { cloudAssets, creatorStore } = await import("../../src/features/mcp/helper/oc/create.mjs");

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

test("upload with a fee: no clear answer blocks the same file until force; a clear refusal or success does not", async () => {
  const path = join(dir, "paid.png"); writeFileSync(path, Buffer.concat([png(), Buffer.from("paid")]));
  const paid = { action: "upload", assetType: "Image", file: path, name: "Paid", expectedFee: 10 };
  const go = async (answer, extra = {}) => { const { f, seen } = fake([[/\/assets\/v1\/assets$/, answer, "POST"]]); const r = await cloudAssets({ ...paid, ...extra }, { fetch: f }).catch((e) => ({ code: e.code, error: e.message })); return { r, n: seen.length }; };
  const good = () => json({ path: "operations/op-1" }), late = () => { throw Object.assign(new Error("t"), { name: "TimeoutError" }); };
  assert.equal((await go(() => json({}, 400))).r.code, "http_error");
  for (const lost of [() => json({}, 503), late, () => json({})]) {
    assert.equal((await go(lost)).r.code, "unknown_outcome");
    for (const extra of [{}, { name: "Other name" }, { expectedFee: 20 }]) { const x = await go(good, extra); assert.equal(x.r.code, "unknown_outcome"); assert.equal(x.n, 0); }
    assert.equal((await go(() => json({}, 400), { force: true })).r.code, "http_error");
    assert.equal((await go(good)).r.code, "unknown_outcome", "a refused resend does not settle the first try");
    assert.equal((await go(good, { force: true })).r.operationId, "op-1");
  }
  assert.equal((await go(good)).r.operationId, "op-1");
});
test("upload: a small file goes in one multipart POST with the key; dryRun sends nothing", async () => {
  const path = join(dir, "logo.png"); writeFileSync(path, png());
  const { f, seen } = fake([[/\/assets\/v1\/assets$/, () => json({ path: "operations/op-9", done: false }), "POST"]]);
  const dry = await cloudAssets({ action: "upload", assetType: "Image", file: path, name: "Logo", dryRun: true }, { fetch: f });
  assert.deepEqual([dry.dryRun, dry.apiKeyId, dry.body.request.creationContext.creator], [true, "k1", { userId: "15" }]);
  assert.equal(seen.length, 0);
  const r = await cloudAssets({ action: "upload", assetType: "Image", file: path, name: "Logo", expectedFee: 0 }, { fetch: f });
  assert.equal(r.operationId, "op-9");
  assert.match(r.next, /"operationId":"op-9","apiKeyId":"[^"]+"/, "the follow-up names the key that uploaded");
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

// ── PR #23 review fixes ──
test("download: dryRun only shows the destination; an existing file is kept unless overwrite:true (GPT 11)", async () => {
  const out = join(dir, "keep.rbxm");
  let onFetch = () => {};
  const { f, seen } = fake([[/asset-delivery-api/, () => json({ location: "https://cdn.example.com/a" })], [/cdn\.example\.com/, () => { onFetch(); return new Response(Buffer.from("new")); }]]);
  const get = (x = {}) => cloudAssets({ action: "download", assetId: 5, savePath: out, ...x }, { fetch: f });
  const dry = await get({ dryRun: true });
  assert.deepEqual([dry.dryRun, dry.savePath, dry.exists, existsSync(out)], [true, out, false, false]);
  writeFileSync(out, "mine");
  assert.equal((await get({ dryRun: true, overwrite: true })).exists, true);
  await assert.rejects(get(), (e) => e.code === "file_exists");
  assert.equal(seen.length, 0, "no request for a preview or a refusal");
  assert.equal(readFileSync(out, "utf8"), "mine");
  await get({ overwrite: true });
  assert.equal(readFileSync(out, "utf8"), "new");
  // The file appears while the bytes are on their way: it wins, and no temp file is left.
  const late = join(dir, "late.rbxm");
  onFetch = () => writeFileSync(late, "mine");
  await assert.rejects(get({ savePath: late }), (e) => e.code === "file_exists");
  assert.equal(readFileSync(late, "utf8"), "mine");
  assert.deepEqual(readdirSync(dir).filter((n) => n.endsWith(".part")), []);
});

test("content replacement takes .fbx only (GPT 16)", async () => {
  const { f, seen } = fake([[/./, () => json({ ok: 1 })]]);
  for (const ext of ["glb", "gltf", "rbxm", "png"]) {
    const path = join(dir, `m.${ext}`); writeFileSync(path, ext === "png" ? png() : "x");
    for (const x of [{}, { assetType: "Model" }, { assetType: "Image" }, { dryRun: true }]) {
      await assert.rejects(cloudAssets({ action: "update", assetId: 5, file: path, ...x }, { fetch: f }), (e) => e.code === "bad_file" && /fbx/.test(e.message), ext);
    }
  }
  assert.equal(seen.length, 0);
  const fbx = join(dir, "m.fbx"); writeFileSync(fbx, "x");
  await cloudAssets({ action: "update", assetId: 5, file: fbx }, { fetch: f });
  assert.equal(seen[0].body.fileContent.name, "m.fbx");
});

test("an image needs readable, positive dimensions, .tga too (GPT 16)", async () => {
  const { inspectFile } = await import("../../src/features/mcp/helper/oc/file.mjs");
  const tga = (w, h, type = 2, len = 60) => { const b = Buffer.alloc(len); b[2] = type; b.writeUInt16LE(w, 12); b.writeUInt16LE(h, 14); return b; };
  const bmp = (w) => { const b = Buffer.alloc(60); b.write("BM", "latin1"); b.writeInt32LE(w, 18); b.writeInt32LE(5, 22); return b; };
  const flat = png(); flat.writeUInt32BE(0, 16);
  const bad = [["a.tga", Buffer.from([1])], ["b.tga", tga(0, 5)], ["c.tga", tga(5, 0)], ["d.tga", Buffer.from("this text is not an image at all")], ["e.png", flat], ["f.bmp", bmp(0)], ["g.bmp", bmp(-5)]];
  for (const [name, bytes] of bad) {
    const path = join(dir, name); writeFileSync(path, bytes);
    for (const kind of ["Image", "Shirt", "Pants", "Tshirt"]) await assert.rejects(inspectFile(path, kind), (e) => e.code === "bad_file", `${name} ${kind}`);
  }
  const good = join(dir, "good.tga"); writeFileSync(good, tga(585, 559));
  assert.deepEqual([(await inspectFile(good, "Shirt")).width, (await inspectFile(good, "Pants")).height], [585, 559]);
  const small = join(dir, "small.tga"); writeFileSync(small, tga(64, 64));
  await assert.rejects(inspectFile(small, "Shirt"), /templates must be 585x559/);
});

test("generate_speech picks the key by universe:write on that universe (Gemini 9)", async () => {
  const { f, seen } = fake([[/generateSpeechAsset$/, () => json({ ok: 1 })]]);
  await cloudAssets({ action: "generate_speech", universeId: 9, text: "Hello" }, { fetch: f });
  assert.equal(seen[0].key, "SECRET-3");
  await assert.rejects(cloudAssets({ action: "generate_speech", universeId: 10, text: "Hello" }, { fetch: f }), (e) => e.code === "no_key" && /universe:write on 10/.test(e.message));
  assert.equal(seen.length, 1);
});

test("a failed chunk cancels the multipart upload and never completes it (Gemini critique 2)", async () => {
  const MB = 1024 * 1024, size = 21 * MB, path = join(dir, "broken.mp4"); writeFileSync(path, Buffer.alloc(size));
  const urls = [0, 1, 2, 3, 4].map((i) => ({ url: `https://upload.example.com/c${i}`, contentStart: i * 5 * MB, contentLength: Math.min(5 * MB, size - i * 5 * MB) }));
  for (const cancel of [200, 500]) {
    const { f, seen } = fake([[/assets:multipartUpload$/, () => json({ operationPath: "operations/mp-2", uploadUrls: urls }), "POST"],
      [/upload\.example\.com\/c1/, () => new Response("", { status: 500 }), "PUT"], [/upload\.example\.com/, () => new Response("", { headers: { etag: "e" } }), "PUT"],
      [/ChunkComplete$/, () => json({}), "POST"], [/:multipartUpload$/, () => json({}, cancel), "DELETE"]]);
    await assert.rejects(cloudAssets({ action: "upload", assetType: "Video", file: path, name: "Clip" }, { fetch: f }), (e) => e.code === "upload_failed" && /Chunk 2/.test(e.message));
    assert.deepEqual(seen.filter((s) => s.method === "DELETE").map((s) => s.url), [`${AP}/assets/v1/operations/mp-2:multipartUpload`]);
    assert.ok(!seen.some((s) => s.url.endsWith("multipartUploadComplete")));
  }
});

test("key upload: one creator only, and no fee is agreed unless expectedFee names it", async () => {
  const path = join(dir, "up.png"); writeFileSync(path, png());
  const { f, seen } = fake([[/./, () => json({ path: "operations/o" })]]);
  const up = (x) => cloudAssets({ action: "upload", assetType: "Image", file: path, name: "L", apiKeyId: "k1", ...x }, { fetch: f });
  await assert.rejects(up({ groupId: 7, userId: 15 }), (e) => e.code === "bad_request");
  assert.equal(seen.length, 0);
  await up({}); await up({ expectedFee: 30 });
  assert.deepEqual(seen.map((s) => s.body.request.creationContext.expectedPrice), [0, 30]);
});

test("creator store: an unreadable current price refuses; dryRun without expectedPrice shows the live one", async () => {
  let price;
  const { f, seen } = fake([[/creator-store-products\/5$/, () => json({ ...(price !== undefined ? { basePrice: price } : {}) }), "GET"], [/./, () => json({}), "PATCH"]]);
  const up = (x) => creatorStore({ action: "update", assetId: 5, priceCents: 999, ...x }, { fetch: f });
  for (price of [undefined, null, {}, { quantity: {} }, { quantity: { significand: "x", exponent: -2 } }, { quantity: { significand: -5, exponent: -2 } }]) {
    for (const x of [{ expectedPrice: 0 }, { dryRun: true }]) await assert.rejects(up(x), (e) => e.code === "price_unknown", JSON.stringify(price));
  }
  price = { currencyCode: "USD", quantity: { significand: 499, exponent: -2 } };
  assert.equal((await up({ dryRun: true })).quote.currentPriceCents, 499);
  await assert.rejects(up({}), (e) => e.code === "bad_request");
  assert.ok(seen.every((s) => s.method === "GET"));
});

test("ids that would change a URL path are refused on the key side", async () => {
  const { f, seen } = fake([]);
  for (const x of ["../x", "..", "a/b", "1?x=1", "%2e%2e", ""]) {
    for (const p of [{ action: "operation", operationId: x }, { action: "get", assetId: x }, { action: "archive", assetId: x }, { action: "rollback", assetId: 5, version: x }, { action: "quotas", userId: x },
      { action: "download", assetId: 5, version: x || "..", savePath: join(dir, "p") }, { action: "generate_speech", universeId: x, text: "t" }]) {
      await assert.rejects(cloudAssets(p, { fetch: f }), (e) => e.code === "bad_request", `${p.action} ${x}`);
    }
    await assert.rejects(creatorStore({ action: "get", assetId: x }, { fetch: f }), (e) => e.code === "bad_request");
  }
  assert.equal(seen.length, 0);
});

test("mcp.mjs: one target per call, and dryRun needs no expected price (GPT 8, 13)", () => {
  // A copy in an empty folder has no bridge: an accepted call answers "not connected", a refused one names the argument.
  const d = mkdtempSync(join(dir, "needs-"));
  for (const n of ["mcp.mjs", "agent.mjs"]) copyFileSync(join("next/src/features/mcp/helper", n), join(d, n));
  for (const n of ["tools", "oc"]) cpSync(join("next/src/features/mcp/helper", n), join(d, n), { recursive: true });
  const img = join(d, "i.png"); writeFileSync(img, (() => { const b = png(); b.writeUInt32BE(585, 16); b.writeUInt32BE(559, 20); return b; })());
  const T = { assetId: 1 }, B = { bundleId: 2 };
  const conflicts = [["roxtra_listing", { action: "delist_permanently", ...T, ...B }], ["roxtra_listing", { action: "get", ...T, ...B }], ["roxtra_creations", { action: "appeal_item", violationId: "v", ...T }],
    ["roxtra_creations", { action: "appeal_status", ...T, ...B, metadataAppealType: 1 }], ["roxtra_upload", { action: "status", jobId: "j", ...T }], ["roxtra_cloud_assets", { action: "audio_metadata", ...T, assetIds: [2] }]];
  const priced = [["roxtra_upload", { action: "upload", assetType: "Shirt", file: img, name: "n" }], ["roxtra_listing", { action: "publish", ...T, price: 5 }], ["roxtra_listing", { action: "restock", ...T, quantity: 1 }],
    ["roxtra_creations", { action: "bundle_create", bundleType: "Body", name: "n", assetIds: [1] }], ["roxtra_badge", { action: "create", universeId: 1, name: "n" }]];
  const bad = [["roxtra_creations", { action: "folder_delete", folderId: "../x" }], ["roxtra_upload", { action: "status", operationId: "a/b" }]];
  const calls = [...conflicts, ...bad, ...priced, ...priced.map(([t, a]) => [t, { ...a, dryRun: true }]), ...priced.map(([t, a]) => [t, { ...a, expectedFee: 1, force: true }])];
  const r = spawnSync(process.execPath, [join(d, "mcp.mjs")], { encoding: "utf8", input: calls.map(([name, args], id) => JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } })).join("\n") + "\n" });
  const text = new Map(r.stdout.trim().split("\n").map((l) => JSON.parse(l)).map((m) => [m.id, JSON.stringify(m.result ?? m.error)]));
  let i = 0;
  for (const [t, a] of conflicts) assert.match(text.get(i++), /takes only one of/, `${t} ${a.action}`);
  for (const [t, a] of bad) assert.match(text.get(i++), /wrong format/, `${t} ${a.action}`);
  for (const [t, a] of priced) assert.match(text.get(i++), /needs expectedFee or dryRun/, `${t} ${a.action}`);
  for (; i < calls.length; i++) assert.doesNotMatch(text.get(i), /needs|not allowed|only one of|wrong format/, JSON.stringify(calls[i]));
});
