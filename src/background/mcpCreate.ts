// Part A, create and sell (roxtra_upload, roxtra_listing, roxtra_creations, roxtra_badge, and the cookie actions of
// roxtra_cloud_assets / roxtra_creator_store; their key actions run in node: scripts/oc/create.mjs).
// Every write honours dryRun (returns the exact request, sends nothing). Spends re-read the live fee or price first.
import {
  bad, byStatus, challengeOf, findJob, floorGuard, getJob, httpError, isObj, onlyOne, pathId, posInt, priceGuard, priorSpend, rbxMultipart, rbxRequest,
  requestError, robux, saveJob, spend, takeFile, clampLimit, type Failure, type Job, type RbxInit, type RbxResponse, type RpcResult, type Spend, type StagedFile, type Verdict,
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
const qs = (o: Obj) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)])).toString();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isFail = (v: unknown): v is Failure => isObj(v) && v.ok === false;
const idList = (v: unknown, max = 100) => Array.isArray(v) && v.length && v.length <= max && v.every((x) => posInt(x)) ? v.map((x) => posInt(x)!) : null;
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
  return send(f, url, { method, body, ...code(p) }, form);
}
const code = (p: Obj) => typeof p.twoStepCode === "string" ? { twoStepCode: p.twoStepCode } : {};
/** Verdict of a spend whose success must carry proof: a 2xx answer without it is unknown, not done. */
const proven = (has: (d: Obj) => unknown) => (r: RbxResponse): Verdict => r.ok && !(isObj(r.data) && has(r.data)) ? "unknown" : byStatus(r);
/** A quote needs a readable live price. */
const unreadable = (live: unknown, what: string) => priceGuard(live, undefined, what, true);

async function me(f: F): Promise<number | Failure> {
  const r = await getObj(f, "https://users.roblox.com/v1/users/authenticated");
  return !r.ok ? r : posInt(r.data.id) ?? { ok: false, code: "bad_response", error: "Roblox did not return the signed-in user." };
}
async function file(p: Obj): Promise<StagedFile | Failure | null> { return p.file === undefined ? null : takeFile(p.file); }
const fileInfo = (x: StagedFile) => ({ name: x.name, size: x.size, sha256: x.sha256, ...(x.width ? { width: x.width, height: x.height } : {}) });

export async function handleCreateRpc(op: string, p: Record<string, unknown>, fetchImpl: typeof fetch): Promise<RpcResult> {
  // Take the staged file first, even for a dry run or a refusal, so it never sits in the browser's few staging slots.
  const fl = isObj(p) ? await file(p) : null;
  if (isFail(fl)) return fl;
  if (!isObj(p) || typeof p.action !== "string") return bad("action is required.");
  if (p.twoStepCode !== undefined && (typeof p.twoStepCode !== "string" || !/^\d{6}$/.test(p.twoStepCode))) return bad("twoStepCode must be 6 digits.");
  switch (op) {
    case "create.upload": return upload(p, fetchImpl, fl);
    case "create.listing": return listing(p, fetchImpl);
    case "create.creations": return creations(p, fetchImpl);
    case "create.badge": return badge(p, fetchImpl, fl);
    case "create.cloud_assets": return cloudAssets(p, fetchImpl);
    case "create.creator_store": return creatorStore(p, fetchImpl);
    default: return bad(`Unknown op ${op}.`);
  }
}

