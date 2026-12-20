// Part A, create and sell (roxtra_upload, roxtra_listing, roxtra_creations, roxtra_badge, and the cookie actions of
// roxtra_cloud_assets / roxtra_creator_store; their key actions run in node: scripts/oc/create.mjs).
// Every write honours dryRun (returns the exact request, sends nothing). Spends re-read the live fee or price first.
import {
  bad, challengeOf, findJob, floorGuard, getJob, httpError, isObj, posInt, priceGuard, rbxMultipart, rbxRequest, requestError, saveJob, takeFile,
  clampLimit, type Failure, type Job, type RbxInit, type RpcResult, type StagedFile,
} from "./mcpRoblox";
import { readActions } from "./mcpLog";

type Obj = Record<string, unknown>;
type F = typeof fetch;
type Got<T> = { ok: true; data: T } | Failure;

const IC = "https://itemconfiguration.roblox.com/v1", AP = "https://apis.roblox.com", BD = "https://badges.roblox.com/v1";
const DV = "https://develop.roblox.com/v1", CA = "https://catalog.roblox.com/v1", TH = "https://thumbnails.roblox.com/v1";
const DAY = 86_400_000;

readActions("create.upload", ["preflight", "status"]);
readActions("create.listing", ["quote", "get", "restock_quote"]);
readActions("create.creations", ["list", "details", "folders", "folder_items", "prefs_get", "bundle_quote", "bundle_status", "appeal_status", "violations", "appeal_eligibility"]);
readActions("create.badge", ["quota"]);
readActions("create.cloud_assets", ["operation", "get", "download", "dependencies", "deep_copy_status", "quotas", "audio_metadata", "share_get", "package_notes", "packages"]);
readActions("create.creator_store", ["get", "search", "seller_ledger"]);

// Asset type ids (itemconfiguration's AssetType enum).
const ASSET_TYPE: Record<string, number> = {
  Image: 1, Tshirt: 2, Audio: 3, Mesh: 4, Hat: 8, Model: 10, Shirt: 11, Pants: 12, Decal: 13, Face: 18, Animation: 24, Plugin: 38, MeshPart: 40,
  HairAccessory: 41, FaceAccessory: 42, NeckAccessory: 43, ShoulderAccessory: 44, FrontAccessory: 45, BackAccessory: 46, WaistAccessory: 47,
  EmoteAnimation: 61, Video: 62, TshirtAccessory: 64, ShirtAccessory: 65, PantsAccessory: 66, JacketAccessory: 67, SweaterAccessory: 68,
  ShortsAccessory: 69, LeftShoeAccessory: 70, RightShoeAccessory: 71, DressSkirtAccessory: 72, EyebrowAccessory: 76, EyelashAccessory: 77,
};
const UPLOAD_TYPES = ["Shirt", "Pants", "Tshirt", "Image", "Decal", "Audio"];
const BUNDLE_TYPE: Record<string, number> = { Body: 1, DynamicHead: 2, Shoes: 3, AvatarAnimations: 4 };
// Guess (Gemini deep dive): 1 shop + all experiences, 2 experiences only, 3 shop only, 4 shop + listed places.
const SALE_LOCATION: Record<string, number> = { ShopAndAllExperiences: 1, ExperiencesOnly: 2, ShopOnly: 3, ShopAndPlaces: 4 };
const MODERATION: Record<number, string> = { 0: "invalid", 1: "pending", 2: "moderated", 3: "approved", 4: "intervention" };

const ok = (data: unknown): RpcResult => ({ ok: true, data });
const str = (v: unknown, max = 1000) => typeof v === "string" && v.length <= max ? v : undefined;
const robux = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0 ? v as number : null;
const qs = (o: Obj) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)])).toString();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isFail = (v: unknown): v is Failure => isObj(v) && v.ok === false;
const idList = (v: unknown, max = 100) => Array.isArray(v) && v.length && v.length <= max && v.every((x) => posInt(x)) ? v as number[] : null;
function need(p: Obj, k: string): number | Failure { return posInt(p[k]) ?? bad(`${k} must be a positive integer.`); }

/** One Roblox call as an RpcResult. form = multipart fields (rbxMultipart); otherwise init.body is JSON. */
async function send(f: F, url: string, init: RbxInit = {}, form?: Obj): Promise<RpcResult> {
  try {
    const r = form ? await rbxMultipart(url, form, f, init) : await rbxRequest(url, init, f);
    return r.ok ? ok(r.data) : challengeOf(r) ?? httpError(r);
  } catch (e) { return requestError(e); }
}
const get = (f: F, url: string) => send(f, url);
async function getObj(f: F, url: string): Promise<Got<Obj>> {
  const r = await get(f, url);
  return !r.ok ? r : isObj(r.data) ? { ok: true, data: r.data } : { ok: false, code: "bad_response", error: "Roblox did not return the expected object." };
}
/** Files in a dry run: name, size and hash instead of bytes. */
const describe = (form: Obj) => Object.fromEntries(Object.entries(form).filter(([, v]) => v !== undefined).map(([k, v]) =>
  [k, Array.isArray(v) && v[0] instanceof Blob ? { file: v[1], size: v[0].size, ...(v[2] ? { sha256: v[2] } : {}) } : v]));
/** A write, or with dryRun the exact request (twoStepCode never echoed). */
function write(p: Obj, f: F, method: string, url: string, body?: unknown, extra: Obj = {}, form?: Obj): Promise<RpcResult> {
  if (p.dryRun === true) return Promise.resolve(ok({ dryRun: true, method, url, ...(body !== undefined ? { body } : {}), ...(form ? { fields: describe(form) } : {}), ...extra }));
  return send(f, url, { method, body, ...(typeof p.twoStepCode === "string" ? { twoStepCode: p.twoStepCode } : {}) }, form);
}
/** Writes after which Roblox may or may not have acted (timeout, abort, 5xx): never retried blindly. */
const unknownOutcome = (r: Failure) => ["timeout", "aborted", "error"].includes(r.code ?? "") || (r.code === "http_error" && Number((r.details as Obj)?.status) >= 500);
const withJob = (r: Failure, jobId: string): Failure => ({ ...r, details: { ...(isObj(r.details) ? r.details : {}), jobId } });

async function me(f: F): Promise<number | Failure> {
  const r = await getObj(f, "https://users.roblox.com/v1/users/authenticated");
  return !r.ok ? r : posInt(r.data.id) ?? { ok: false, code: "bad_response", error: "Roblox did not return the signed-in user." };
}
async function file(p: Obj): Promise<StagedFile | Failure | null> { return p.file === undefined ? null : takeFile(p.file); }
const fileInfo = (x: StagedFile) => ({ name: x.name, size: x.size, sha256: x.sha256, ...(x.width ? { width: x.width, height: x.height } : {}) });

