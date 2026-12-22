// One rule for everything that spends, pays out or cashes out: find an open try, read the live price, compare, save the job, send once.
// The job is saved under account + action + target (never price or payload order). With no clear answer the same spend stays refused until
// Roblox proves what happened, or the chat passes force:true after checking.
import type { Job } from "../areas";
import { host } from "./host";
import { type Answer, challengeOf, notSent, refusal, requestError } from "./roblox";
import { bad, type Failure, fail, isFail, isObj, type Obj, ok, type Result, robux } from "./value";

/** `uid`: who pays, 0 when the outcome belongs to the target whoever asks (a role). `target`: what is bought or changed. `ids`: with `item` or
 *  `product` (Roblox's sale ids) the same thing is also found when it was bought by another address.
 *  `since`: Date.now() from right before the first read of price, ownership or state in this call. The same thing paid for after that stops this one.
 *  `check`: what the chat must look at before force:true. `noForce`: this tool has no force argument; `check` is the whole way out. */
export type Spend = { uid: number; kind: string; target: string; check: string; since: number; noForce?: boolean; quote?: unknown; ids?: Obj; /** A community may pay for it: a guest needs a switch for that. */ community?: boolean };
/** For what belongs to the target whoever asks: a community's money, an item's copies. One record for all its managers. An open one that an older
 *  version kept under one person is found too, and goes on under that person. */
export async function shared(s: Omit<Spend, "uid">): Promise<Spend> {
  const open = await host().findJob((j) => j.kind === s.kind && j.ids?.target === s.target && (j.state === "sending" || j.state === "unknown"));
  return { ...s, uid: Number(/^user:(\d+)$/.exec(open?.creator ?? "")?.[1] ?? 0) };
}
/** Longer than one call can take (call.ts). */
const IN_AIR_MS = 120_000;
const unresolved = (s: Spend, jobId: string, details: Obj = {}): Failure => fail("unknown_outcome",
  "Roblox gave no clear answer, so this may already have gone through. " + (s.noForce ? s.check
    : `Check first: ${s.check} Until then the same call is refused. Only if it did not go through, repeat it with force:true: sending it twice can charge twice.`), { jobId, ...details });

/** Before any price check. Null: nothing is open (or force). Otherwise the answer.
 *  `settle` reads Roblox: proof that it went through, false when it certainly did not (the record closes and the call goes on), null when unknown. */
export async function priorSpend(s: Spend, p: Obj, settle?: (job: Job) => Promise<Obj | null | false>): Promise<Result | null> {
  const job = await host().ledger.open(s);
  if (!job) return null;
  const proof = settle ? await settle(job).catch(() => null) : null; // a read that failed proves nothing
  if (proof) {
    if (p.dryRun !== true) await host().ledger.settle(s.uid, job.id, "done", "proof");
    return ok({ reconciled: true, jobId: job.id, note: "An earlier call like this had no clear answer, and a re-read shows that it did go through. Nothing new was sent now. Call again only if you want another one on top.", ...proof });
  }
  if (proof === false && !(job.state === "sending" && Date.now() - job.at < IN_AIR_MS)) { // still waiting for its answer: "not there" says nothing yet
    if (p.dryRun !== true) await host().ledger.settle(s.uid, job.id, "failed", "proof");
    return null;
  }
  return p.force === true ? null : unresolved(s, job.id);
}

/** done; unknown; pending (taken but not finished: stays open); or a clear refusal. */
export type Verdict = "done" | "unknown" | "pending" | Failure;
export const byStatus = (r: Answer): Verdict => r.ok ? isObj(r.data) && r.data.pending === true ? "unknown" : "done" : r.status >= 500 || r.status === 408 ? "unknown" : refusal(r);

/** What the marketplace's answer means: Roblox can answer 200 with a refusal inside, or before it is finished. */
export function marketVerdict(r: Answer): Verdict {
  const wants = challengeOf(r); if (wants) return wants;
  const out = host().pay.readOutcome(r.status === 408 ? 0 : r.status, r.data);
  return out.kind === "bought" ? out.pending ? "pending" : "done" : out.kind === "unknown" ? "unknown" : fail("purchase_refused", out.message, { reason: out.code });
}

/** Roblox took it and is not finished: it can still go through much later, so "not in the history" never closes this one. */
async function pending(id: string): Promise<void> {
  const job = await host().getJob(id);
  if (job?.state === "unknown") await host().saveJob({ ...job, ids: { ...job.ids, pending: 1 } });
}

/** Save the job, send once, settle the job from the answer. `post` gets the idempotency token, the same one again after force. */
export async function spend(s: Spend, p: Obj, post: (token: string) => Promise<Answer>, verdict: (r: Answer) => Verdict = byStatus): Promise<{ ok: true; r: Answer; jobId: string; pending: boolean } | Failure> {
  const attempt = crypto.randomUUID(); // the answer belongs to this try: a late refusal must not close a payment that was sent again meanwhile
  const got = await host().ledger.reserve({ uid: s.uid, kind: s.kind, target: s.target, quote: s.quote, ids: s.ids,
    since: s.since + 0.5 }, { again: p.force === true, id: attempt, community: s.community }).catch((e: unknown) => { if (isFail(e)) return fail(e.code ?? "error", e.error); throw e; }); // a guest's limit // half a millisecond: what ended in the very moment our read began is in that read
  if ("error" in got) return got;
  if (!got.ok && got.open.state === "done") return fail("paid_meanwhile", "The same thing was paid for a moment ago, or while this call was reading the price. Nothing was sent now. Call again only if you want another one on top; an item is refused for 10 minutes, because Roblox can still say that you don't own it.", { jobId: got.open.id });
  if (!got.ok) return unresolved(s, got.open.id);
  const { job, again } = got;
  // A refused or unsent resend says nothing about the first try, so that one stays open. If saving fails the job stays "sending": still refused.
  const end = (state: "done" | "failed" | "unknown") => host().ledger.settle(s.uid, job.id, state === "failed" && again ? "unknown" : state, attempt).catch(() => undefined);
  let r: Answer;
  try { r = await post(job.token); } catch (e) {
    if (notSent(e)) { await end("failed"); return requestError(e); }
    await end("unknown");
    return unresolved(s, job.id, { cause: requestError(e).code });
  }
  const v = verdict(r);
  if (typeof v === "object") { await end("failed"); return { ...v, details: { ...(isObj(v.details) ? v.details : {}), jobId: job.id } }; }
  await end(v === "done" ? "done" : "unknown");
  if (v !== "done" && isObj(r.data) && r.data.pending === true) await pending(job.id).catch(() => undefined);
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
