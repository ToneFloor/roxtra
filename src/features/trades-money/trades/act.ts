// The only file that can change something about trades: decline (which also cancels an outgoing one) and block. Accepting, sending and
// countering are not here and nowhere else in this area. Everything it needs is passed in, so every rule below has a test.
import { sleep, viewer, write, type Life, type Outcome } from "../../../core/net";
import { sidesOf, type TradeDetail } from "../money/sum";
import { trade } from "./api";
import { auditFor, backoffMs, DECLINE_MAX_RETRIES, DECLINE_PACE_MS, doneOutcome, isOpenTrade, type AuditEntry, type AuditOutcome, type Decision, type Direction } from "./rules";

/** done: Roblox said yes. refused: it said no, nothing changed. limited: too many requests, nothing changed. unknown: no answer, it may have worked.
 *  account: someone else is signed in, or that could not be checked. stopped: the view closed first. In both nothing was sent. */
export type Answer = { kind: "done" | "refused" | "limited" | "unknown" | "account" | "stopped"; status?: number; waitMs?: number };
export type ActIO = {
  /** Who this page is for. The write itself asks Roblox once more, right before it is sent. */
  viewer(): Promise<number | null>;
  /** The trade as it is now, not a copy. */
  trade(tradeId: number): Promise<TradeDetail>;
  decline(tradeId: number, as: number): Promise<Answer>;
  block(userId: number, as: number): Promise<Answer>;
  /** Must be saved before the next request goes out. */
  log(e: AuditEntry): Promise<unknown>;
  sleep(ms: number): Promise<unknown>;
  /** Stop was pressed, the window is gone, or declining was switched off. Asked before every request that changes something. */
  stopped(): boolean;
};
const answer = (o: Outcome<unknown>): Answer => o.state !== "refused" ? { kind: o.state, ...(o.state === "unknown" ? { status: o.status } : {}) }
  : o.why === "rate" ? { kind: "limited", waitMs: (o.retryAfter ?? 0) * 1000 } : o.why === "account" || o.why === "unchecked" ? { kind: "account" } : o.why === "cancelled" ? { kind: "stopped" } : { kind: "refused", status: o.status };
/** The real thing. `log`: missing when the rules are off, then there is no log to keep. */
export const roblox = (life: Life, log?: (list: AuditEntry[]) => Promise<unknown>): ActIO => ({
  viewer: () => Promise.resolve(viewer()),
  trade: (id) => trade(life, id, true),
  decline: (id, as) => write(life, `https://trades.roblox.com/v1/trades/${id}/decline`, { as, body: {} }).then(answer),
  block: (id, as) => write(life, `https://apis.roblox.com/user-blocking-api/v1/users/${id}/block-user`, { as, body: {} }).then(answer),
  log: async (e) => { await log?.([e]); },
  sleep: (ms) => sleep(life, ms).catch(() => undefined), // stopped: asked right after
  stopped: () => life.signal.aborted,
});
/** What the user saw and agreed to. */
export type Agreed = { decision: Decision; seen: TradeDetail };
/** Why nothing was sent about a trade, as the log says it. */
const LEFT = { unread: "Couldn't read the trade again, so it was left alone", closed: "It is not open any more", changed: "It is not the trade you looked at, so it was left alone" } as const;
export type Step = { tradeId: number; what: "done" | "failed" | "unknown" | keyof typeof LEFT };
export type Run = { done: number; /** Changed or closed since. */ skipped: number; /** Nobody knows whether it did. */ unread: number; failed: number; /** Not touched, because the run ended early. */ left: number; why: "" | "stopped" | "account" | "limited" | "unknown" | "log" | /** Both: no answer, and no record of it. */ "unknown, log" };

/** The same people, items and Robux? A trade can't be edited, but an id that now shows something else must not be declined. */
export function sameTrade(a: TradeDetail, b: TradeDetail, me: number): boolean {
  const key = (t: TradeDetail) => { const s = sidesOf(t, me); return s && JSON.stringify([s.mine, s.theirs].map((o) => [o.user.id, o.robux, [...o.userAssets.map((i) => `a${i.assetId}:${i.id}`), ...o.bundles.map((b) => `b${b.id}:${b.copy}`)].sort()])); };
  const x = key(a);
  return x !== null && x === key(b);
}

