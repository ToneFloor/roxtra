// Open Cloud key actions of roxtra_cloud_assets and roxtra_creator_store (node side; the cookie actions go to the
// worker op through ctx.bridge). Keys are picked from the saved keys file and never returned, logged or echoed.
import { closeSync, createReadStream, createWriteStream, existsSync, mkdirSync, openAsBlob, openSync, readSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { inspectFile } from "./file.mjs";
import { KEYS_FILE, OcError, ocRequest, pickKey } from "./request.mjs";

const MB = 1024 * 1024, SINGLE_MAX = 20 * MB, CHUNK = 5 * MB;
const ASSET_COOKIE = new Set(["dependencies", "deep_copy", "deep_copy_status", "audio_metadata", "share_get", "share_grant", "share_revoke", "package_notes", "set_package_note", "packages"]);
const REPLACEMENT = { exts: ["fbx"], max: SINGLE_MAX }; // Roblox replaces the content of FBX models only.
const STORE_COOKIE = new Set(["search", "seller_ledger"]);
const UPLOAD_TYPES = ["Decal", "Image", "Audio", "Model", "Animation", "Video", "Mesh"];
const STORE_TYPES = ["Model", "Plugin", "Audio", "Decal", "MeshPart", "Video", "FontFamily"];

const fail = (code, message, details) => { throw new OcError(code, message, details); };
const need = (args, k) => Number.isSafeInteger(args[k]) && args[k] > 0 ? args[k] : fail("bad_request", `${k} is required.`);
const opId = (s) => typeof s === "string" && /^[\w-]+$/.test(s) ? s : fail("bad_request", "operationId has the wrong format.");
const key = (args, scope, op) => pickKey({ apiKeyId: args.apiKeyId, groupId: args.groupId, scope, op });
/** A key write, or with dryRun the exact request (the key is named by id only). */
const write = (args, k, f, opts, extra = {}) => args.dryRun === true
  ? { dryRun: true, method: opts.method, url: `https://apis.roblox.com${opts.path}`, ...(opts.query ? { query: opts.query } : {}), ...(opts.body !== undefined ? { body: opts.body } : {}), apiKeyId: k.id, ...extra }
  : ocRequest(k, opts, f).then((r) => r.data);
const httpsUrl = (u) => { try { const x = new URL(u); return x.protocol === "https:" ? x.toString() : null; } catch { return null; } };

/** roxtra_cloud_assets run(): key actions here, cookie actions through the bridge. */
export async function cloudAssets(args, ctx = {}) {
  if (ASSET_COOKIE.has(args.action)) return ctx.bridge("create.cloud_assets", args);
  const f = ctx.fetch ?? fetch;
  switch (args.action) {
    case "upload": return upload(args, f);
    case "operation": {
      const k = key(args, "asset", "read");
      return (await ocRequest(k, { path: `/assets/v1/operations/${opId(args.operationId)}`, scope: "asset", op: "read" }, f)).data;
    }
    case "get": {
      const A = need(args, "assetId"), k = key(args, "asset", "read");
      const readMask = args.readMask ?? "assetId,assetType,displayName,description,creationContext,moderationResult,revisionId,revisionCreateTime,state";
      return (await ocRequest(k, { path: `/assets/v1/assets/${A}`, query: { readMask }, scope: "asset", op: "read" }, f)).data;
    }
    case "update": {
      const A = need(args, "assetId"), k = key(args, "asset", "write");
      const mask = [args.name !== undefined && "displayName", args.description !== undefined && "description"].filter(Boolean);
      if (!mask.length && args.file === undefined) fail("bad_request", "Give name, description or file (content replacement, FBX models).");
      const request = { assetId: String(A), ...(args.name !== undefined ? { displayName: args.name } : {}), ...(args.description !== undefined ? { description: args.description } : {}) };
      const info = args.file === undefined ? null : await inspectFile(args.file, REPLACEMENT);
      const query = mask.length ? { updateMask: mask.join(",") } : undefined;
      if (args.dryRun === true) return write(args, k, f, { method: "PATCH", path: `/assets/v1/assets/${A}`, query, body: { request, ...(info ? { fileContent: { file: info.name, size: info.size, sha256: info.sha256 } } : {}) } });
      const form = new FormData();
      form.append("request", JSON.stringify(request));
      if (info) form.append("fileContent", await openAsBlob(info.path, { type: info.mime }), info.name);
      return (await ocRequest(k, { method: "PATCH", path: `/assets/v1/assets/${A}`, query, form, timeoutMs: 300_000, scope: "asset", op: "write" }, f)).data;
    }
    case "rollback": {
      const A = need(args, "assetId"), v = need(args, "version"), k = key(args, "asset", "write");
      return write(args, k, f, { method: "POST", path: `/assets/v1/assets/${A}/versions:rollback`, body: { assetVersion: `assets/${A}/versions/${v}` }, scope: "asset", op: "write" });
    }
    case "archive": case "restore": {
      const A = need(args, "assetId"), k = key(args, "asset", "write");
      return write(args, k, f, { method: "POST", path: `/assets/v1/assets/${A}:${args.action}`, scope: "asset", op: "write" });
    }
    case "download": return download(args, f);
    case "quotas": {
      const k = key(args, "asset", "read"), uid = args.userId ?? (k.creatorType === "User" ? Number(k.creatorId) : undefined);
      if (!Number.isSafeInteger(uid) || uid <= 0) fail("bad_request", "userId is required (the key does not name its user).");
      return (await ocRequest(k, { path: `/cloud/v2/users/${uid}/asset-quotas`, query: { maxPageSize: args.limit, pageToken: args.cursor }, scope: "asset", op: "read" }, f)).data;
    }
    case "generate_speech": {
      const U = need(args, "universeId"), k = pickKey({ apiKeyId: args.apiKeyId, groupId: args.groupId, scope: "universe", op: "write", target: U });
      if (typeof args.text !== "string" || !args.text) fail("bad_request", "text is required.");
      return write(args, k, f, { method: "POST", path: `/cloud/v2/universes/${U}:generateSpeechAsset`, body: { text: args.text, ...(args.speechStyle ? { speechStyle: args.speechStyle } : {}) }, scope: "universe", op: "write", target: U });
    }
    default: fail("bad_request", `Unknown roxtra_cloud_assets action ${args.action}.`);
  }
}

/** The worker's spend() rule for key uploads that cost Robux: a mark next to the keys file is made before sending and removed only by a
 *  clear answer. While it is there, the same file to the same creator is refused (also from another chat) unless force:true. */
async function paidOnce(target, args, send) {
  const dir = join(dirname(KEYS_FILE), "open-uploads"), mark = join(dir, `${createHash("sha256").update(target).digest("hex")}.json`), open = existsSync(mark);
  const unknown = () => fail("unknown_outcome", "Roblox gave no clear answer, so this paid upload may already have gone through. Check first: the creator's items (roxtra_creations list) and the Robux balance. Until then the same call is refused. Only if the item is not there, repeat it with force:true: sending it twice can charge twice.");
  mkdirSync(dir, { recursive: true });
  try { writeFileSync(mark, JSON.stringify({ target, at: new Date().toISOString() }), { flag: args.force === true ? "w" : "wx" }); }
  catch (e) { if (e?.code === "EEXIST") unknown(); throw e; }
  let r;
  try { r = await send(); }
  catch (e) {
    const status = e?.details?.status, clear = e instanceof OcError && !["timeout", "network"].includes(e.code) && !(status >= 500 || status === 408);
    if (!clear) unknown();
    if (!open) rmSync(mark, { force: true }); // a refused resend says nothing about the first try
    throw e;
  }
  if (!r?.path && !r?.operationId) unknown();
  rmSync(mark, { force: true });
  return r;
}

async function upload(args, f) {
  const type = UPLOAD_TYPES.includes(args.assetType) ? args.assetType : fail("bad_request", `assetType must be one of ${UPLOAD_TYPES.join(", ")}.`);
  if (typeof args.name !== "string" || !args.name) fail("bad_request", "name is required.");
  if (args.groupId !== undefined && args.userId !== undefined) fail("bad_request", "Give only one of groupId, userId: the creator of the asset.");
  const info = await inspectFile(args.file, type);
  const k = key(args, "asset", "write");
  const uid = args.userId ?? (k.creatorType === "User" ? Number(k.creatorId) : undefined);
  const creator = args.groupId ? { groupId: String(args.groupId) } : Number.isSafeInteger(uid) && uid > 0 ? { userId: String(uid) } : fail("bad_request", "Pass userId (or groupId): the key does not name its user.");
  // Roblox refuses the upload itself if the real fee differs from expectedPrice; there is no fee read for key uploads.
  // Without expectedFee the agreed fee is 0, so a fee nobody confirmed is never paid.
  const request = { assetType: type, displayName: args.name, description: args.description ?? "", creationContext: { creator, expectedPrice: args.expectedFee ?? 0 } };
  const big = info.size > SINGLE_MAX;
  if (args.dryRun === true) {
    return { dryRun: true, method: "POST", url: `https://apis.roblox.com/assets/v1/assets${big ? ":multipartUpload" : ""}`, apiKeyId: k.id,
      body: { request, fileContent: { file: info.name, size: info.size, sha256: info.sha256 } }, ...(big ? { chunks: Math.ceil(info.size / CHUNK) } : {}), warnings: info.warnings };
  }
  const send = async () => {
    if (big) return multipart(k, request, info, f);
    const form = new FormData();
    form.append("request", JSON.stringify(request));
    form.append("fileContent", await openAsBlob(info.path, { type: info.mime }), info.name);
    return (await ocRequest(k, { method: "POST", path: "/assets/v1/assets", form, timeoutMs: 300_000, scope: "asset", op: "write" }, f)).data;
  };
  const op = args.expectedFee > 0 ? await paidOnce(`${type}:${JSON.stringify(creator)}:${info.sha256}`, args, send) : await send();
  const id = typeof op?.path === "string" ? op.path.split("/").pop() : op?.operationId;
  return { operationId: id, operation: op, warnings: info.warnings, next: `roxtra_cloud_assets {"action":"operation","operationId":"${id}","apiKeyId":"${k.id}"}` };
}

// Files over 20 MB (video up to 3.75 GB): start, PUT 5 MiB chunks to the returned URLs, confirm each ETag, complete.
// The file is read one chunk at a time, never whole. shortcut: chunks go one by one in one call; resume after a crash is not built.
async function multipart(k, asset, info, f) {
  const md5 = await new Promise((ok, no) => { const h = createHash("md5"); createReadStream(info.path).on("data", (c) => h.update(c)).on("error", no).on("end", () => ok(h.digest("hex"))); });
  const chunkPlan = Array.from({ length: Math.ceil(info.size / CHUNK) }, (_, i) => Math.min(CHUNK, info.size - i * CHUNK));
  const start = (await ocRequest(k, { method: "POST", path: "/assets/v1/assets:multipartUpload", body: { asset, file: { contentType: info.mime, filesize: info.size, md5Checksum: md5, chunkPlan } }, scope: "asset", op: "write" }, f)).data;
  const id = typeof start?.operationPath === "string" ? start.operationPath.split("/").pop() : "";
  const urls = Array.isArray(start?.uploadUrls) ? start.uploadUrls : [];
  if (!id || !urls.length) fail("bad_response", "Roblox did not return the upload URLs.");
  const fd = openSync(info.path, "r");
  try {
    for (const [i, u] of urls.entries()) {
      const at = Number(u?.contentStart ?? i * CHUNK), len = Number(u?.contentLength ?? chunkPlan[i]), url = httpsUrl(u?.url);
      if (!url || !(len > 0)) fail("bad_response", `Roblox sent a bad URL for chunk ${i + 1}.`);
      const buf = Buffer.alloc(len);
      if (readSync(fd, buf, 0, len, at) !== len) fail("bad_file", "The file changed while uploading.");
      // The chunk URL is pre-signed storage: no API key goes to it.
      const res = await f(url, { method: "PUT", body: buf, signal: AbortSignal.timeout(300_000) });
      const eTag = res.headers.get("etag")?.replaceAll(/['"]/g, "");
      if (!res.ok || !eTag) fail("upload_failed", `Chunk ${i + 1} failed (${res.status}).`);
      await ocRequest(k, { method: "POST", path: `/assets/v1/operations/${id}:multipartUploadChunkComplete`, body: { chunkNum: i + 1, eTag }, scope: "asset", op: "write" }, f);
    }
  } catch (e) {
    await ocRequest(k, { method: "DELETE", path: `/assets/v1/operations/${id}:multipartUpload`, scope: "asset", op: "write" }, f).catch(() => undefined);
    throw e;
  } finally { closeSync(fd); }
  return (await ocRequest(k, { method: "POST", path: `/assets/v1/operations/${id}:multipartUploadComplete`, scope: "asset", op: "write", timeoutMs: 120_000 }, f)).data;
}

/** Saves an asset's bytes to savePath (streamed, written to a temp file first). Returns the path, never the bytes.
 *  An existing file is kept unless overwrite:true. */
async function download(args, f) {
  const A = need(args, "assetId");
  if (typeof args.savePath !== "string" || !args.savePath) fail("bad_request", "savePath (a local file path) is required.");
  const k = key(args, "legacy-asset", "manage");
  const out = resolve(args.savePath), taken = () => args.overwrite !== true && existsSync(out);
  const path = `/asset-delivery-api/v1/assetId/${A}${args.version ? `/version/${need(args, "version")}` : ""}`;
  if (args.dryRun === true) return { dryRun: true, method: "GET", url: `https://apis.roblox.com${path}`, apiKeyId: k.id, savePath: out, exists: existsSync(out), overwrite: args.overwrite === true };
  const refuse = () => fail("file_exists", `${out} already exists and was not changed. Pick another savePath, or pass overwrite:true to replace it.`);
  if (taken()) refuse();
  const meta = (await ocRequest(k, { path, scope: "legacy-asset", op: "manage" }, f)).data;
  const url = httpsUrl(meta?.location);
  if (!url) fail("bad_response", "Roblox did not return a download location.");
  const res = await f(url, { signal: AbortSignal.timeout(600_000) });
  if (!res.ok || !res.body) fail("http_error", `The download answered ${res.status}.`);
  const tmp = `${out}.${randomUUID()}.part`;
  mkdirSync(dirname(out), { recursive: true });
  try { await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp)); if (taken()) refuse(); renameSync(tmp, out); }
  catch (e) { rmSync(tmp, { force: true }); throw e; }
  return { assetId: A, savedTo: out, bytes: statSync(out).size };
}

// ── roxtra_creator_store ──
const money = (cents) => ({ currencyCode: "USD", quantity: { significand: cents, exponent: -2 } });
/** Cents from a Money value, or null when it cannot be read (never 0 for a missing price). */
const centsOf = (m) => {
  const { significand: s, exponent: e = 0 } = m?.quantity ?? {}, cents = Math.round(Number(s ?? NaN) * 10 ** (Number(e) + 2));
  return Number.isSafeInteger(cents) && cents >= 0 ? cents : null;
};

/** roxtra_creator_store run(): key actions here, cookie actions through the bridge. */
export async function creatorStore(args, ctx = {}) {
  if (STORE_COOKIE.has(args.action)) return ctx.bridge("create.creator_store", args);
  const f = ctx.fetch ?? fetch;
  const A = need(args, "assetId"), path = `/cloud/v2/creator-store-products/${A}`;
  const read = async () => (await ocRequest(key(args, "creator-store-product", "read"), { path, scope: "creator-store-product", op: "read" }, f)).data;
  switch (args.action) {
    case "get": return read();
    case "publish": {
      const type = STORE_TYPES.includes(args.assetType) ? args.assetType : fail("bad_request", `assetType must be one of ${STORE_TYPES.join(", ")}.`);
      const cents = args.priceCents ?? 0;
      // Roblox: POST only for a product never listed before; a listed one is changed with update.
      const prev = await read().catch((e) => e?.details?.status === 404 ? null : Promise.reject(e));
      if (prev) fail("already_listed", `Asset ${A} is already a Creator Store product (price ${centsOf(prev.basePrice) ?? "unknown"} cents). Use the update action.`);
      const k = key(args, "creator-store-product", "write");
      const body = { [`${type[0].toLowerCase()}${type.slice(1)}AssetId`]: String(A), basePrice: money(cents), published: args.published !== false };
      return write(args, k, f, { method: "POST", path: "/cloud/v2/creator-store-products", body, scope: "creator-store-product", op: "write" });
    }
    case "update": {
      const mask = [args.priceCents !== undefined && "basePrice", args.published !== undefined && "published"].filter(Boolean);
      if (!mask.length) fail("bad_request", "Give priceCents and/or published.");
      let live;
      if (args.priceCents !== undefined) {
        // Price change: the chat must know the live price (in cents) it is replacing.
        live = centsOf((await read()).basePrice);
        if (live === null) fail("price_unknown", "Could not read the product's current price. Nothing was changed.");
        const quoting = args.dryRun === true && args.expectedPrice === undefined;
        if (!quoting && !Number.isSafeInteger(args.expectedPrice)) fail("bad_request", "Pass expectedPrice: the product's current price in cents (read it with get).");
        if (!quoting && live !== args.expectedPrice) fail("price_changed", `The live price is ${live} cents, not the expected ${args.expectedPrice}. Nothing was changed.`, { live, expected: args.expectedPrice });
      }
      const k = key(args, "creator-store-product", "write");
      const body = { ...(args.priceCents !== undefined ? { basePrice: money(args.priceCents) } : {}), ...(args.published !== undefined ? { published: args.published } : {}) };
      return write(args, k, f, { method: "PATCH", path, query: { updateMask: mask.join(",") }, body, scope: "creator-store-product", op: "write" },
        live === undefined ? {} : { quote: { currentPriceCents: live } });
    }
    default: fail("bad_request", `Unknown roxtra_creator_store action ${args.action}.`);
  }
}
