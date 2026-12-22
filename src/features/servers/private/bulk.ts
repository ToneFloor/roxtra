// CHANGES THE ACCOUNT: turning several of your own private servers on or off. Called after the confirm, with the servers it listed.
// Derived from RoValra (GPL-3.0) src/content/features/profile/privateserver.js @4c2206d, https://github.com/NotValra/RoValra. Written new for Roxtra.
import { bulk, type BulkResult } from "../../../core/bulk";
import { ApiError, read, write, type Life, type Outcome } from "../../../core/net";
import type { MyServer } from "./lists";
import { blocked, normalizePs, psUrl, type Ps } from "./model";

export type Switched = Outcome<unknown> | { state: "skipped"; text: string };
type Refused = Extract<Outcome<unknown>, { state: "refused" }>;
const no = (why: Refused["why"], status = 0, retryAfter: number | null = null): Refused => ({ state: "refused", why, status, retryAfter });

/** One at a time. Before turning one on it is read again: an expired one would need a renewal, and that costs Robux, so it is left alone. Only the
 *  switch itself is ever sent, never the subscription. The same for one whose price is not the one the confirm showed. No answer for a paid one ends
 *  the run. `each` hears every end; `why` says what was skipped. null: another run is going. */
export function switchAll(life: Life, me: number, list: readonly MyServer[], on: boolean, o: { gap?: number; each(s: MyServer, r: Switched): void; wait?(seconds: number): void }): Promise<BulkResult<MyServer>[] | null> {
  const skipped = new Map<number, string>(), lost = new AbortController();
  return bulk({ signal: AbortSignal.any([life.signal, lost.signal]) }, list, async (s) => {
    if (on) {
      let now: Ps | null;
      try { now = await read(life, psUrl(s.id), { private: true, fresh: true, retry: false, parse: normalizePs }); }
      catch (e) { if ((e as Error).name === "AbortError") throw e; if (e instanceof ApiError && e.status === 429) return no("rate", 429, e.retryAfter); now = null; }
      const stop = !now || now.id !== s.id ? "Could not be read" : blocked(now, { kind: "active", on }) ? "Expired: renew it first" : now.sub.priceChanged ? "Its price changed: renew it first" : now.active ? "Already on" : now.sub.price !== (s.price ?? 0) ? "Its price changed: look at it first" : "";
      if (stop) { skipped.set(s.id, stop); return no("answer"); }
    }
    return write(life, psUrl(s.id), { as: me, method: "PATCH", body: { active: on } });
  }, { as: me, gap: o.gap ?? 800, ...(o.wait ? { onWait: o.wait } : {}), onResult: ({ item, outcome }) => { if (on && item.price && outcome.state === "unknown") lost.abort(); const text = skipped.get(item.id); o.each(item, text ? { state: "skipped", text } : outcome); } });
}

/** What happened, in one line. `total`: how many the user said yes to. */
export function summary(ends: readonly Switched[], total: number, on: boolean): string {
  const n = (s: Switched["state"]) => ends.filter((e) => e.state === s).length, done = n("done"), refused = ends.find((e) => e.state === "refused"), left = total - ends.length;
  return [`Turned ${on ? "on" : "off"} ${done} of ${total}.`,
    n("unknown") && `${n("unknown")} may have worked: Roblox did not answer.`, n("skipped") && `${n("skipped")} skipped.`,
    refused?.state === "refused" && (refused.why === "account" ? "Your Roblox account changed." : refused.why === "challenge" ? "Roblox wants to check that it is you: use Roblox's own page." : refused.why === "rate" ? "Roblox asks you to wait a few minutes." : `Roblox refused ${n("refused")}.`),
    left > 0 && `${left} not sent.`].filter(Boolean).join(" ");
}