export async function handleCreateRpc(op: string, p: Record<string, unknown>, fetchImpl: typeof fetch): Promise<RpcResult> {
  if (!isObj(p) || typeof p.action !== "string") return bad("action is required.");
  if (p.twoStepCode !== undefined && (typeof p.twoStepCode !== "string" || !/^\d{6}$/.test(p.twoStepCode))) return bad("twoStepCode must be 6 digits.");
  switch (op) {
    case "create.upload": return upload(p, fetchImpl);
    case "create.listing": return listing(p, fetchImpl);
    case "create.creations": return creations(p, fetchImpl);
    case "create.badge": return badge(p, fetchImpl);
    case "create.cloud_assets": return cloudAssets(p, fetchImpl);
    case "create.creator_store": return creatorStore(p, fetchImpl);
    default: return bad(`Unknown op ${op}.`);
  }
}

// ── roxtra_upload: Creator Hub's own cookie upload (clothing, images, decals, audio) ─────────────────────────────
async function upload(p: Obj, f: F): Promise<RpcResult> {
  if (p.action === "status") return uploadStatus(p, f);
  if (p.action !== "preflight" && p.action !== "upload") return bad("action must be preflight, upload or status.");
  const type = typeof p.assetType === "string" && UPLOAD_TYPES.includes(p.assetType) ? p.assetType : null;
  if (!type) return bad(`assetType must be one of ${UPLOAD_TYPES.join(", ")}.`);
  const G = p.groupId === undefined ? null : posInt(p.groupId);
  if (p.groupId !== undefined && !G) return bad("groupId must be a positive integer.");
  // Take the staged file first, even for a dry run or a refusal, so it never sits in the browser's few staging slots.
  const fl = await file(p);
  if (isFail(fl)) return fl;
  const feeUrl = `${IC}/items/upload-fee?assetType=${ASSET_TYPE[type]}`;

  if (p.action === "preflight") {
    const [manage, access, fee] = await Promise.all([
      G ? get(f, `${DV}/user/groups/canmanagegamesoritems`) : null,
      get(f, `${IC}/collectibles/check-item-upload-access?${qs({ targetType: 0, groupId: G })}`),
      getObj(f, feeUrl),
    ]);
    const rows = manage?.ok ? (Array.isArray(manage.data) ? manage.data : isObj(manage.data) && Array.isArray(manage.data.data) ? manage.data.data : []) : [];
    return ok({
      assetType: type, ...(G ? { groupId: G, canManageGroup: manage?.ok ? rows.some((g) => isObj(g) && g.id === G) : null } : {}),
      uploadAccess: access.ok ? access.data : { error: access.error, code: access.code },
      fee: fee.ok ? { price: fee.data.price, canAfford: fee.data.canAfford, balance: fee.data.balance } : { error: fee.error, code: fee.code },
      ...(fl ? { file: fileInfo(fl) } : {}),
      next: fee.ok ? `roxtra_upload {"action":"upload","assetType":"${type}",${G ? `"groupId":${G},` : ""}"file":"…","name":"…","expectedFee":${fee.data.price}}` : undefined,
    });
  }

  if (!fl) return bad("file is required.");
  const name = str(p.name, 100);
  if (!name) return bad("name is required (at most 100 characters).");
  const description = p.description === undefined ? "" : str(p.description, 1000);
  if (description === undefined) return bad("description is at most 1000 characters.");
  const uid = G ? null : await me(f);
  if (isFail(uid)) return uid;
  const creator = G ? `group:${G}` : `user:${uid}`;
  // Same file, creator and type within a day: return that job instead of paying the fee again.
  const dup = await findJob((j) => j.kind === "upload" && j.fileHash === fl.sha256 && j.creator === creator && j.ids?.assetType === type
    && Date.now() - j.at < DAY && j.state !== "failed");
  if (dup && !(dup.state === "sending" && p.force === true)) {
    return ok({ deduped: true, jobId: dup.id, state: dup.state, ...dup.ids,
      note: dup.state === "sending"
        ? "An identical upload's outcome is unknown (timeout or server error). Check roxtra_creations list first; pass force:true to upload again."
        : "This file was already uploaded to this creator in the last 24 hours. Nothing was spent. Use the status action with this jobId." });
  }
  const fee = await getObj(f, feeUrl);
  if (!fee.ok) return fee;
  const guard = priceGuard(fee.data.price, p.expectedFee, "upload fee");
  if (guard) return guard;
  if (fee.data.canAfford === false) return { ok: false, code: "insufficient_funds", error: `The upload fee is ${fee.data.price} Robux and the balance is ${fee.data.balance}. Nothing was spent.` };
  const url = `${AP}/assets/user-auth/v1/assets`;
  const request = { displayName: name, description, assetType: type, creationContext: { creator: G ? { groupId: G } : { userId: uid }, expectedPrice: fee.data.price } };
  const form = { request, fileContent: [fl.blob, fl.name, fl.sha256] };
  if (p.dryRun === true) return write(p, f, "POST", url, undefined, { quote: { fee: fee.data.price, canAfford: fee.data.canAfford, balance: fee.data.balance } }, form);
  // The job exists before the request, so a timeout still dedupes the retry.
  const job = await saveJob({ kind: "upload", state: "sending", creator, fileHash: fl.sha256, quote: fee.data.price, ids: { assetType: type } });
  const r = await send(f, url, typeof p.twoStepCode === "string" ? { twoStepCode: p.twoStepCode } : {}, { request, fileContent: [fl.blob, fl.name] });
  if (!r.ok) {
    if (!unknownOutcome(r)) await saveJob({ id: job.id, kind: "upload", state: "failed" });
    return withJob(r, job.id);
  }
  const d = isObj(r.data) ? r.data : {};
  const operationId = typeof d.path === "string" ? d.path.split("/").pop() : typeof d.operationId === "string" ? d.operationId : undefined;
  const assetId = isObj(d.response) ? posInt(d.response.assetId) : null;
  await saveJob({ id: job.id, kind: "upload", state: assetId ? "created" : "processing", ids: { assetType: type, ...(operationId ? { operationId } : {}), ...(assetId ? { assetId } : {}) } });
  return ok({ jobId: job.id, operationId, ...(assetId ? { assetId } : {}), feePaid: fee.data.price,
    note: "The fee is not refunded if moderation rejects the item.", next: `roxtra_upload {"action":"status","jobId":"${job.id}","wait":30}` });
}