// ── roxtra_upload: Creator Hub's own cookie upload (clothing, images, decals, audio) ─────────────────────────────
/** Clothing has an upload fee and needs ID verification. Creator Hub's upload page sends expectedPrice 0 for the rest, and Roblox has no fee to read for them. */
const CLOTHING = ["Shirt", "Pants", "Tshirt"];
const uploadFee = async (f: F, type: string) => CLOTHING.includes(type) ? getObj(f, `${IC}/items/upload-fee?assetType=${ASSET_TYPE[type]}`) : { ok: true as const, data: { price: 0 } as Obj };
const NO_ID = "Roblox requires government ID verification to upload clothing (create.roblox.com/docs/marketplace/marketplace-policy), and this account does not have it.";
/** Creator Hub's own account check; null when it cannot be read. */
async function idVerified(f: F): Promise<boolean | null> {
  const uid = await me(f);
  if (isFail(uid)) return null;
  const r = await getObj(f, `${AP}/core-content/v1/creator-eligibility/${uid}`);
  return r.ok && Array.isArray(r.data.creatorEligibility) ? r.data.creatorEligibility.includes("IdVerified") : null;
}
async function upload(p: Obj, f: F, fl: StagedFile | null): Promise<RpcResult> {
  if (p.action === "status") return uploadStatus(p, f);
  if (p.action !== "preflight" && p.action !== "upload") return bad("action must be preflight, upload or status.");
  const type = typeof p.assetType === "string" && UPLOAD_TYPES.includes(p.assetType) ? p.assetType : null;
  if (!type) return bad(`assetType must be one of ${UPLOAD_TYPES.join(", ")}.`);
  const G = p.groupId === undefined ? null : posInt(p.groupId);
  if (p.groupId !== undefined && !G) return bad("groupId must be a positive integer.");

  if (p.action === "preflight") {
    const [manage, id, fee] = await Promise.all([
      G ? get(f, `${DV}/user/groups/canmanagegamesoritems`) : null,
      CLOTHING.includes(type) ? idVerified(f) : undefined,
      uploadFee(f, type),
    ]);
    const noFee = fee.ok ? unreadable(fee.data.price, "upload fee") : fee;
    const rows = manage?.ok ? (Array.isArray(manage.data) ? manage.data : isObj(manage.data) && Array.isArray(manage.data.data) ? manage.data.data : []) : [];
    return ok({
      assetType: type, ...(G ? { groupId: G, canManageGroup: manage?.ok ? rows.some((g) => isObj(g) && g.id === G) : null } : {}),
      ...(id === undefined ? {} : { idVerified: id }), ...(id === false ? { blocked: `${NO_ID} An upload would be refused.` } : {}),
      fee: fee.ok && !noFee ? { price: fee.data.price, canAfford: fee.data.canAfford, balance: fee.data.balance } : { error: noFee?.error, code: noFee?.code },
      ...(fl ? { file: fileInfo(fl) } : {}),
      next: fee.ok && !noFee && id !== false ? `roxtra_upload {"action":"upload","assetType":"${type}",${G ? `"groupId":${G},` : ""}"file":"…","name":"…","expectedFee":${fee.data.price}}` : undefined,
    });
  }

  if (!fl) return bad("file is required.");
  const name = str(p.name, 100);
  if (!name) return bad("name is required (at most 100 characters).");
  const description = p.description === undefined ? "" : str(p.description, 1000);
  if (description === undefined) return bad("description is at most 1000 characters.");
  const uid = await me(f);
  if (isFail(uid)) return uid;
  const s: Spend = { uid, kind: "upload", target: `${type}:${G ? `group:${G}` : `user:${uid}`}:${fl.sha256}`,
    check: `roxtra_creations {"action":"list","assetType":"${type}"${G ? `,"groupId":${G}` : ""}} (is the item there?) and the Robux balance.` };
  const prior = await priorSpend(s, p);
  if (prior) return prior;
  // Same file, creator and type within a day: return that finished job instead of paying the fee again.
  const dup = await findJob((j) => j.kind === "upload" && j.ids?.target === s.target && Date.now() - j.at < DAY && ["done", "processing", "created"].includes(j.state));
  if (dup) return ok({ deduped: true, jobId: dup.id, state: dup.state, ...dup.ids,
    note: "This file was already uploaded to this creator in the last 24 hours. Nothing was spent. Use the status action with this jobId." });
  if (CLOTHING.includes(type) && await idVerified(f) === false) return { ok: false, code: "id_verification_required", error: `${NO_ID} Nothing was sent or spent.` };
  const fee = await uploadFee(f, type);
  if (!fee.ok) return fee;
  const guard = priceGuard(fee.data.price, p.expectedFee, "upload fee", p.dryRun);
  if (guard) return guard;
  if (fee.data.canAfford === false) return { ok: false, code: "insufficient_funds", error: `The upload fee is ${fee.data.price} Robux and the balance is ${fee.data.balance}. Nothing was spent.` };
  const url = `${AP}/assets/user-auth/v1/assets`;
  const request = { displayName: name, description, assetType: type, creationContext: { creator: G ? { groupId: G } : { userId: uid }, expectedPrice: fee.data.price } };
  const form = { request, fileContent: [fl.blob, fl.name, fl.sha256] };
  if (p.dryRun === true) return write(p, f, "POST", url, undefined, { quote: { fee: fee.data.price, canAfford: fee.data.canAfford, balance: fee.data.balance } }, form);
  const opOf = (d: Obj) => pathId(typeof d.path === "string" ? d.path.split("/").pop() : d.operationId) ?? undefined;
  const assetOf = (d: Obj) => isObj(d.response) ? posInt(d.response.assetId) : null;
  const x = await spend({ ...s, quote: fee.data.price, ids: { assetType: type } }, p,
    () => rbxMultipart(url, { request, fileContent: [fl.blob, fl.name] }, f, code(p)), proven((d) => opOf(d) || assetOf(d)));
  if (!x.ok) return x;
  const d = x.r.data as Obj, operationId = opOf(d), assetId = assetOf(d);
  await saveJob({ id: x.jobId, kind: "upload", state: assetId ? "created" : "processing", ids: { target: s.target, assetType: type, ...(operationId ? { operationId } : {}), ...(assetId ? { assetId } : {}) } });
  return ok({ jobId: x.jobId, operationId, ...(assetId ? { assetId, feePaid: fee.data.price } : { agreedFee: fee.data.price }),
    note: assetId ? "The fee is not refunded if moderation rejects the item." : "Roblox took the file but has not finished: it can still refuse it. The status action says whether the item exists and the fee was paid.", next: `roxtra_upload {"action":"status","jobId":"${x.jobId}","wait":30}` });
}

