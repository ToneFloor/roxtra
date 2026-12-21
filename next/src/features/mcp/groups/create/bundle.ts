// Making a bundle out of uploaded parts. It has a fee, so it goes through the payment record.
import type { Job } from "../../areas";
import { host } from "../../worker/host";
import type { Fetch } from "../../worker/roblox";
import { priceGuard, priorSpend, shared, spend } from "../../worker/spend";
import { isObj, type Obj, pathId } from "../../worker/value";
import { ids, maybeText, oneOf, text } from "../args";
import { type Action, ask, askObject, check, get, me, must, req, stop, str, transmit, twoStep } from "../kit";
import { DAY, IC, maybeGroup, orError, shown, unreadable } from "./shared";
import { proven } from "./upload";

const TYPE: Readonly<Record<string, number>> = { Body: 1, DynamicHead: 2, Shoes: 3, AvatarAnimations: 4 };
function parts(p: Obj) {
  const bundleType = oneOf(p, "bundleType", Object.keys(TYPE)), G = maybeGroup(p), name = text(p, "name", 100), description = maybeText(p, "description", 1000) ?? "", assetIds = ids(p, "assetIds", 50);
  return { bundleType, G, name, description, assetIds, context: { bundleName: name, bundleDescription: description, bundleType, ...(G ? { groupId: G } : {}), ...(isObj(p.assetQuantities) ? { assetQuantities: p.assetQuantities } : {}) } };
}
async function feeOf(bundleType: string, f: Fetch): Promise<Obj> {
  const d = must(await askObject(`${IC}/items/upload-fee?bundleType=${TYPE[bundleType]}`, f)).data;
  check(unreadable(d.price, "bundle creation fee"));
  return d;
}
const contextAt = `${IC}/bundles/create-context`;

export const bundleQuote: Action = async (p, f) => {
  const b = parts(p), fee = await feeOf(b.bundleType, f), context = await ask(contextAt, f, { method: "POST", body: b.context });
  return { creationFee: fee.price, canAfford: fee.canAfford, balance: fee.balance, context: orError(context), expectedFee: fee.price };
};
export const bundleCreate: Action = async (p, f) => {
  const since = Date.now(), b = parts(p), code = twoStep(p), { price } = await feeOf(b.bundleType, f), uid = await me(f);
  const s = await shared({ since, kind: "bundle", target: `${b.G ? `group:${b.G}` : `user:${uid}`}:${b.bundleType}:${[...b.assetIds].sort((x, y) => x - y).join(",")}`,
    check: `roxtra_creations {"action":"list"${b.G ? `,"groupId":${b.G}` : ""}} (is the bundle there?) and the Robux balance.` });
  let open = null as Job | null;
  const prior = await priorSpend(s, p, async (job) => { open = job; return null; }); if (prior) return prior;
  const made = await host().findJob((j) => j.kind === "bundle" && j.ids?.target === s.target && (j.state === "done" || j.state === "created") && Date.now() - j.at < DAY);
  if (made) return { deduped: true, jobId: made.id, ...made.ids, note: "This bundle was already created. Nothing was spent." };
  check(priceGuard(price, p.expectedFee, "bundle creation fee", p.dryRun));
  const make = (operationId: unknown) => req("POST", `${IC}/bundles`, { bundleType: b.bundleType, name: b.name, description: b.description, assetIds: b.assetIds, operationId, agreedCreationFee: price });
  if (p.dryRun === true) return shown(make("<from POST /v1/bundles/create-context>"), { first: req("POST", contextAt, b.context), quote: { creationFee: price } });
  // Roblox's operationId is what makes a resend the same bundle, so force uses the first one again
  let operationId = (open as Job | null)?.ids?.operationId;
  if (!operationId) { const c = await get(contextAt, f, { method: "POST", body: b.context }); operationId = str(isObj(c) ? c.operationId : null) || stop("bad_response", "Roblox did not return a bundle operationId. Nothing was spent."); }
  const x = await spend({ ...s, quote: price, ids: { operationId } }, p, () => transmit(make(operationId), f, code), proven((d) => pathId(d.creationStatusId)));
  if (!x.ok) return x;
  const creationStatusId = String((x.r.data as Obj).creationStatusId);
  await host().saveJob({ id: x.jobId, kind: "bundle", state: "created", ids: { target: s.target, creationStatusId } });
  return { jobId: x.jobId, creationStatusId, agreedFee: price, note: "Roblox has not finished: bundle_status says whether the bundle was made. The fee counts as paid only then.", next: `roxtra_creations {"action":"bundle_status","creationStatusId":"${creationStatusId}"}` };
};