async function uploadStatus(p: Obj, f: F): Promise<RpcResult> {
  const many = p.assetIds === undefined ? null : idList(p.assetIds);
  if (p.assetIds !== undefined && !many) return bad("assetIds must be 1-100 positive integers.");
  if (many) return send(f, `${IC}/creations/get-asset-details`, { method: "POST", body: { AssetIds: many } });
  let job: Job | null = null;
  if (p.jobId !== undefined) {
    if (typeof p.jobId !== "string" || !(job = await getJob(p.jobId))) return { ok: false, code: "not_found", error: "No job with that jobId (jobs are kept 7 days)." };
  }
  if (job?.state === "sending") return ok({ jobId: job.id, state: "unknown", note: "The upload request got no clear answer. Check roxtra_creations list before uploading again." });
  if (job?.state === "failed") return ok({ jobId: job.id, state: "failed" });
  const opId = typeof job?.ids?.operationId === "string" ? job.ids.operationId : str(p.operationId, 200);
  let A = posInt(job?.ids?.assetId) ?? (p.assetId === undefined ? null : posInt(p.assetId));
  if (!opId && !A) return bad("Give jobId, operationId, assetId or assetIds.");
  if (opId && !/^[\w-]+$/.test(opId)) return bad("operationId has the wrong format.");
  const wait = p.wait === undefined ? 0 : Math.min(45, Math.max(0, Number(p.wait) || 0));
  // Stays well under the bridge's 90 s write stop: at most 45 s of polling, every 5 s.
  const end = Date.now() + wait * 1000;
  let state = "processing", moderation: unknown = null, opError: unknown;
  for (;;) {
    if (!A && opId) {
      const o = await getObj(f, `${AP}/assets/user-auth/v1/operations/${opId}`);
      if (!o.ok) return o;
      if (o.data.done === true && o.data.error) { state = "failed"; opError = o.data.error; break; }
      A = isObj(o.data.response) ? posInt(o.data.response.assetId) : null;
    }
    if (A) {
      const it = await getObj(f, `${IC}/items?itemType=0&itemId=${A}`);
      if (it.ok && isObj(it.data.item)) { moderation = it.data.item.moderationStatus; state = MODERATION[moderation as number] ?? "unknown"; }
      else {
        const a = await getObj(f, `${AP}/assets/user-auth/v1/assets/${A}?readMask=moderationResult`);
        if (!a.ok) return a;
        moderation = isObj(a.data.moderationResult) ? a.data.moderationResult.moderationState : null;
        state = /approved/i.test(String(moderation)) ? "approved" : /rejected/i.test(String(moderation)) ? "moderated" : "pending";
      }
    }
    if ((state !== "processing" && state !== "pending") || Date.now() + 5000 > end) break;
    await sleep(5000);
  }
  if (job) await saveJob({ id: job.id, kind: job.kind, state: state === "failed" ? "failed" : A ? "created" : "processing", ids: { ...job.ids, ...(A ? { assetId: A } : {}) } });
  return ok({ ...(job ? { jobId: job.id } : {}), ...(opId ? { operationId: opId } : {}), ...(A ? { assetId: A } : {}), state, moderationStatus: moderation,
    ...(opError ? { error: opError } : {}), done: !["processing", "pending"].includes(state),
    ...(state === "approved" ? { next: `roxtra_listing {"action":"quote","assetId":${A},"price":…}` } : {}) });
}

// ── roxtra_listing: put an item on sale, reprice, take off sale, restock ──────────────────────────────────────
type Target = { id: number; type: 0 | 1 };
function target(p: Obj): Target | Failure {
  if (p.bundleId !== undefined) { const b = posInt(p.bundleId); return b ? { id: b, type: 1 } : bad("bundleId must be a positive integer."); }
  const a = posInt(p.assetId);
  return a ? { id: a, type: 0 } : bad("assetId (or bundleId) is required.");
}
async function readItem(f: F, t: Target): Promise<{ ok: true; item: Obj; C: string | null } | Failure> {
  const r = await getObj(f, `${IC}/items?itemType=${t.type}&itemId=${t.id}`);
  if (!r.ok) return r;
  const item = isObj(r.data.item) ? r.data.item : null;
  if (!item) return { ok: false, code: "bad_response", error: "Roblox did not return the item." };
  const c = isObj(item.collectibleDetails) ? item.collectibleDetails.collectibleItemId : undefined;
  return { ok: true, item, C: typeof c === "string" && c ? c : null };
}
async function collectible(f: F, t: Target): Promise<{ ok: true; item: Obj; C: string } | Failure> {
  const r = await readItem(f, t);
  if (!r.ok) return r;
  return r.C ? { ok: true, item: r.item, C: encodeURIComponent(r.C) } : { ok: false, code: "not_published", error: "This item has no collectible listing yet. Publish it first." };
}
/** Sale settings shared by quote and publish. */
function config(p: Obj) {
  const limited = p.limited === true, isFree = p.isFree === true;
  if (p.resellable === true && p.resaleForever !== true) return bad("resellable:true is permanent and ends restocking. Pass resaleForever:true to confirm.");
  const loc = p.saleLocation === undefined ? 1 : SALE_LOCATION[String(p.saleLocation)];
  if (!loc) return bad(`saleLocation must be one of ${Object.keys(SALE_LOCATION).join(", ")}.`);
  const places = p.placeIds === undefined ? [] : idList(p.placeIds, 50);
  if (!places) return bad("placeIds must be 1-50 place ids.");
  const quantity = limited ? posInt(p.quantity) : 0;
  if (quantity === null) return bad("A limited item needs quantity.");
  return { publishingType: limited ? 1 : 2, isFree, quantity, quantityLimitPerUser: limited ? robux(p.limitPerUser) ?? 0 : 0,
    resaleRestriction: p.resellable === true ? 1 : 2, optOutFromRegionalPricing: p.regionalPricing === false,
    saleLocationConfiguration: { saleLocationType: loc, places: loc === 2 || loc === 4 ? places : [] } };
}
async function fees(f: F, t: Target, c: Exclude<ReturnType<typeof config>, Failure>) {
  const base = { TargetType: t.type, TargetId: t.id, PublishingType: c.publishingType };
  const [floor, fee] = await Promise.all([
    getObj(f, `${IC}/collectibles/price-floor?${qs(base)}`),
    getObj(f, `${IC}/collectibles/publishing-fees?${qs({ TargetType: t.type, TargetID: t.id, Quantity: c.quantity, SaleLocation: c.saleLocationConfiguration.saleLocationType, ResaleRestriction: c.resaleRestriction, IsFree: c.isFree, PublishingType: c.publishingType })}`),
  ]);
  return { floor, fee };
}

