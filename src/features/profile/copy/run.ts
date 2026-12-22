// Copy outfit's purchases, one after the other, through the one payment gate. No window here: closing it, Stop and leaving the page all end `signal`.
import type { Ctx } from "../../../core";
import { payments, type BuyLine, type LineState, type RunResult } from "../../catalog-buying/public";

const WORD: Partial<Record<LineState, string>> = { unknown: "Check your inventory", failed: "Not bought" }; // the whole sentence stands below the totals
export type Ended = RunResult & { /** What to tell. */ text: string; bad: boolean };

/** Buys only after the user confirmed `lines`. Once `signal` ends, no purchase leaves; one that already left still tells its true end. */
export async function buyRun(page: Pick<Ctx, "signal">, lines: readonly BuyLine[], o: { viewer: number; signal: AbortSignal; say(key: string, state: LineState, text: string): void }): Promise<Ended> {
  // The gate's own requests get the signal too: the core looks at it right before a request leaves, after every check and lock of the gate.
  const signal = AbortSignal.any([page.signal, o.signal]), gate = await payments({ signal });
  const end = await gate.run(lines, { viewer: o.viewer, signal, progress(key, state, text) {
    if (state === "failed" && signal.aborted) o.say(key, "notsent", "Not bought"); else o.say(key, state, WORD[state] ?? text);
  } });
  if (signal.aborted) {
    end.stoppedByUser = true;
    // Its checks were cut off, so the gate's reason ("could not read…", "account changed") would be wrong. An unknown end keeps its warning.
    if (end.failed) { end.notSent.unshift(end.failed); end.failed = null; end.reason = "Stopped."; }
  }
  const had = end.skipped.length ? ` You already had ${end.skipped.length}.` : "";
  return { ...end, text: `Bought ${end.bought.length} of ${lines.length}.${had}${end.reason ? ` ${end.reason}` : ""}`, bad: !!(end.failed ?? end.unknown) };
}
