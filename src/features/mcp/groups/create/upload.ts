// roxtra_upload: Creator Hub's own upload of clothing, pictures and sounds.
import { host } from "../../worker/host";
import { type Fetch, pause } from "../../worker/roblox";
import { byStatus, priceGuard, priorSpend, shared, spend, type Verdict } from "../../worker/spend";
import { isFail, isObj, type Obj, pathId, posInt } from "../../worker/value";
import { me as whoAmI } from "../../worker/who";
import { ids, maybeId, maybeText, oneOf, single, text } from "../args";
import { ask, askObject, check, fileOf, get, me, must, stop, type Tools, transmit, twoStep, wrong } from "../kit";
import { AP, ASSET_TYPE, DAY, field, IC, maybeGroup, needFile, shown, unreadable } from "./shared";

const CLOTHING = ["Shirt", "Pants", "Tshirt"], ASSETS = `${AP}/assets/user-auth/v1`;
export const MODERATION: Readonly<Record<number, string>> = { 0: "invalid", 1: "pending", 2: "moderated", 3: "approved", 4: "intervention" };
const NO_ID = "Roblox requires government ID verification to upload clothing (create.roblox.com/docs/marketplace/marketplace-policy), and this account does not have it.";
const typeOf = (p: Obj): string => oneOf(p, "assetType", ["Shirt", "Pants", "Tshirt", "Image", "Decal", "Audio"]);
/** Only clothing has a fee to read. For the rest Creator Hub sends expectedPrice 0. */
const feeOf = async (type: string, f: Fetch) => CLOTHING.includes(type) ? askObject(`${IC}/items/upload-fee?assetType=${ASSET_TYPE[type]}`, f) : { ok: true as const, data: { price: 0 } as Obj };
/** Creator Hub's own check of the account. null: could not be read. */
async function idVerified(f: Fetch): Promise<boolean | null> {
  const uid = await whoAmI(f); if (isFail(uid)) return null;
  const r = await askObject(`${AP}/core-content/v1/creator-eligibility/${uid}`, f);
  return r.ok && Array.isArray(r.data.creatorEligibility) ? r.data.creatorEligibility.includes("IdVerified") : null;
}
const operationOf = (d: Obj): string | undefined => pathId(typeof d.path === "string" ? d.path.split("/").pop() : d.operationId) ?? undefined;
const assetOf = (d: Obj): number | null => isObj(d.response) ? posInt(d.response.assetId) : null;
/** A payment that must show what was bought: a good status without it is unclear. */
export const proven = (has: (d: Obj) => unknown) => (r: Parameters<typeof byStatus>[0]): Verdict => r.ok && !(isObj(r.data) && has(r.data)) ? "unknown" : byStatus(r);

/** One look at an upload: what became of it, and Roblox's own word for its moderation. */
async function look(operation: string | null, known: number | null, f: Fetch): Promise<{ asset: number | null; state: string; moderation: unknown; error?: unknown }> {
  let asset = known;
  if (!asset && operation) {
    const o = must(await askObject(`${ASSETS}/operations/${operation}`, f)).data;
    if (o.done === true && o.error) return { asset, state: "failed", moderation: null, error: o.error };
    asset = assetOf(o);
  }
  if (!asset) return { asset, state: "processing", moderation: null };
  const it = await askObject(`${IC}/items?itemType=0&itemId=${asset}`, f);
  if (it.ok && isObj(it.data.item)) { const m = it.data.item.moderationStatus; return { asset, state: MODERATION[m as number] ?? "unknown", moderation: m }; }
  const a = must(await askObject(`${ASSETS}/assets/${asset}?readMask=moderationResult`, f)).data, m = isObj(a.moderationResult) ? a.moderationResult.moderationState : null;
  return { asset, state: /approved/i.test(String(m)) ? "approved" : /rejected/i.test(String(m)) ? "moderated" : "pending", moderation: m };
}