async function listing(p: Obj, f: F): Promise<RpcResult> {
  const a = p.action;
  if (a === "bulk_update") return bulkUpdate(p, f);
  const t = target(p);
  if (isFail(t)) return t;
  const price = p.price === undefined ? undefined : robux(p.price);
  if (price === null) return bad("price must be a whole number of Robux.");
  switch (a) {
    case "quote": {
      const c = config(p);
      if (isFail(c)) return c;
      const base = { TargetType: t.type, TargetId: t.id, PublishingType: c.publishingType };
      const [access, { floor, fee }, regional, rates, reqs] = await Promise.all([
        getObj(f, `${IC}/collectibles/check-item-publish-access?${qs(base)}`), fees(f, t, c),
        price !== undefined ? get(f, `${IC}/collectibles/regional-pricing/preview?${qs({ ...base, MinimumPrice: price, PriceOffset: 0 })}`) : null,
        get(f, `${IC}/collectibles/commission-rates`),
        t.type === 0 ? get(f, `${AP}/marketplace-publishing-requirements-api/v1/requirements?AssetId=${t.id}`) : null,
      ]);
      if (!fee.ok) return fee;
      const floorPrice = floor.ok ? floor.data.priceFloorInRobux : undefined;
      const opt = (r: RpcResult | null) => r === null ? undefined : r.ok ? r.data : { error: r.error, code: r.code };
      return ok({
        target: t, publishAccess: access.ok ? access.data : { error: access.error, code: access.code },
        priceFloor: floorPrice ?? { error: !floor.ok ? floor.error : "missing" },
        publishingFee: fee.data.publishingFeeInRobux, ...(price !== undefined ? { price, belowFloor: Number.isSafeInteger(floorPrice) && price < (floorPrice as number) } : {}),
        regionalPrices: opt(regional), commissionRates: opt(rates), requirements: opt(reqs),
        expectedFee: fee.data.publishingFeeInRobux,
        note: "The publishing fee is an advance, returned through sale rebates. Pass expectedFee to publish.",
      });
    }
    case "publish": {
      const c = config(p);
      if (isFail(c)) return c;
      if (!c.isFree && price === undefined) return bad("price is required (or isFree:true).");
      const G = p.groupId === undefined ? null : posInt(p.groupId);
      if (p.groupId !== undefined && !G) return bad("groupId must be a positive integer.");
      const uid = await me(f);
      if (isFail(uid)) return uid;
      const [it, { floor, fee }] = await Promise.all([readItem(f, t), fees(f, t, c)]);
      if (!it.ok) return it;
      if (!fee.ok) return fee;
      const guard = priceGuard(fee.data.publishingFeeInRobux, p.expectedFee, "publishing fee");
      if (guard) return guard;
      if (!c.isFree) {
        if (!floor.ok) return floor;
        const low = floorGuard(price!, floor.data.priceFloorInRobux);
        if (low) return low;
      }
      const name = p.name === undefined ? str(it.item.name) : str(p.name, 100);
      const description = p.description === undefined ? str(it.item.description) ?? "" : str(p.description, 1000);
      if (!name || description === undefined) return bad("name (at most 100) or description (at most 1000) is invalid.");
      const creator = G ? `group:${G}` : `user:${uid}`;
      // One idempotency token per listing intent: a retry after a timeout reuses it, so Roblox publishes once.
      const prev = await findJob((j) => j.kind === "publish" && j.ids?.target === `${t.type}:${t.id}` && j.state !== "done" && j.state !== "failed");
      const token = prev?.token ?? crypto.randomUUID();
      const body = {
        idempotencyToken: token, targetId: t.id, targetType: t.type, publishingType: c.publishingType,
        ...(G ? { creatorGroupId: G, publisherUserId: uid } : { creatorUserId: uid }),
        agreedPublishingFee: fee.data.publishingFeeInRobux, quantity: c.quantity, quantityLimitPerUser: c.quantityLimitPerUser,
        resaleRestriction: c.resaleRestriction, priceInRobux: c.isFree ? 0 : price, priceOffset: 0, isFree: c.isFree,
        optOutFromRegionalPricing: c.optOutFromRegionalPricing, saleLocationConfiguration: c.saleLocationConfiguration, name, description,
        ...(str(p.onSaleTime, 40) ? { onSaleTime: p.onSaleTime } : {}), ...(str(p.offSaleTime, 40) ? { offSaleTime: p.offSaleTime } : {}),
      };
      const url = `${IC}/collectibles`;
      if (p.dryRun === true) return write(p, f, "POST", url, body, { quote: { publishingFee: fee.data.publishingFeeInRobux, priceFloor: floor.ok ? floor.data.priceFloorInRobux : null } });
      const job = await saveJob({ ...(prev ? { id: prev.id } : {}), kind: "publish", state: "sending", creator, token, quote: fee.data.publishingFeeInRobux, ids: { target: `${t.type}:${t.id}` } });
      const r = await write(p, f, "POST", url, body);
      if (!r.ok) {
        if (!unknownOutcome(r)) await saveJob({ id: job.id, kind: "publish", state: "failed" });
        return withJob(r, job.id);
      }
      const status = isObj(r.data) ? r.data.status : undefined;
      await saveJob({ id: job.id, kind: "publish", state: status === 1 ? "failed" : "done" });
      return ok({ jobId: job.id, status: status === 0 ? "published" : status === 1 ? "failed" : status === 2 ? "in_progress" : status, result: r.data,
        feePaid: fee.data.publishingFeeInRobux, next: `roxtra_listing {"action":"get","${t.type ? "bundleId" : "assetId"}":${t.id},"expectPrice":${body.priceInRobux}}` });
    }
    case "get": {
      const kind = t.type ? "Bundle" : "Asset";
      const [it, cat, thumb] = await Promise.all([
        readItem(f, t), getObj(f, `${CA}/catalog/items/${t.id}/details?itemType=${kind}`),
        get(f, t.type ? `${TH}/bundles/thumbnails?bundleIds=${t.id}&size=420x420&format=Png` : `${TH}/assets?assetIds=${t.id}&size=420x420&format=Png`),
      ]);
      if (!it.ok) return it;
      const i = it.item, row = thumb.ok && isObj(thumb.data) && Array.isArray(thumb.data.data) && isObj(thumb.data.data[0]) ? thumb.data.data[0] : null;
      const expect = p.expectPrice === undefined ? undefined : robux(p.expectPrice);
      return ok({
        target: t, collectibleItemId: it.C, name: i.name, description: i.description, moderationStatus: MODERATION[i.moderationStatus as number] ?? i.moderationStatus,
        saleStatus: i.saleStatus === 0 ? "on_sale" : i.saleStatus === 1 ? "off_sale" : i.saleStatus, price: i.price, scheduledRelease: i.scheduledRelease,
        collectibleDetails: i.collectibleDetails, saleLocation: i.saleLocation,
        catalog: cat.ok ? { price: cat.data.price, priceStatus: cat.data.priceStatus, lowestPrice: cat.data.lowestPrice, offSaleDeadline: cat.data.offSaleDeadline } : { error: cat.error },
        thumbnail: row?.imageUrl ?? null,
        ...(expect !== undefined ? { priceMatches: i.price === expect && (!cat.ok || cat.data.price === undefined || cat.data.price === expect) } : {}),
      });
    }
    case "update": {
      const c = await collectible(f, t);
      if (!c.ok) return c;
      const body: Obj = {};
      if (p.onSale !== undefined) body.saleStatus = p.onSale === true ? 0 : 1;
      if (price !== undefined) { body.priceInRobux = price; body.priceOffset = 0; }
      if (p.isFree !== undefined) body.isFree = p.isFree === true;
      if (p.limitPerUser !== undefined) body.quantityLimitPerUser = robux(p.limitPerUser) ?? 0;
      if (p.resellable !== undefined) {
        if (p.resellable === true && p.resaleForever !== true) return bad("resellable:true is permanent and ends restocking. Pass resaleForever:true to confirm.");
        body.resaleRestriction = p.resellable === true ? 1 : 2;
      }
      if (p.regionalPricing !== undefined) body.optOutFromRegionalPricing = p.regionalPricing === false;
      if (p.saleLocation !== undefined) {
        const loc = SALE_LOCATION[String(p.saleLocation)], places = p.placeIds === undefined ? [] : idList(p.placeIds, 50);
        if (!loc || !places) return bad("saleLocation or placeIds is invalid.");
        body.saleLocationConfiguration = { saleLocationType: loc, places: loc === 2 || loc === 4 ? places : [] };
      }
      for (const k of ["onSaleTime", "offSaleTime"]) if (str(p[k], 40)) body[k] = p[k];
      if (!Object.keys(body).length) return bad("Nothing to change: give onSale, price, isFree, limitPerUser, resellable, regionalPricing, saleLocation, onSaleTime or offSaleTime.");
      // Going on sale or changing the price sells at a price: the chat must know the live one.
      if (p.onSale === true || price !== undefined || p.isFree !== undefined) {
        const guard = priceGuard(c.item.price, p.expectedPrice, "current price");
        if (guard) return guard;
      }
      if (price !== undefined && p.isFree !== true) {
        const fl = await getObj(f, `${IC}/collectibles/price-floor?${qs({ TargetType: t.type, TargetId: t.id, PublishingType: c.item.collectibleItemType === 1 ? 1 : 2 })}`);
        if (!fl.ok) return fl;
        const low = floorGuard(price, fl.data.priceFloorInRobux);
        if (low) return low;
      }
      return write(p, f, "PATCH", `${IC}/collectibles/${c.C}`, body, { current: { price: c.item.price, saleStatus: c.item.saleStatus } });
    }
    case "unschedule": {
      const c = await collectible(f, t);
      return c.ok ? write(p, f, "DELETE", `${IC}/collectibles/${c.C}/sale-schedule`) : c;
    }
    case "rename": {
      const name = p.name === undefined ? undefined : str(p.name, 100), description = p.description === undefined ? undefined : str(p.description, 1000);
      if (name === undefined && description === undefined) return bad("Give name and/or description.");
      let body: Obj = { targetType: t.type, targetId: String(t.id), name, description };
      if (name === undefined || description === undefined) {
        // The endpoint takes both: keep the one not given.
        const it = await readItem(f, t);
        if (!it.ok) return it;
        body = { ...body, name: name ?? it.item.name, description: description ?? it.item.description ?? "" };
      }
      return write(p, f, "PATCH", `${IC}/collectibles/update-item-display-information`, body);
    }
    case "restock_quote": case "restock": {
      const add = posInt(p.quantity);
      if (!add) return bad("quantity (the number of copies to add) is required.");
      const c = await collectible(f, t);
      if (!c.ok) return c;
      const [elig, fee] = await Promise.all([getObj(f, `${IC}/collectibles/${c.C}/restock-eligibility`), getObj(f, `${IC}/collectibles/${c.C}/restocking-fees?AdditionalQuantity=${add}`)]);
      if (!fee.ok) return fee;
      const total = isObj(c.item.collectibleDetails) ? robux(c.item.collectibleDetails.totalQuantity) : null;
      if (a === "restock_quote") return ok({ eligibility: elig.ok ? elig.data : { error: elig.error }, restockingFee: fee.data.restockingFeeInRobux, unitFee: fee.data.unitRestockingFeeInRobux, currentTotal: total, expectedFee: fee.data.restockingFeeInRobux });
      if (elig.ok && elig.data.isEligible === false) return { ok: false, code: "not_eligible", error: "Roblox says this item cannot be restocked now.", details: elig.data };
      const guard = priceGuard(fee.data.restockingFeeInRobux, p.expectedFee, "restocking fee");
      if (guard) return guard;
      if (total === null) return { ok: false, code: "bad_response", error: "Could not read the item's current total quantity. Nothing was spent." };
      return write(p, f, "POST", `${IC}/collectibles/${c.C}/restock`, { newTotalQuantity: total + add, agreedRestockingFee: fee.data.restockingFeeInRobux });
    }
    case "delist_permanently":
      return write(p, f, "POST", `${IC}/delist-item?TargetType=${t.type}&TargetId=${t.id}`, undefined, { warning: "Permanent: the item can never be sold again." });
    default: return bad("Unknown listing action.");
  }
}

