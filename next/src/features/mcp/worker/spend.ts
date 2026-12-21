// One rule for everything that spends, pays out or cashes out: find an open try, read the live price, compare, save the job, send once.
// The job is saved under account + action + target (never price or payload order). With no clear answer the same spend stays refused until
// Roblox proves what happened, or the chat passes force:true after checking.
import { findJob, isOpen, type Job, reserve, saveJob } from "./jobs";
import { type Answer, notSent, refusal, requestError } from "./roblox";
import { bad, type Failure, fail, isObj, type Obj, ok, type Result, robux } from "./value";

/** `uid`: who pays. `who`: use this instead when the outcome belongs to something else, like "group:9". `target`: what is bought or changed.
 *  `check`: what the chat must look at before force:true. `noForce`: this tool has no force argument; `check` is the whole way out. */
export type Spend = { uid: number; who?: string; kind: string; target: string; check: string; noForce?: boolean; quote?: unknown; ids?: Obj };
const same = (s: Spend) => (j: Job) => j.kind === s.kind && j.creator === (s.who ?? `user:${s.uid}`) && j.ids?.target === s.target;
const unresolved = (s: Spend, jobId: string, details: Obj = {}): Failure => fail("unknown_outcome",
  "Roblox gave no clear answer, so this may already have gone through. " + (s.noForce ? s.check
    : `Check first: ${s.check} Until then the same call is refused. Only if it did not go through, repeat it with force:true: sending it twice can charge twice.`), { jobId, ...details });

/** Before any price check. Null: nothing is open (or force). Otherwise the answer.
 *  `settle` reads Roblox: proof that it went through, false when it certainly did not (the record closes and the call goes on), null when unknown. */
export async function priorSpend(s: Spend, p: Obj, settle?: (job: Job) => Promise<Obj | null | false>): Promise<Result | null> {
  const job = await findJob((j) => isOpen(j) && same(s)(j));
  if (!job) return null;
  const proof = settle ? await settle(job) : null;
  if (proof) {
    if (p.dryRun !== true) await saveJob({ ...job, state: "done" });
    return ok({ reconciled: true, jobId: job.id, note: "An earlier call like this had no clear answer, and a re-read shows that it did go through. Nothing new was sent now. Call again only if you want another one on top.", ...proof });
  }
  if (proof === false) { if (p.dryRun !== true) await saveJob({ ...job, state: "failed" }); return null; }
  return p.force === true ? null : unresolved(s, job.id);
}

/** done; unknown; pending (taken but not finished: stays open); or a clear refusal. */
export type Verdict = "done" | "unknown" | "pending" | Failure;
export const byStatus = (r: Answer): Verdict => r.ok ? "done" : r.status >= 500 || r.status === 408 ? "unknown" : refusal(r);

/** Save the job, send once, settle the job from the answer. `post` gets the idempotency token, the same one again after force. */
export async function spend(s: Spend, p: Obj, post: (token: string) => Promise<Answer>, verdict: (r: Answer) => Verdict = byStatus): Promise<{ ok: true; r: Answer; jobId: string; pending: boolean } | Failure> {
  const { open, job } = await reserve(same(s), (open) => open && p.force !== true ? null
    : { ...(open ? { id: open.id } : {}), kind: s.kind, creator: s.who ?? `user:${s.uid}`, state: "sending", token: open?.token ?? crypto.randomUUID(), quote: s.quote, ids: { ...s.ids, target: s.target } });
  if (!job) return unresolved(s, open!.id);
  // A refused or unsent resend says nothing about the first try, so that one stays open. If saving fails the job stays "sending": still refused.
  const end = (state: "done" | "failed" | "unknown") => saveJob({ ...job, state: state === "failed" && open ? "unknown" : state }).catch(() => undefined);
  let r: Answer;
  try { r = await post(job.token!); } catch (e) {
    if (notSent(e)) { await end("failed"); return requestError(e); }
    await end("unknown");
    return unresolved(s, job.id, { cause: requestError(e).code });
  }
  const v = verdict(r);
  if (typeof v === "object") { await end("failed"); return { ...v, details: { ...(isObj(v.details) ? v.details : {}), jobId: job.id } }; }
  await end(v === "done" ? "done" : "unknown");
  return v === "unknown" ? unresolved(s, job.id, { status: r.status }) : { ok: true, r, jobId: job.id, pending: v === "pending" };
}

/** Refuses unless the live price is exactly the expected one. A dry run may leave the expected one out: it is the quote. */
export function priceGuard(live: unknown, expected: unknown, what = "price", dryRun?: unknown): Failure | null {
  const quote = dryRun === true && expected === undefined;
  if (!quote && robux(expected) === null) return bad(`Pass the expected ${what} in Robux (read it with the quote action or dryRun:true first).`);
  if (robux(live) === null) return fail("price_unknown", `Could not read the live ${what}. Nothing was spent or changed.`);
  return quote || live === expected ? null : fail("price_changed", `The live ${what} is ${live} Robux, not the expected ${expected}. Nothing was spent or changed.`, { live, expected });
}
/** Roblox raises a price below its floor by itself, so refuse first; also when the floor cannot be read. */
export function floorGuard(price: number, floor: unknown): Failure | null {
  const low = robux(floor);
  if (low === null) return fail("price_unknown", "Could not read Roblox's price floor. Nothing was changed.");
  return price < low ? fail("price_floor", `${price} Robux is below Roblox's price floor of ${low} for this item; Roblox would change the price. Nothing was changed.`, { price, floor: low }) : null;
}
