// Rejected items and their appeals, as Roblox's "Violations & Appeals" page does it. Sending an appeal was never seen live, only read from that page's code.
import type { Fetch } from "../../worker/roblox";
import { clampLimit, isFail, isObj, type Obj, pathId, qs } from "../../worker/value";
import { cursor, maybeId, maybeText, oneOf, single, wordId } from "../args";
import { type Action, askObject, get, me, must, req, stop, str, wrong } from "../kit";
import { AP, write } from "./shared";

const API = `${AP}/moderation-appeal-service`;
const pageOf = async (p: Obj, uid: number, token: string | undefined, f: Fetch): Promise<{ rows: Obj[]; next: string | null }> => {
  const d = must(await askObject(`${API}/v1/users/${uid}/violations${qs({ page_size: clampLimit(p.limit, 50, 100), page_token: token })}`, f)).data;
  return { rows: (Array.isArray(d.violations) ? d.violations as unknown[] : []).filter(isObj), next: str(d.next_page_token) || null };
};
const about = (asset: number) => (v: Obj): boolean => isObj(v.content) && String(v.content.asset_id) === String(asset);

export const violations: Action = async (p, f) => {
  single(p, "violationId", "assetId");
  const asset = maybeId(p, "assetId"), { rows, next } = await pageOf(p, await me(f), cursor(p), f);
  return { violations: asset ? rows.filter(about(asset)) : rows, nextCursor: next };
};
/** By its id, or the newest one about this item in the first five pages. */
async function find(p: Obj, f: Fetch): Promise<{ uid: number; id: string; v: Obj }> {
  single(p, "violationId", "assetId");
  const asset = maybeId(p, "assetId"), given = p.violationId === undefined ? null : wordId(p, "violationId");
  if (!asset && !given) wrong("Give violationId or assetId.");
  const uid = await me(f);
  let v: Obj | undefined;
  if (given) { const d = must(await askObject(`${API}/v2/users/${uid}/violations/${given}`, f)).data; v = isObj(d.violation) ? d.violation : d; }
  else for (let i = 0, token: string | null = ""; i < 5 && !v && token !== null; i++) { const page = await pageOf(p, uid, token || undefined, f); v = page.rows.find(about(asset!)); token = page.next; }
  if (!v) return stop("not_found", `No violation found for asset ${asset}. List them with the violations action.`);
  return { uid, v, id: pathId(str(v.uid) || str(v.name).split("/").pop()) ?? stop("bad_response", "Roblox did not return the violation id.") };
}
export const eligibility: Action = async (p, f) => { const { uid, id } = await find(p, f); return get(`${API}/v2/users/${uid}/violations/${id}/appeal-eligibility`, f); };
export const appealItem: Action = async (p, f) => {
  const appeal_type = p.appealType === undefined ? "appeal" : oneOf(p, "appealType", ["appeal", "fixed"]), message = maybeText(p, "message", 1000) ?? "", { uid, id, v } = await find(p, f), details = { violationId: id, state: v.state };
  if (Array.isArray(v.allowed_appeal_types) && !v.allowed_appeal_types.includes(appeal_type)) stop("not_eligible", `This violation takes appeal types ${v.allowed_appeal_types.join(", ") || "none"}, not ${appeal_type}.`, details);
  if (typeof v.remaining_appeal_attempts === "number" && v.remaining_appeal_attempts <= 0) stop("not_eligible", "No appeal attempts are left for this violation.", details);
  const r = req("POST", `${API}/v2/users/${uid}/appeals`, { appeal: { violation: `users/${uid}/violations/${id}`, message, appeal_type, ...(p.optOutOfMessages === true ? { communication_opt_out: true } : {}) } });
  try { return await write(p, f, r, { violation: { id, state: v.state, content: v.content, remainingAttempts: v.remaining_appeal_attempts } }); } catch (e) {
    if (isFail(e) && e.code === "http_error" && isObj(e.details) && e.details.status === 403) stop("not_eligible", "Roblox refused the appeal (403): this violation cannot be appealed now.", e.details);
    throw e;
  }
};