async function bulkUpdate(p: Obj, f: F): Promise<RpcResult> {
  const types = Array.isArray(p.assetTypes) && p.assetTypes.length ? p.assetTypes.map((x) => ASSET_TYPE[String(x)]) : null;
  if (!types || types.some((x) => !x)) return bad(`assetTypes must list asset type names (${Object.keys(ASSET_TYPE).slice(0, 12).join(", ")}, …).`);
  if (!isObj(p.payload) || !Object.keys(p.payload).length) return bad("payload (the fields to set on every item) is required.");
  const G = p.groupId === undefined ? undefined : posInt(p.groupId);
  if (G === null) return bad("groupId must be a positive integer.");
  // A bulk price has no single live value to compare: the chat confirms the exact price it sets instead.
  if ("priceInRobux" in p.payload && p.payload.priceInRobux !== p.expectedPrice) return bad("payload sets priceInRobux: pass the same number as expectedPrice to confirm it.");
  const key = JSON.stringify({ G, types, payload: p.payload });
  const prev = await findJob((j) => j.kind === "bulk" && j.fileHash === key && j.state !== "done" && Date.now() - j.at < DAY);
  const token = prev?.token ?? crypto.randomUUID();
  const body = { idempotencyKey: token, ...(G ? { groupId: G } : {}), updateTargets: { assetType: types }, updatePayload: p.payload };
  if (p.dryRun === true) return write(p, f, "PATCH", `${IC}/collectibles/bulk-update`, body);
  const job = await saveJob({ ...(prev ? { id: prev.id } : {}), kind: "bulk", state: "sending", fileHash: key, token });
  const r = await write(p, f, "PATCH", `${IC}/collectibles/bulk-update`, body);
  if (r.ok || !unknownOutcome(r)) await saveJob({ id: job.id, kind: "bulk", state: r.ok ? "done" : "failed" });
  return r;
}