async function uploadStatus(p: Obj, f: F): Promise<RpcResult> {
  const clash = onlyOne(p, "jobId", "operationId", "assetId", "assetIds");
  if (clash) return clash;
  const many = p.assetIds === undefined ? null : idList(p.assetIds);
  if (p.assetIds !== undefined && !many) return bad("assetIds must be 1-100 positive integers.");
  if (many) return send(f, `${IC}/creations/get-asset-details`, { method: "POST", body: { AssetIds: many } });
  let job: Job | null = null;
  if (p.jobId !== undefined) {
    if (typeof p.jobId !== "string" || !(job = await getJob(p.jobId)) || job.kind !== "upload") return { ok: false, code: "not_found", error: "No upload job with that jobId (jobs are kept 7 days)." };
  }
  if (job?.state === "sending" || job?.state === "unknown") return ok({ jobId: job.id, state: "unknown", note: "The upload request got no clear answer, so the fee may be paid. Check roxtra_creations list and the Robux balance. Only if the item is not there, upload again with force:true." });
  if (job?.state === "failed") return ok({ jobId: job.id, state: "failed" });
  const opId = pathId(job ? job.ids?.operationId : p.operationId);
  if (p.operationId !== undefined && !opId) return bad("operationId has the wrong format.");
  let A = posInt(job?.ids?.assetId) ?? (p.assetId === undefined ? null : posInt(p.assetId));
  if (!opId && !A) return bad("Give jobId, operationId, assetId or assetIds.");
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
    ...(A && job ? { feePaid: job.quote } : {}),
    ...(opError ? { error: opError, note: "Roblox refused the upload, so there is no item. It should charge nothing for that: check the balance with roxtra_wallet before another try." } : {}), done: !["processing", "pending"].includes(state),
    ...(state === "approved" ? { next: `roxtra_listing {"action":"quote","assetId":${A},"price":…}` } : {}) });
}