/** One after another, exactly the trades that were agreed to. `me`: the account that saw the question. */
export async function declineAll(list: readonly Agreed[], direction: Direction, me: number, io: ActIO, on: (s: Step) => void): Promise<Run> {
  const run: Run = { done: 0, skipped: 0, unread: 0, failed: 0, left: list.length, why: "" };
  const end = (why: Run["why"]): Run => ({ ...run, why });
  let hits = 0;
  for (const { decision: d, seen } of list) {
    if (run.left < list.length) await io.sleep(DECLINE_PACE_MS);
    if (io.stopped()) return end("stopped");
    let answer: Answer | null = null, skip: keyof typeof LEFT | null = null;
    for (let n = 0; ; n++) {
      if (await io.viewer().catch(() => null) !== me) return end("account");
      const now = await io.trade(d.tradeId).catch(() => null);
      skip = !now ? "unread" : !isOpenTrade(now.status) ? "closed" : !sameTrade(seen, now, me) ? "changed" : null;
      if (io.stopped()) return end("stopped");
      if (skip) break;
      answer = await io.decline(d.tradeId, me).catch((): Answer => ({ kind: "unknown" }));
      if (answer.kind !== "limited" || n >= DECLINE_MAX_RETRIES) break;
      await io.sleep(backoffMs(++hits, (answer.waitMs ?? 0) / 1000)); // refused before anything happened: asking again is safe
      if (io.stopped()) return end("stopped");
    }
    if (answer?.kind === "account" || answer?.kind === "stopped") return end(answer.kind);
    run.left--;
    const what: Step["what"] = skip ?? (answer?.kind === "done" || answer?.kind === "unknown" ? answer.kind : "failed");
    const why = skip ? LEFT[skip] : what === "unknown" ? "No answer from Roblox: it may have worked. Check it before you try again" : answer?.kind === "limited" ? "Roblox is limiting requests" : `Roblox refused (${answer?.status ?? "?"})`;
    run[what === "done" || what === "unread" ? what : skip ? "skipped" : "failed"]++;
    on({ tradeId: d.tradeId, what });
    try { await io.log(what === "done" ? auditFor(d, "live", doneOutcome(direction)) : auditFor(d, "live", what === "unknown" ? what : "failed", undefined, why)); } catch { return end(what === "unknown" ? "unknown, log" : "log"); } // never act without a record
    if (what === "unknown") return end("unknown");
    if (answer?.kind === "limited") return end("limited");
  }
  return run;
}

export type Blocked = { blocked: Answer["kind"]; declined: "" | Step["what"] | "account" | "stopped" };
/** Block one person and, when asked, decline the trade it was about. */
export async function blockTrader(o: { seen: TradeDetail; decision: Decision; alsoDecline: boolean }, me: number, io: ActIO): Promise<Blocked> {
  const them = sidesOf(o.seen, me)?.theirs.user;
  if (!them || await io.viewer().catch(() => null) !== me) return { blocked: "account", declined: "" };
  const answer = await io.block(them.id, me).catch((): Answer => ({ kind: "unknown" }));
  const entry: AuditEntry = { at: new Date().toISOString(), tradeId: o.seen.id, userId: them.id, userName: them.displayName || them.name, mode: "live", outcome: "blocked", reasons: ["Blocked from the trade panel"], direction: "inbound" };
  if (answer.kind === "unknown") await io.log({ ...entry, outcome: "unknown", error: "No answer from Roblox: the block may have worked. Check it before you try again" }).catch(() => undefined);
  if (answer.kind !== "done") return { blocked: answer.kind, declined: "" };
  await io.log(entry).catch(() => undefined);
  if (!o.alsoDecline) return { blocked: "done", declined: "" };
  let what: Step["what"] = "failed";
  const run = await declineAll([{ seen: o.seen, decision: { ...o.decision, reasons: ["Declined together with the block"] } }], "inbound", me, io, (s) => { what = s.what; });
  return { blocked: "done", declined: !run.left ? what : run.why === "account" || run.why === "stopped" ? run.why : "failed" };
}