// ── roxtra_creations: browse and organise created items, bundles, appeals ─────────────────────────────────────
async function creations(p: Obj, f: F): Promise<RpcResult> {
  const G = p.groupId === undefined ? undefined : posInt(p.groupId);
  if (G === null) return bad("groupId must be a positive integer.");
  const cursor = p.cursor === undefined ? undefined : str(p.cursor, 2000);
  const folder = p.folderId === undefined ? undefined : str(p.folderId, 100);
  if (folder !== undefined && !/^[\w-]+$/.test(folder)) return bad("folderId has the wrong format.");
  const needFolder = () => folder ? null : bad("folderId is required.");
  const items = () => {
    const ids = idList(p.assetIds);
    return ids ? { items: ids.map((id) => ({ id: String(id), itemType: "Asset" })) } : null;
  };
  switch (p.action) {
    case "list": {
      const limit = clampLimit(p.limit, 50, 100);
      if (p.assetType === undefined) return get(f, `${IC}/items/by-creator?${qs({ groupId: G, cursor, limit })}`);
      const type = ASSET_TYPE[String(p.assetType)];
      if (!type) return bad("assetType is not a known asset type name.");
      return get(f, `${IC}/creations/get-assets?${qs({ assetType: type, groupId: G, isArchived: p.archived === true ? true : undefined, limit, cursor })}`);
    }
    case "details": {
      const ids = idList(p.assetIds);
      return ids ? send(f, `${IC}/creations/get-asset-details`, { method: "POST", body: { AssetIds: ids } }) : bad("assetIds must be 1-100 asset ids.");
    }
    case "folders": return get(f, `${IC}/folders?${qs({ groupId: G })}`);
    case "folder_create": {
      const name = str(p.name, 100);
      return name ? write(p, f, "POST", `${IC}/folders`, { name, ...(folder ? { parentFolderId: folder } : {}), ...(G ? { groupId: G } : {}) }) : bad("name is required.");
    }
    case "folder_rename": { const name = str(p.name, 100); return needFolder() ?? (name ? write(p, f, "PATCH", `${IC}/folders/${folder}`, { name }) : bad("name is required.")); }
    case "folder_delete": return needFolder() ?? write(p, f, "DELETE", `${IC}/folders/${folder}`);
    case "folder_items": return needFolder() ?? get(f, `${IC}/folders/${folder}/items?${qs({ limit: clampLimit(p.limit, 50, 100), cursor })}`);
    case "folder_add": case "folder_remove": {
      const body = items();
      return needFolder() ?? (body ? write(p, f, p.action === "folder_add" ? "POST" : "DELETE", `${IC}/folders/${folder}/items`, body) : bad("assetIds must be 1-100 asset ids."));
    }
    case "prefs_get": return get(f, `${IC}/preferences/publishing?${qs({ groupId: G })}`);
    case "prefs_set": {
      const cur = await getObj(f, `${IC}/preferences/publishing?${qs({ groupId: G })}`);
      const exists = cur.ok && Object.keys(cur.data).length > 0;
      const price = p.price === undefined ? undefined : robux(p.price);
      if (price === null) return bad("price must be a whole number of Robux.");
      if (price !== undefined && exists && cur.data.priceInRobux !== undefined) {
        const guard = priceGuard(cur.data.priceInRobux, p.expectedPrice, "current default price");
        if (guard) return guard;
      }
      const loc = p.saleLocation === undefined ? undefined : SALE_LOCATION[String(p.saleLocation)];
      if (loc === undefined && p.saleLocation !== undefined) return bad("saleLocation is invalid.");
      const uid = G ? null : await me(f);
      if (isFail(uid)) return uid;
      const body = { ...(G ? { creatorGroupId: G } : { creatorUserId: uid }), ...(price !== undefined ? { priceInRobux: price, priceOffset: 0 } : {}),
        ...(loc ? { saleLocationType: loc } : {}), ...(typeof p.isFree === "boolean" ? { isFree: p.isFree } : {}),
        ...(typeof p.regionalPricing === "boolean" ? { enableRegionalPricing: p.regionalPricing } : {}),
        ...(typeof p.autoPublish === "boolean" ? { autoPublishEnabled: p.autoPublish } : {}), ...(p.limited === true ? { publishingType: 1 } : {}) };
      return write(p, f, exists ? "PATCH" : "POST", `${IC}/preferences/publishing`, body);
    }
    case "prefs_clear": return write(p, f, "DELETE", `${IC}/preferences/publishing?${qs({ groupId: G })}`);
    case "bundle_quote": case "bundle_create": return bundle(p, f, G);
    case "bundle_status": {
      const id = str(p.creationStatusId, 100);
      return id && /^[\w-]+$/.test(id) ? get(f, `${IC}/bundles/status/${id}`) : bad("creationStatusId is required.");
    }
    case "appeal_status": case "appeal_metadata": {
      const t = target(p);
      if (isFail(t)) return t;
      const appealType = posInt(p.metadataAppealType) ?? (p.metadataAppealType === 0 ? 0 : null);
      if (appealType === null) return bad("metadataAppealType (a number from Creator Hub) is required.");
      return p.action === "appeal_status"
        ? get(f, `${IC}/content-metadata/appeal-status?${qs({ TargetType: t.type, TargetId: t.id, AppealType: appealType })}`)
        : write(p, f, "POST", `${IC}/content-metadata/appeal`, { targetType: t.type, targetId: t.id, appealType });
    }
    case "violations": case "appeal_eligibility": case "appeal_item": return violations(p, f, cursor);
    default: return bad("Unknown creations action.");
  }
}

async function bundle(p: Obj, f: F, G: number | undefined): Promise<RpcResult> {
  const type = typeof p.bundleType === "string" ? BUNDLE_TYPE[p.bundleType] : undefined;
  if (!type) return bad(`bundleType must be one of ${Object.keys(BUNDLE_TYPE).join(", ")}.`);
  const name = str(p.name, 100), description = str(p.description ?? "", 1000), ids = idList(p.assetIds, 50);
  if (!name || description === undefined || !ids) return bad("name, assetIds (1-50) and a description under 1000 characters are required.");
  const fee = await getObj(f, `${IC}/items/upload-fee?bundleType=${type}`);
  if (!fee.ok) return fee;
  const ctx = { bundleName: name, bundleDescription: description, bundleType: p.bundleType, ...(G ? { groupId: G } : {}),
    ...(isObj(p.assetQuantities) ? { assetQuantities: p.assetQuantities } : {}) };
  if (p.action === "bundle_quote") {
    const c = await send(f, `${IC}/bundles/create-context`, { method: "POST", body: ctx });
    return ok({ creationFee: fee.data.price, canAfford: fee.data.canAfford, balance: fee.data.balance, context: c.ok ? c.data : { error: c.error, code: c.code }, expectedFee: fee.data.price });
  }
  const guard = priceGuard(fee.data.price, p.expectedFee, "bundle creation fee");
  if (guard) return guard;
  const key = `${p.bundleType}:${[...ids].sort((x, y) => x - y).join(",")}`, creator = G ? `group:${G}` : "user";
  const prev = await findJob((j) => j.kind === "bundle" && j.fileHash === key && j.creator === creator && j.state !== "failed" && Date.now() - j.at < DAY);
  if (prev?.ids?.creationStatusId) return ok({ deduped: true, jobId: prev.id, ...prev.ids, note: "This bundle was already created. Nothing was spent." });
  const body = (operationId: unknown) => ({ bundleType: p.bundleType, name, description, assetIds: ids, operationId, agreedCreationFee: fee.data.price });
  if (p.dryRun === true) return write(p, f, "POST", `${IC}/bundles`, body("<from POST /v1/bundles/create-context>"), { first: { method: "POST", url: `${IC}/bundles/create-context`, body: ctx }, quote: { creationFee: fee.data.price } });
  // The context's operationId is the idempotency key: a retry reuses it.
  let operationId = prev?.token;
  if (!operationId) {
    const c = await send(f, `${IC}/bundles/create-context`, { method: "POST", body: ctx });
    if (!c.ok) return c;
    operationId = isObj(c.data) && typeof c.data.operationId === "string" ? c.data.operationId : undefined;
    if (!operationId) return { ok: false, code: "bad_response", error: "Roblox did not return a bundle operationId. Nothing was spent." };
  }
  const job = await saveJob({ ...(prev ? { id: prev.id } : {}), kind: "bundle", state: "sending", creator, fileHash: key, token: operationId, quote: fee.data.price });
  const r = await write(p, f, "POST", `${IC}/bundles`, body(operationId));
  if (!r.ok) {
    if (!unknownOutcome(r)) await saveJob({ id: job.id, kind: "bundle", state: "failed" });
    return withJob(r, job.id);
  }
  const creationStatusId = isObj(r.data) ? r.data.creationStatusId : undefined;
  await saveJob({ id: job.id, kind: "bundle", state: "created", ids: { creationStatusId } });
  return ok({ jobId: job.id, creationStatusId, feePaid: fee.data.price, next: `roxtra_creations {"action":"bundle_status","creationStatusId":"${creationStatusId}"}` });
}