export const upload: Tools[string] = {
  async preflight(p, f) {
    const type = typeOf(p), G = maybeGroup(p), cloth = CLOTHING.includes(type), file = fileOf(p);
    const [manage, id, fee] = await Promise.all([G ? ask("https://develop.roblox.com/v1/user/groups/canmanagegamesoritems", f) : null, cloth ? idVerified(f) : undefined, feeOf(type, f)]);
    const noFee = fee.ok ? unreadable(fee.data.price, "upload fee") : fee, list: unknown = manage?.ok ? isObj(manage.data) ? manage.data.data : manage.data : null;
    return {
      assetType: type, ...(G ? { groupId: G, canManageGroup: Array.isArray(list) ? list.some((g) => isObj(g) && g.id === G) : null } : {}),
      ...(id === undefined ? {} : { idVerified: id }), ...(id === false ? { blocked: `${NO_ID} An upload would be refused.` } : {}),
      fee: fee.ok && !noFee ? { price: fee.data.price, canAfford: fee.data.canAfford, balance: fee.data.balance } : { error: noFee?.error, code: noFee?.code },
      ...(file ? { file: { name: file.name, size: file.size, sha256: file.sha256, ...(file.width ? { width: file.width, height: file.height } : {}) } } : {}),
      next: fee.ok && !noFee && id !== false ? `roxtra_upload {"action":"upload","assetType":"${type}",${G ? `"groupId":${G},` : ""}"file":"…","name":"…","expectedFee":${fee.data.price as number}}` : undefined,
    };
  },

  async upload(p, f) {
    const type = typeOf(p), G = maybeGroup(p), file = needFile(p), displayName = text(p, "name", 100), description = maybeText(p, "description", 1000) ?? "", code = twoStep(p), uid = await me(f);
    const s = await shared({ since: Date.now(), kind: "upload", target: `${type}:${G ? `group:${G}` : `user:${uid}`}:${file.sha256}`,
      check: `roxtra_creations {"action":"list","assetType":"${type}"${G ? `,"groupId":${G}` : ""}} (is the item there?) and the Robux balance.` });
    const prior = await priorSpend(s, p); if (prior) return prior;
    // the same file for the same creator within a day: the finished job instead of a second fee
    const dup = await host().findJob((j) => j.kind === "upload" && j.ids?.target === s.target && Date.now() - j.at < DAY && ["done", "processing", "created"].includes(j.state));
    if (dup) return { deduped: true, jobId: dup.id, state: dup.state, ...dup.ids, note: "This file was already uploaded to this creator in the last 24 hours. Nothing was spent. Use the status action with this jobId." };
    if (CLOTHING.includes(type) && await idVerified(f) === false) stop("id_verification_required", `${NO_ID} Nothing was sent or spent.`);
    const { price, canAfford, balance } = must(await feeOf(type, f)).data;
    check(priceGuard(price, p.expectedFee, "upload fee", p.dryRun));
    if (canAfford === false) stop("insufficient_funds", `The upload fee is ${price as number} Robux and the balance is ${balance as number}. Nothing was spent.`);
    const r = { method: "POST", url: `${ASSETS}/assets`, form: { request: { displayName, description, assetType: type, creationContext: { creator: G ? { groupId: G } : { userId: uid }, expectedPrice: price } }, fileContent: field(file) } };
    if (p.dryRun === true) return shown(r, { quote: { fee: price, canAfford, balance } });
    const x = await spend({ ...s, quote: price, ids: { assetType: type } }, p, () => transmit(r, f, code), proven((d) => operationOf(d) || assetOf(d)));
    if (!x.ok) return x;
    const d = x.r.data as Obj, operationId = operationOf(d), assetId = assetOf(d);
    await host().saveJob({ id: x.jobId, kind: "upload", state: assetId ? "created" : "processing", ids: { target: s.target, assetType: type, ...(operationId ? { operationId } : {}), ...(assetId ? { assetId } : {}) } });
    return { jobId: x.jobId, operationId, ...(assetId ? { assetId, feePaid: price } : { agreedFee: price }), next: `roxtra_upload {"action":"status","jobId":"${x.jobId}","wait":30}`,
      note: assetId ? "The fee is not refunded if moderation rejects the item." : "Roblox took the file but has not finished: it can still refuse it. The status action says whether the item exists and the fee was paid." };
  },

  async status(p, f) {
    single(p, "jobId", "operationId", "assetId", "assetIds");
    if (p.assetIds !== undefined) return get(`${IC}/creations/get-asset-details`, f, { method: "POST", body: { AssetIds: ids(p, "assetIds") } });
    const job = p.jobId === undefined ? null : typeof p.jobId === "string" ? await host().getJob(p.jobId) : null;
    if (p.jobId !== undefined && job?.kind !== "upload") stop("not_found", "No upload job with that jobId (jobs are kept 7 days).");
    if (job?.state === "sending" || job?.state === "unknown")
      return { jobId: job.id, state: "unknown", note: "The upload request got no clear answer, so the fee may be paid. Check roxtra_creations list and the Robux balance. Only if the item is not there, upload again with force:true." };
    if (job?.state === "failed") return { jobId: job.id, state: "failed" };
    const operation = pathId(job ? job.ids?.operationId : p.operationId), known = posInt(job?.ids?.assetId) ?? maybeId(p, "assetId") ?? null;
    if (p.operationId !== undefined && !operation) wrong("operationId has the wrong format.");
    if (!operation && !known) wrong("Give jobId, operationId, assetId or assetIds.");
    const end = Date.now() + Math.min(45, Math.max(0, Number(p.wait) || 0)) * 1000; // far below the time one call has
    let now = await look(operation, known, f);
    while (["processing", "pending"].includes(now.state) && Date.now() + 5000 <= end) { await pause(f, 5000); now = await look(operation, now.asset, f); }
    const { asset, state } = now;
    if (job) await host().saveJob({ id: job.id, kind: job.kind, state: state === "failed" ? "failed" : asset ? "created" : "processing", ids: { ...job.ids, ...(asset ? { assetId: asset } : {}) } });
    return {
      ...(job ? { jobId: job.id } : {}), ...(operation ? { operationId: operation } : {}), ...(asset ? { assetId: asset } : {}), state, moderationStatus: now.moderation, ...(asset && job ? { feePaid: job.quote } : {}),
      ...(now.error ? { error: now.error, note: "Roblox refused the upload, so there is no item. It should charge nothing for that: check the balance with roxtra_wallet before another try." } : {}),
      done: !["processing", "pending"].includes(state), ...(state === "approved" ? { next: `roxtra_listing {"action":"quote","assetId":${asset},"price":…}` } : {}),
    };
  },
};