// ── roxtra_listing: put an item on sale, reprice, take off sale, restock ──────────────────────────────────────
type Target = { id: number; type: 0 | 1 };
function target(p: Obj): Target | Failure {
  const clash = onlyOne(p, "assetId", "bundleId");
  if (clash) return clash;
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
      const noFee = unreadable(fee.data.publishingFeeInRobux, "publishing fee");
      if (noFee) return noFee;
      const floorPrice = floor.ok ? robux(floor.data.priceFloorInRobux) : null;
      const opt = (r: RpcResult | null) => r === null ? undefined : r.ok ? r.data : { error: r.error, code: r.code };
      return ok({
        target: t, publishAccess: access.ok ? access.data : { error: access.error, code: access.code },
        priceFloor: floorPrice ?? { error: !floor.ok ? floor.error : "Could not read the price floor." },
        publishingFee: fee.data.publishingFeeInRobux, ...(price !== undefined ? { price, belowFloor: floorPrice === null ? null : price < floorPrice } : {}),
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
      const s: Spend = { uid, kind: "publish", target: `${t.type}:${t.id}`,
        check: `roxtra_listing {"action":"get","${t.type ? "bundleId" : "assetId"}":${t.id}} (a collectibleItemId or saleStatus on_sale means it went through) and the Robux balance.` };
      // A listing that was not there before the earlier try proves that try went through.
      const prior = await priorSpend(s, p, async (job) => {
        const now = await readItem(f, t);
        return now.ok && ((now.C && now.C !== job.ids?.C) || (now.item.saleStatus === 0 && job.ids?.onSale !== true))
          ? { status: "published", collectibleItemId: now.C, price: now.item.price } : null;
      });
      if (prior) return prior;
      const [it, { floor, fee }] = await Promise.all([readItem(f, t), fees(f, t, c)]);
      if (!it.ok) return it;
      if (!fee.ok) return fee;
      const guard = priceGuard(fee.data.publishingFeeInRobux, p.expectedFee, "publishing fee", p.dryRun);
      if (guard) return guard;
      if (!c.isFree) {
        if (!floor.ok) return floor;
        const low = floorGuard(price!, floor.data.priceFloorInRobux);
        if (low) return low;
      }
      const name = p.name === undefined ? str(it.item.name) : str(p.name, 100);
      const description = p.description === undefined ? str(it.item.description) ?? "" : str(p.description, 1000);
      if (!name || description === undefined) return bad("name (at most 100) or description (at most 1000) is invalid.");
      const body = {
        targetId: t.id, targetType: t.type, publishingType: c.publishingType,
        ...(G ? { creatorGroupId: G, publisherUserId: uid } : { creatorUserId: uid }),
        agreedPublishingFee: fee.data.publishingFeeInRobux, quantity: c.quantity, quantityLimitPerUser: c.quantityLimitPerUser,
        resaleRestriction: c.resaleRestriction, priceInRobux: c.isFree ? 0 : price, priceOffset: 0, isFree: c.isFree,
        optOutFromRegionalPricing: c.optOutFromRegionalPricing, saleLocationConfiguration: c.saleLocationConfiguration, name, description,
        ...(str(p.onSaleTime, 40) ? { onSaleTime: p.onSaleTime } : {}), ...(str(p.offSaleTime, 40) ? { offSaleTime: p.offSaleTime } : {}),
      };
      const url = `${IC}/collectibles`;
      if (p.dryRun === true) return write(p, f, "POST", url, { idempotencyToken: "<set when sent>", ...body }, { quote: { publishingFee: fee.data.publishingFeeInRobux, priceFloor: floor.ok ? floor.data.priceFloorInRobux : null } });
      // 200 with status 0 = published, 1 = failed, 2 = in progress. Anything else says nothing.
      const x = await spend({ ...s, quote: fee.data.publishingFeeInRobux, ids: { C: it.C, onSale: it.item.saleStatus === 0 } }, p,
        (token) => rbxRequest(url, { method: "POST", body: { idempotencyToken: token, ...body }, ...code(p) }, f), (r) => {
          const status = isObj(r.data) ? r.data.status : undefined;
          return !r.ok ? byStatus(r) : status === 0 ? "done" : status === 2 ? "pending"
            : status === 1 ? { ok: false, code: "publish_failed", error: "Roblox reported that publishing failed.", details: { result: r.data } } : "unknown";
        });
      if (!x.ok) return x;
      const next = `roxtra_listing {"action":"get","${t.type ? "bundleId" : "assetId"}":${t.id},"expectPrice":${body.priceInRobux}}`;
      return ok(x.pending
        ? { jobId: x.jobId, status: "in_progress", result: x.r.data, note: "Roblox is still publishing. Do not publish again: check with get.", next }
        : { jobId: x.jobId, status: "published", result: x.r.data, feePaid: fee.data.publishingFeeInRobux, next });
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
        const guard = priceGuard(c.item.price, p.expectedPrice, "current price", p.dryRun);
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
      const totalOf = (item: Obj) => isObj(item.collectibleDetails) ? robux(item.collectibleDetails.totalQuantity) : null;
      let s: Spend | null = null, open = null as Job | null;
      if (a === "restock") {
        const uid = await me(f);
        if (isFail(uid)) return uid;
        s = { uid, kind: "restock", target: `${t.type}:${t.id}`,
          check: `roxtra_listing {"action":"get","${t.type ? "bundleId" : "assetId"}":${t.id}} (collectibleDetails.totalQuantity) and the Robux balance.` };
        // A restock sets an absolute total: a live total at or above it proves the earlier one went through.
        const prior = await priorSpend(s, p, async (job) => {
          open = job;
          const now = await readItem(f, t), live = now.ok ? totalOf(now.item) : null, to = robux(job.ids?.to);
          return live !== null && to !== null && live >= to
            ? { newTotalQuantity: to, currentTotal: live, note: `The earlier restock to ${to} copies went through. Nothing new was sent. Call again to add more.` } : null;
        });
        if (prior) return prior;
      }
      const c = await collectible(f, t);
      if (!c.ok) return c;
      const total = totalOf(c.item);
      // Never add a second increment on top of an open one: force resends the same total, and only from the same start.
      if (open) {
        const from = robux(open.ids?.from), to = robux(open.ids?.to);
        if (from === null || to === null || total !== from) return { ok: false, code: "unknown_outcome", error: `The copies on sale changed since the open restock to ${to ?? "an unknown total"}. Nothing was sent. Finish that restock on Creator Hub, then call again.`, details: { jobId: open.id, from, to, currentTotal: total } };
        if (add !== to - from) return bad(`The open restock adds ${to - from} copies (total ${to}). Force can only repeat that one: pass quantity:${to - from}.`);
      }
      const [elig, fee] = await Promise.all([getObj(f, `${IC}/collectibles/${c.C}/restock-eligibility`), getObj(f, `${IC}/collectibles/${c.C}/restocking-fees?AdditionalQuantity=${add}`)]);
      if (!fee.ok) return fee;
      const noFee = unreadable(fee.data.restockingFeeInRobux, "restocking fee");
      if (noFee) return noFee;
      if (!s) return ok({ eligibility: elig.ok ? elig.data : { error: elig.error }, restockingFee: fee.data.restockingFeeInRobux, unitFee: fee.data.unitRestockingFeeInRobux, currentTotal: total, expectedFee: fee.data.restockingFeeInRobux });
      if (elig.ok && elig.data.isEligible === false) return { ok: false, code: "not_eligible", error: "Roblox says this item cannot be restocked now.", details: elig.data };
      const guard = priceGuard(fee.data.restockingFeeInRobux, p.expectedFee, "restocking fee", p.dryRun);
      if (guard) return guard;
      if (total === null) return { ok: false, code: "bad_response", error: "Could not read the item's current total quantity. Nothing was spent." };
      const url = `${IC}/collectibles/${c.C}/restock`, body = { newTotalQuantity: total + add, agreedRestockingFee: fee.data.restockingFeeInRobux };
      if (p.dryRun === true) return write(p, f, "POST", url, body, { quote: { restockingFee: fee.data.restockingFeeInRobux, currentTotal: total } });
      const x = await spend({ ...s, quote: fee.data.restockingFeeInRobux, ids: { from: total, to: total + add } }, p, () => rbxRequest(url, { method: "POST", body, ...code(p) }, f));
      if (!x.ok) return x;
      const now = await collectible(f, t), have = now.ok ? totalOf(now.item) : null;
      return ok({ jobId: x.jobId, ...(have === total + add ? { newTotalQuantity: have, feePaid: fee.data.restockingFeeInRobux }
        : { agreedTotal: total + add, agreedFee: fee.data.restockingFeeInRobux, note: "Roblox accepted the restock, but the new total does not show yet. Check it with the get action." }), result: x.r.data });
    }
    case "delist_permanently":
      return write(p, f, "POST", `${IC}/delist-item?TargetType=${t.type}&TargetId=${t.id}`, undefined, { warning: "Permanent: the item can never be sold again." });
    default: return bad("Unknown listing action.");
  }
}

