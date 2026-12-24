// Several of your own private servers on or off, after the confirm in bulkWindow.ts. Only `{ active }` is ever sent, never the renewal address.
import { bulk, type BulkResult } from "../../../core/bulk";
import { many } from "../../../core/format";
import { ApiError, read, write, type Life, type Outcome } from "../../../core/net";
import type { MyServer } from "./lists";
import { blocked, normalizePs, psUrl, type Ps } from "./model";

export type Switched = Outcome<unknown> | { state: "skipped"; text: string };
/** ms between two servers: a run of ten stays under ten seconds and well under Roblox's limit. */
const GAP = 800;

/** Why this server is not turned on, or "". `now`: how Roblox has it at this moment. */
function leftAlone(now: Ps | null, shown: MyServer): string {
  if (!now || now.id !== shown.id) return "Couldn't be read";
  if (blocked(now, { kind: "active", on: true })) return "Expired: renew it first";
  if (now.sub.priceChanged) return "Its price changed: renew it first";
  if (now.active) return "Already active";
  return now.sub.price === (shown.price ?? 0) ? "" : `Its price ${Number.isNaN(now.sub.price) ? "is unknown" : "changed"}: look at it first`; // unknown in the confirm: no price was agreed to
}

export function switchAll(life: Life, me: number, list: readonly MyServer[], on: boolean, o: { gap?: number; each(s: MyServer, r: Switched): void; wait?(seconds: number): void }): Promise<BulkResult<MyServer>[] | null> {
  const end = new AbortController(), run: Life = { signal: AbortSignal.any([life.signal, end.signal]) }, skipped = new Map<MyServer, string>();
  const refused = (why: "cancelled" | "rate", retryAfter: number | null = null): Outcome<unknown> => ({ state: "refused", why, status: why === "rate" ? 429 : 0, retryAfter });
  const step = async (s: MyServer): Promise<Outcome<unknown>> => {
    if (on) {
      let now: Ps | null = null;
      try { now = await read(run, psUrl(s.id), { parse: normalizePs, fresh: true, private: true, retry: false }); }
      catch (e) { if (e instanceof ApiError && e.status === 429) return refused("rate", e.retryAfter); }
      if (run.signal.aborted) return refused("cancelled");
      const why = leftAlone(now, s);
      if (why) { skipped.set(s, why); return { state: "done", value: null }; } // for the run it is over; told as skipped below
    }
    return write(run, psUrl(s.id), { as: me, method: "PATCH", body: { active: on } });
  };
  return bulk(run, list, step, { as: me, gap: o.gap ?? GAP, ...(o.wait ? { onWait: o.wait } : {}), onResult({ item, outcome }) {
    const text = skipped.get(item);
    o.each(item, text === undefined ? outcome : { state: "skipped", text });
    if (on && outcome.state === "unknown" && item.price) end.abort(); // it may have worked, and Robux are near: no further one on a guess
  } });
}

/** One line about the whole run. Every kind of refusal is told, not only the first: they say different things about what was sent. */
export function summary(ends: readonly Switched[], total: number, on: boolean): string {
  const count = (state: Switched["state"]) => ends.filter((r) => r.state === state).length, unknown = count("unknown"), skipped = count("skipped");
  const why = new Map<string, number>();
  for (const r of ends) if (r.state === "refused") why.set(r.why, (why.get(r.why) ?? 0) + 1);
  const words = (kind: string, n: number) => kind === "account" ? "You are no longer logged in to the same Roblox account." : kind === "challenge" ? "Roblox wants to check that it is you: use Roblox's own page."
    : kind === "rate" ? "Roblox is limiting requests. Try again in a few minutes." : kind === "unchecked" ? `Couldn't check who is logged in, so nothing was sent for ${n}.` : `Roblox refused ${n}.`;
  const unsent = total - ends.length + (why.get("account") ?? 0); // the one that met the other account was not sent either
  return [`Turned ${on ? "on" : "off"} ${count("done")} of ${many(total, "private server")}.`, unknown && `${unknown} may have worked: Roblox did not answer.`, skipped && `${skipped} skipped.`,
    ...[...why].map(([kind, n]) => words(kind, n)), unsent && `${unsent} not sent.`].filter(Boolean).join(" ");
}