// Rejected items (violations) and their appeals: moderation-appeal-service, as Roblox's Violations & Appeals page calls it.
// Source: that page's client code plus read-only live GETs (all 200). The appeal POST itself was never captured live.
const MAS = `${AP}/moderation-appeal-service`;
async function violations(p: Obj, f: F, cursor: string | undefined): Promise<RpcResult> {
  const uid = await me(f);
  if (isFail(uid)) return uid;
  const A = p.assetId === undefined ? null : posInt(p.assetId);
  if (p.assetId !== undefined && !A) return bad("assetId must be a positive integer.");
  const vid = p.violationId === undefined ? null : str(p.violationId, 100);
  if (p.violationId !== undefined && !(vid && /^[\w-]+$/.test(vid))) return bad("violationId has the wrong format.");
  const page = (token?: string) => getObj(f, `${MAS}/v1/users/${uid}/violations?${qs({ page_size: clampLimit(p.limit, 50, 100), page_token: token })}`);
  const ofAsset = (v: unknown) => isObj(v) && isObj(v.content) && String(v.content.asset_id) === String(A);
  if (p.action === "violations") {
    const r = await page(cursor);
    if (!r.ok) return r;
    const rows = Array.isArray(r.data.violations) ? r.data.violations : [];
    return ok({ violations: A ? rows.filter(ofAsset) : rows, nextCursor: r.data.next_page_token || null });
  }
  // Find the violation: by id, or the newest one for assetId (up to 5 pages).
  let v: Obj | null = null;
  if (vid) {
    const r = await getObj(f, `${MAS}/v2/users/${uid}/violations/${vid}`);
    if (!r.ok) return r;
    v = isObj(r.data.violation) ? r.data.violation : r.data;
  } else if (A) {
    let token: string | undefined;
    for (let i = 0; i < 5 && !v; i++) {
      const r = await page(token);
      if (!r.ok) return r;
      v = (Array.isArray(r.data.violations) ? r.data.violations : []).find(ofAsset) ?? null;
      token = typeof r.data.next_page_token === "string" && r.data.next_page_token ? r.data.next_page_token : undefined;
      if (!token) break;
    }
    if (!v) return { ok: false, code: "not_found", error: `No violation found for asset ${A}. List them with the violations action.` };
  } else return bad("Give violationId or assetId.");
  const id = str(v.uid, 100) ?? (typeof v.name === "string" ? v.name.split("/").pop() : undefined);
  if (!id || !/^[\w-]+$/.test(id)) return { ok: false, code: "bad_response", error: "Roblox did not return the violation id." };
  if (p.action === "appeal_eligibility") return get(f, `${MAS}/v2/users/${uid}/violations/${id}/appeal-eligibility`);
  const appealType = p.appealType === undefined ? "appeal" : p.appealType;
  if (appealType !== "appeal" && appealType !== "fixed") return bad('appealType must be "appeal" or "fixed".');
  const allowed = Array.isArray(v.allowed_appeal_types) ? v.allowed_appeal_types : null;
  if (allowed && !allowed.includes(appealType)) return { ok: false, code: "not_eligible", error: `This violation takes appeal types ${allowed.join(", ") || "none"}, not ${appealType}.`, details: { violationId: id, state: v.state } };
  if (typeof v.remaining_appeal_attempts === "number" && v.remaining_appeal_attempts <= 0) return { ok: false, code: "not_eligible", error: "No appeal attempts are left for this violation.", details: { violationId: id, state: v.state } };
  const message = p.message === undefined ? "" : str(p.message, 1000);
  if (message === undefined) return bad("message is at most 1000 characters.");
  const body = { appeal: { violation: `users/${uid}/violations/${id}`, message, appeal_type: appealType, ...(p.optOutOfMessages === true ? { communication_opt_out: true } : {}) } };
  const r = await write(p, f, "POST", `${MAS}/v2/users/${uid}/appeals`, body, { violation: { id, state: v.state, content: v.content, remainingAttempts: v.remaining_appeal_attempts } });
  if (!r.ok && r.code === "http_error" && (r.details as Obj)?.status === 403) return { ok: false, code: "not_eligible", error: "Roblox refused the appeal (403): this violation cannot be appealed now.", details: r.details };
  return r;
}

// ── roxtra_badge ──────────────────────────────────────────────────────────────────────────────────────────────
// Badges cost 100 Robux once the universe's free daily quota is used (creator-docs production/publishing/badges.md).
const BADGE_FEE = 100;
async function badge(p: Obj, f: F): Promise<RpcResult> {
  const fl = await file(p);
  if (isFail(fl)) return fl;
  switch (p.action) {
    case "quota": {
      const U = need(p, "universeId");
      if (isFail(U)) return U;
      const r = await get(f, `${BD}/universes/${U}/free-badges-quota`);
      return r.ok ? ok({ freeBadgesLeft: r.data, createFee: Number(r.data) > 0 ? 0 : BADGE_FEE }) : r;
    }
    case "create": {
      const U = need(p, "universeId");
      if (isFail(U)) return U;
      const name = str(p.name, 50), description = str(p.description ?? "", 1000);
      if (!name || description === undefined) return bad("name (at most 50 characters) is required; description at most 1000.");
      const q = await get(f, `${BD}/universes/${U}/free-badges-quota`);
      if (!q.ok) return q;
      const cost = Number.isSafeInteger(q.data) ? ((q.data as number) > 0 ? 0 : BADGE_FEE) : null;
      const guard = priceGuard(cost, p.expectedFee, "badge fee");
      if (guard) return guard;
      // Roblox does not charge twice for the same idempotencyKey; keep it in a job so a retry reuses it.
      const key = `${U}:${name}:${fl?.sha256 ?? ""}`;
      const prev = await findJob((j) => j.kind === "badge" && j.fileHash === key && j.state !== "done" && j.state !== "failed" && Date.now() - j.at < DAY);
      const token = prev?.token ?? crypto.randomUUID();
      const form = { name, description, paymentSourceType: p.paymentSource === "Group" ? 2 : 1, expectedCost: cost, isActive: p.enabled !== false,
        idempotencyKey: token, ...(fl ? { files: [fl.blob, fl.name] } : {}) };
      const url = `${BD}/universes/${U}/badges`;
      if (p.dryRun === true) return write(p, f, "POST", url, undefined, { quote: { badgeFee: cost } }, { ...form, ...(fl ? { files: [fl.blob, fl.name, fl.sha256] } : {}) });
      const job = await saveJob({ ...(prev ? { id: prev.id } : {}), kind: "badge", state: "sending", fileHash: key, token, quote: cost });
      const r = await write(p, f, "POST", url, undefined, {}, form);
      if (r.ok || !unknownOutcome(r)) await saveJob({ id: job.id, kind: "badge", state: r.ok ? "done" : "failed" });
      return r.ok ? ok({ ...(isObj(r.data) ? r.data : { data: r.data }), feePaid: cost }) : withJob(r, job.id);
    }
    case "update": {
      const B = need(p, "badgeId");
      if (isFail(B)) return B;
      const body = { ...(str(p.name, 50) ? { name: p.name } : {}), ...(typeof p.description === "string" ? { description: str(p.description, 1000) } : {}), ...(typeof p.enabled === "boolean" ? { enabled: p.enabled } : {}) };
      return Object.keys(body).length ? write(p, f, "PATCH", `${BD}/badges/${B}`, body) : bad("Give name, description or enabled.");
    }
    case "icon": {
      const B = need(p, "badgeId");
      if (isFail(B)) return B;
      if (!fl) return bad("file (the icon image) is required.");
      return write(p, f, "POST", `${BD}/badges/${B}/icon`, undefined, {}, p.dryRun === true ? { Files: [fl.blob, fl.name, fl.sha256] } : { Files: [fl.blob, fl.name] });
    }
    case "reorder": {
      const U = need(p, "universeId");
      if (isFail(U)) return U;
      const ids = idList(p.badgeIds);
      if (!ids) return bad("badgeIds (the badges in their new order) is required.");
      const auth = await get(f, `${BD}/universes/${U}/badges/is-authorized-to-reorder`);
      if (!auth.ok) return auth;
      if (auth.data === false || (isObj(auth.data) && auth.data.isAuthorized === false)) return { ok: false, code: "forbidden", error: "This account cannot reorder this universe's badges." };
      const upper = posInt(p.upperBound), lower = posInt(p.lowerBound);
      return write(p, f, "PATCH", `${BD}/universes/${U}/badges`, { orderingBins: [{ ...(upper ? { UpperBound: upper } : {}), Ids: ids, ...(lower ? { LowerBound: lower } : {}) }] });
    }
    case "delete_owned": {
      const B = need(p, "badgeId");
      return isFail(B) ? B : write(p, f, "DELETE", `${BD}/user/badges/${B}`, undefined, { warning: "Removes the badge from this account's own inventory." });
    }
    default: return bad("Unknown badge action.");
  }
}