/** Every field of a payload, nested ones too (Roblox reads the names without regard to case). */
const fieldsOf = (v: unknown): [string, unknown][] => Array.isArray(v) ? v.flatMap(fieldsOf)
  : isObj(v) ? Object.entries(v).flatMap(([k, x]): [string, unknown][] => [[k, x], ...fieldsOf(x)]) : [];
/** JSON text that does not depend on the order of the keys. */
const stable = (v: unknown) => JSON.stringify(v, (_, x) => isObj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)) : x);
async function bulkUpdate(p: Obj, f: F): Promise<RpcResult> {
  const types = Array.isArray(p.assetTypes) && p.assetTypes.length ? p.assetTypes.map((x) => ASSET_TYPE[String(x)]) : null;
  if (!types || types.some((x) => !x)) return bad(`assetTypes must list asset type names (${Object.keys(ASSET_TYPE).slice(0, 12).join(", ")}, …).`);
  if (!isObj(p.payload) || !Object.keys(p.payload).length) return bad("payload (the fields to set on every item) is required.");
  const G = p.groupId === undefined ? undefined : posInt(p.groupId);
  if (G === null) return bad("groupId must be a positive integer.");
  const fields = fieldsOf(p.payload);
  if (p.resaleForever !== true && fields.some(([k, v]) => /resal|resell/i.test(k) && v !== 2 && v !== false)) {
    return bad("payload turns on resale, which is permanent and ends restocking on every item. Pass resaleForever:true to confirm (resaleRestriction 2 = no resale).");
  }
  // A bulk price has no single live value to compare: the chat confirms the exact price it sets instead.
  const prices = fields.filter(([k]) => k.toLowerCase() === "priceinrobux").map(([, v]) => v);
  if (prices.some((v) => robux(v) === null)) return bad("payload.priceInRobux must be a whole number of Robux.");
  if (prices.some((v) => v !== p.expectedPrice) && !(p.dryRun === true && p.expectedPrice === undefined)) return bad("payload sets priceInRobux: pass the same number as expectedPrice to confirm it.");
  const uid = await me(f);
  if (isFail(uid)) return uid;
  const s: Spend = { uid, kind: "bulk", target: `${G ? `group:${G}` : "own"}:${[...new Set(types)].sort((x, y) => x - y).join(",")}`,
    check: `roxtra_creations {"action":"list"${G ? `,"groupId":${G}` : ""}} and roxtra_listing get on a few of the items (did the fields change?).` };
  let open = null as Job | null;
  const prior = await priorSpend(s, p, async (job) => { open = job; return null; });
  if (prior) return prior;
  const url = `${IC}/collectibles/bulk-update`, body = { ...(G ? { groupId: G } : {}), updateTargets: { assetType: types }, updatePayload: p.payload };
  if (p.dryRun === true) return write(p, f, "PATCH", url, { idempotencyKey: "<set when sent>", ...body });
  // The key belongs to one payload: a forced call with other fields gets a new key, or Roblox could take it for the old one.
  const payload = stable(p.payload), key = open?.ids?.payload === payload ? open.ids.key : crypto.randomUUID();
  const x = await spend({ ...s, ids: { payload, key } }, p, () => rbxRequest(url, { method: "PATCH", body: { idempotencyKey: key, ...body }, ...code(p) }, f));
  return x.ok ? ok({ jobId: x.jobId, result: x.r.data }) : x;
}

