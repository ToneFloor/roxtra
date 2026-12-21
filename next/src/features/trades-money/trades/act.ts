// The only file that can change something about trades: decline (which also cancels an outgoing one) and block. Accepting, sending and
// countering are not here and nowhere else in this area. Everything it needs is passed in, so every rule below has a test.
import { sidesOf, type TradeDetail } from "../money/sum";
import { auditFor, backoffMs, DECLINE_MAX_RETRIES, DECLINE_PACE_MS, doneOutcome, isOpenTrade, type AuditEntry, type Decision, type Direction } from "./rules";

/** done: Roblox said yes. refused: it said no, nothing changed. limited: too many requests, nothing changed. unknown: no answer, it may have worked. */
export type Answer = { kind: "done" | "refused" | "limited" | "unknown"; status?: number; waitMs?: number };
export type ActIO = {
  /** Who is signed in, asked now and not remembered. */
  viewer(): Promise<number | null>;
  /** The trade as it is now, not a copy. */
  trade(tradeId: number): Promise<TradeDetail>;
  decline(tradeId: number, as: number): Promise<Answer>;
  block(userId: number, as: number): Promise<Answer>;
  /** Must be saved before the next request goes out. */
  log(e: AuditEntry): Promise<unknown>;
  sleep(ms: number): Promise<unknown>;
  /** Stop was pressed, or the window is gone. Asked before every request that changes something. */
  stopped(): boolean;
};
/** What the user saw and agreed to. */
export type Agreed = { decision: Decision; seen: TradeDetail };
export type Step = { tradeId: number; what: "done" | "skipped" | "failed" | "unknown" };
export type Run = { done: number; skipped: number; failed: number; /** Not touched, because the run ended early. */ left: number; why: "" | "stopped" | "account" | "limited" | "unknown" | "log" };

/** The same people, items and Robux? A trade can't be edited, but an id that now shows something else must not be declined. */
export function sameTrade(a: TradeDetail, b: TradeDetail, me: number): boolean {
  const key = (t: TradeDetail) => { const s = sidesOf(t, me); return s && JSON.stringify([s.mine, s.theirs].map((o) => [o.user.id, o.robux, o.userAssets.map((i) => `${i.assetId}:${i.id}`).sort()])); };
  const x = key(a);
  return x !== null && x === key(b);
}

/** One after another, exactly the trades that were agreed to. `me`: the account that saw the question. */
export async function declineAll(list: readonly Agreed[], direction: Direction, me: number, io: ActIO, on: (s: Step) => void): Promise<Run> {
  const run: Run = { done: 0, skipped: 0, failed: 0, left: list.length, why: "" };
  const end = (why: Run["why"]): Run => ({ ...run, why });
  let hits = 0;
  for (const { decision: d, seen } of list) {
    if (run.left < list.length) await io.sleep(DECLINE_PACE_MS);
    if (io.stopped()) return end("stopped");
    let answer: Answer | null = null, skip = "";
    for (let n = 0; ; n++) {
      if (await io.viewer().catch(() => null) !== me) return end("account");
      const now = await io.trade(d.tradeId).catch(() => null);
      if (!now) skip = "Could not read the trade again, so it was left alone";
      else if (!isOpenTrade(now.status)) skip = "It is not open any more";
      else if (!sameTrade(seen, now, me)) skip = "It is not the trade you looked at, so it was left alone";
      if (io.stopped()) return end("stopped");
      if (skip) break;
      answer = await io.decline(d.tradeId, me).catch((): Answer => ({ kind: "unknown" }));
      if (answer.kind !== "limited" || n >= DECLINE_MAX_RETRIES) break;
      await io.sleep(backoffMs(++hits, (answer.waitMs ?? 0) / 1000)); // refused before anything happened: asking again is safe
      if (io.stopped()) return end("stopped");
    }
    run.left--;
    const what: Step["what"] = skip ? "skipped" : answer?.kind === "done" ? "done" : answer?.kind === "unknown" ? "unknown" : "failed";
    const why = skip || (what === "unknown" ? "No answer from Roblox: it may have worked. Check it before you try again" : answer?.kind === "limited" ? "Roblox is limiting requests" : `Roblox refused (${answer?.status ?? "?"})`);
    run[what === "done" ? "done" : what === "skipped" ? "skipped" : "failed"]++;
    on({ tradeId: d.tradeId, what });
    try { await io.log(what === "done" ? auditFor(d, "live", doneOutcome(direction)) : auditFor(d, "live", "failed", undefined, why)); } catch { return end("log"); } // never act without a record
    if (what === "unknown") return end("unknown");
    if (answer?.kind === "limited") return end("limited");
  }
  return run;
}

export type Blocked = { blocked: Answer["kind"] | "account"; declined: "" | "done" | "skipped" | "failed" | "unknown" };
/** Block one person and, when asked, decline the trade it was about. */
export async function blockTrader(o: { seen: TradeDetail; decision: Decision; alsoDecline: boolean }, me: number, io: ActIO): Promise<Blocked> {
  const them = sidesOf(o.seen, me)?.theirs.user;
  if (!them || await io.viewer().catch(() => null) !== me) return { blocked: "account", declined: "" };
  const answer = await io.block(them.id, me).catch((): Answer => ({ kind: "unknown" }));
  if (answer.kind !== "done") return { blocked: answer.kind, declined: "" };
  const entry: AuditEntry = { at: new Date().toISOString(), tradeId: o.seen.id, userId: them.id, userName: them.displayName || them.name, mode: "live", outcome: "blocked", reasons: ["Blocked from the trade panel"], direction: "inbound" };
  await io.log(entry).catch(() => undefined);
  if (!o.alsoDecline) return { blocked: "done", declined: "" };
  let what: Step["what"] = "failed";
  const run = await declineAll([{ seen: o.seen, decision: { ...o.decision, reasons: ["Declined together with the block"] } }], "inbound", me, io, (s) => { what = s.what; });
  return { blocked: "done", declined: run.left ? "failed" : what };
}