// ── roxtra_cloud_assets, cookie actions (the key actions run in node) ─────────────────────────────────────────
const SUBJECT: Record<string, string> = { User: "User", Group: "Group", Universe: "Universe" };
async function cloudAssets(p: Obj, f: F): Promise<RpcResult> {
  const A = posInt(p.assetId);
  const needA = () => A ? null : bad("assetId is required.");
  const source = () => ({ sourceAssetId: A, ...(posInt(p.version) ? { sourceAssetVersionNumber: p.version } : {}) });
  switch (p.action) {
    case "dependencies":
      return needA() ?? send(f, `${AP}/creator-asset-tooling-api/v1/dependencies`, { method: "POST", body: { sourceAssetIdentifier: source(), pageSize: clampLimit(p.limit, 50, 100), ...(str(p.cursor, 2000) ? { pageToken: p.cursor } : {}) } });
    case "deep_copy":
      return needA() ?? write(p, f, "POST", `${AP}/creator-asset-tooling-api/v1/deep-copy`, { sourceAssetIdentifier: source(), ...(str(p.name, 100) ? { destinationAssetName: p.name } : {}) });
    case "deep_copy_status":
      return needA() ?? send(f, `${AP}/creator-asset-tooling-api/v1/status`, { method: "POST", body: { operationType: "DeepCopy", sourceAssetIdentifier: source(), ...(str(p.operationId, 200) ? { operationId: p.operationId } : {}) } });
    case "audio_metadata": {
      const ids = idList(p.assetIds) ?? (A ? [A] : null);
      return ids ? get(f, `${AP}/asset-metadata-retrieval-service/v1/audio/metadata?assetIds=${ids.join(",")}`) : bad("assetIds is required.");
    }
    case "share_get": return needA() ?? get(f, `${AP}/asset-permissions-api/v1/assets/${A}/permissions`);
    case "share_grant": case "share_revoke": {
      const subjectType = SUBJECT[String(p.subjectType)], subjectId = posInt(p.subjectId), action = p.permission === "Edit" ? "Edit" : "Use";
      if (!subjectType || !subjectId) return bad("subjectType (User, Group or Universe) and subjectId are required.");
      const ids = idList(p.assetIds, 50) ?? (A ? [A] : null);
      if (!ids) return bad("assetId or assetIds is required.");
      if (p.action === "share_grant") {
        return write(p, f, "PATCH", `${AP}/asset-permissions-api/v1/assets/permissions`,
          { subjectType, subjectId: String(subjectId), action, requests: ids.map((assetId) => ({ assetId, grantToDependencies: p.withDependencies === true })) });
      }
      if (ids.length > 1) return bad("share_revoke takes one assetId.");
      return write(p, f, "DELETE", `${AP}/asset-permissions-api/v1/assets/${ids[0]}/permissions`, { requests: [{ subjectType, subjectId: String(subjectId), action }] });
    }
    case "package_notes": return needA() ?? get(f, `${AP}/packages-api/v1/packages/assets/${A}/versions/notes${posInt(p.version) ? `?versionNumbers=${p.version}` : ""}`);
    case "set_package_note": {
      const v = posInt(p.version), message = str(p.message, 1000);
      return needA() ?? (v && message ? write(p, f, "POST", `${AP}/packages-api/v1/packages/version-note/${A}/versions/${v}`, { message }) : bad("version and message are required."));
    }
    case "packages": {
      const U = need(p, "universeId");
      return isFail(U) ? U : get(f, `${AP}/packages-api/v1/universes/${U}/packages?${qs({ limit: clampLimit(p.limit, 50, 100), cursor: str(p.cursor, 2000) })}`);
    }
    default: return bad("This roxtra_cloud_assets action runs with an Open Cloud key, not in the browser.");
  }
}

// ── roxtra_creator_store, cookie actions ──────────────────────────────────────────────────────────────────────
const SEARCH_CATEGORY = ["Model", "Plugin", "Audio", "Decal", "MeshPart", "Video", "FontFamily"];
async function creatorStore(p: Obj, f: F): Promise<RpcResult> {
  switch (p.action) {
    case "search": {
      const cat = p.category === undefined ? "Model" : String(p.category);
      if (!SEARCH_CATEGORY.includes(cat)) return bad(`category must be one of ${SEARCH_CATEGORY.join(", ")}.`);
      return get(f, `${AP}/toolbox-service/v2/assets:search?${qs({ searchCategoryType: cat, query: str(p.query, 200), maxPageSize: clampLimit(p.limit, 30, 100), pageToken: str(p.cursor, 2000),
        userId: posInt(p.userId) ?? undefined, groupId: posInt(p.groupId) ?? undefined })}`);
    }
    case "seller_ledger": {
      const what = p.ledger === undefined ? "balance" : String(p.ledger);
      if (!["balance", "payments", "payouts"].includes(what)) return bad("ledger must be balance, payments or payouts.");
      return get(f, `${AP}/marketplace-fiat-service/v1/seller/${what}${what === "balance" ? "" : `?${qs({ "pageInfo.pageSize": clampLimit(p.limit, 25, 100), "pageInfo.cursor": str(p.cursor, 2000) })}`}`);
    }
    default: return bad("This roxtra_creator_store action runs with an Open Cloud key, not in the browser.");
  }
}