// ── roxtra_creations: browse and organise created items, bundles, appeals ─────────────────────────────────────
async function creations(p: Obj, f: F): Promise<RpcResult> {
  const G = p.groupId === undefined ? undefined : posInt(p.groupId);
  if (G === null) return bad("groupId must be a positive integer.");
  const cursor = p.cursor === undefined ? undefined : str(p.cursor, 2000);
  const folder = p.folderId === undefined ? undefined : pathId(p.folderId);
  if (folder === null) return bad("folderId has the wrong format.");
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
      // Only a 404 means "no preferences yet"; any other failure hides the price this would replace.
      if (!cur.ok && (cur.details as Obj | undefined)?.status !== 404) return cur;
      const exists = cur.ok && Object.keys(cur.data).length > 0;
      const price = p.price === undefined ? undefined : robux(p.price);
      if (price === null) return bad("price must be a whole number of Robux.");
      if (price !== undefined && exists) {
        const guard = priceGuard(cur.data.priceInRobux, p.expectedPrice, "current default price", p.dryRun);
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
      const id = pathId(p.creationStatusId);
      return id ? get(f, `${IC}/bundles/status/${id}`) : bad("creationStatusId is required.");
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
  const noFee = unreadable(fee.data.price, "bundle creation fee");
  if (noFee) return noFee;
  if (p.action === "bundle_quote") {
    const c = await send(f, `${IC}/bundles/create-context`, { method: "POST", body: ctx });
    return ok({ creationFee: fee.data.price, canAfford: fee.data.canAfford, balance: fee.data.balance, context: c.ok ? c.data : { error: c.error, code: c.code }, expectedFee: fee.data.price });
  }
  const uid = await me(f);
  if (isFail(uid)) return uid;
  const s: Spend = { uid, kind: "bundle", target: `${G ? `group:${G}` : `user:${uid}`}:${p.bundleType}:${[...ids].sort((x, y) => x - y).join(",")}`,
    check: `roxtra_creations {"action":"list"${G ? `,"groupId":${G}` : ""}} (is the bundle there?) and the Robux balance.` };
  let open = null as Job | null;
  const prior = await priorSpend(s, p, async (job) => { open = job; return null; });
  if (prior) return prior;
  const made = await findJob((j) => j.kind === "bundle" && j.ids?.target === s.target && (j.state === "done" || j.state === "created") && Date.now() - j.at < DAY);
  if (made) return ok({ deduped: true, jobId: made.id, ...made.ids, note: "This bundle was already created. Nothing was spent." });
  const guard = priceGuard(fee.data.price, p.expectedFee, "bundle creation fee", p.dryRun);
  if (guard) return guard;
  const body = (operationId: unknown) => ({ bundleType: p.bundleType, name, description, assetIds: ids, operationId, agreedCreationFee: fee.data.price });
  if (p.dryRun === true) return write(p, f, "POST", `${IC}/bundles`, body("<from POST /v1/bundles/create-context>"), { first: { method: "POST", url: `${IC}/bundles/create-context`, body: ctx }, quote: { creationFee: fee.data.price } });
  // The context's operationId is the idempotency key: a forced resend reuses it.
  let operationId = open?.ids?.operationId;
  if (!operationId) {
    const c = await send(f, `${IC}/bundles/create-context`, { method: "POST", body: ctx });
    if (!c.ok) return c;
    operationId = isObj(c.data) && typeof c.data.operationId === "string" ? c.data.operationId : undefined;
    if (!operationId) return { ok: false, code: "bad_response", error: "Roblox did not return a bundle operationId. Nothing was spent." };
  }
  const x = await spend({ ...s, quote: fee.data.price, ids: { operationId } }, p,
    () => rbxRequest(`${IC}/bundles`, { method: "POST", body: body(operationId), ...code(p) }, f), proven((d) => pathId(d.creationStatusId)));
  if (!x.ok) return x;
  const creationStatusId = (x.r.data as Obj).creationStatusId;
  await saveJob({ id: x.jobId, kind: "bundle", state: "created", ids: { target: s.target, creationStatusId } });
  return ok({ jobId: x.jobId, creationStatusId, agreedFee: fee.data.price,
    note: "Roblox has not finished: bundle_status says whether the bundle was made. The fee counts as paid only then.", next: `roxtra_creations {"action":"bundle_status","creationStatusId":"${creationStatusId}"}` });
}

// Rejected items (violations) and their appeals: moderation-appeal-service, as Roblox's Violations & Appeals page calls it.
// Source: that page's client code plus read-only live GETs (all 200). The appeal POST itself was never captured live.
const MAS = `${AP}/moderation-appeal-service`;
async function violations(p: Obj, f: F, cursor: string | undefined): Promise<RpcResult> {
  const clash = onlyOne(p, "violationId", "assetId");
  if (clash) return clash;
  const uid = await me(f);
  if (isFail(uid)) return uid;
  const A = p.assetId === undefined ? null : posInt(p.assetId);
  if (p.assetId !== undefined && !A) return bad("assetId must be a positive integer.");
  const vid = pathId(p.violationId);
  if (p.violationId !== undefined && !vid) return bad("violationId has the wrong format.");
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
const badgeFee = (quota: unknown) => robux(quota) === null ? null : (quota as number) > 0 ? 0 : BADGE_FEE;
async function badge(p: Obj, f: F, fl: StagedFile | null): Promise<RpcResult> {
  switch (p.action) {
    case "quota": {
      const U = need(p, "universeId");
      if (isFail(U)) return U;
      const r = await get(f, `${BD}/universes/${U}/free-badges-quota`);
      return r.ok ? unreadable(badgeFee(r.data), "badge fee") ?? ok({ freeBadgesLeft: r.data, createFee: badgeFee(r.data) }) : r;
    }
    case "create": {
      const U = need(p, "universeId");
      if (isFail(U)) return U;
      const name = str(p.name, 50), description = str(p.description ?? "", 1000);
      if (!name || description === undefined) return bad("name (at most 50 characters) is required; description at most 1000.");
      const uid = await me(f);
      if (isFail(uid)) return uid;
      const s: Spend = { uid, kind: "badge", target: `${U}:${name}`, check: `roxtra_badges {"universeId":${U}} (is "${name}" there?) and the Robux balance.` };
      // A badge of this name made since the earlier try proves that try went through (5 minutes for clocks that differ).
      const prior = await priorSpend(s, p, async (job) => {
        const l = await getObj(f, `${BD}/universes/${U}/badges?limit=100&sortOrder=Desc`);
        const b = l.ok && Array.isArray(l.data.data) ? l.data.data.find((x) => isObj(x) && x.name === name && Date.parse(String(x.created)) > job.at - 300_000) : null;
        return b ? { id: b.id, name } : null;
      });
      if (prior) return prior;
      const q = await get(f, `${BD}/universes/${U}/free-badges-quota`);
      if (!q.ok) return q;
      const cost = badgeFee(q.data);
      const guard = priceGuard(cost, p.expectedFee, "badge fee", p.dryRun);
      if (guard) return guard;
      const form = { name, description, paymentSourceType: p.paymentSource === "Group" ? 2 : 1, expectedCost: cost, isActive: p.enabled !== false };
      const url = `${BD}/universes/${U}/badges`;
      if (p.dryRun === true) return write(p, f, "POST", url, undefined, { quote: { badgeFee: cost } }, { ...form, idempotencyKey: "<set when sent>", ...(fl ? { files: [fl.blob, fl.name, fl.sha256] } : {}) });
      const x = await spend({ ...s, quote: cost }, p,
        (token) => rbxMultipart(url, { ...form, idempotencyKey: token, ...(fl ? { files: [fl.blob, fl.name] } : {}) }, f, code(p)), proven((d) => posInt(d.id)));
      return x.ok ? ok({ ...(x.r.data as Obj), jobId: x.jobId, feePaid: cost }) : x;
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
  const clash = onlyOne(p, "assetId", "assetIds");
  if (clash) return clash;
  const A = posInt(p.assetId), version = posInt(p.version);
  if (p.version !== undefined && !version) return bad("version must be a positive integer.");
  const needA = () => A ? null : bad("assetId is required.");
  const source = () => ({ sourceAssetId: A, ...(version ? { sourceAssetVersionNumber: version } : {}) });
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
    case "package_notes": return needA() ?? get(f, `${AP}/packages-api/v1/packages/assets/${A}/versions/notes${version ? `?versionNumbers=${version}` : ""}`);
    case "set_package_note": {
      const message = str(p.message, 1000);
      return needA() ?? (version && message ? write(p, f, "POST", `${AP}/packages-api/v1/packages/version-note/${A}/versions/${version}`, { message }) : bad("version and message are required."));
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
      const clash = onlyOne(p, "userId", "groupId");
      if (clash) return clash;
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
