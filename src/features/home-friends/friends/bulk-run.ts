// Removing several friends: who is on the list, and what to say after. The run itself is core's: one at a time, a fixed list, Stop before every request.
import type { BulkResult } from "../../../core/bulk";
import { NotDone } from "../data/outcome";
import { id as idOf, isObj, list, text } from "../data/read";

/** `flagged`: Roblox's own row says the account is banned or deleted. Names are often empty: ask for them by id. */
export type Friend = { id: number; name: string; displayName: string; flagged?: boolean };
export function normalizeFriends(raw: unknown): Friend[] {
  const seen = new Set<number>();
  return list(raw).filter(isObj).flatMap((f) => {
    const id = idOf(f["id"]), name = text(f["name"]);
    if (!id || seen.has(id)) return [];
    seen.add(id);
    return [{ id, name, displayName: text(f["displayName"]) || name, ...(f["isBanned"] === true || f["isDeleted"] === true ? { flagged: true } : {}) }];
  });
}
/** The people a confirm lists and a run acts on: picked ids that are in Roblox's own friends list, in its order. */
export function resolveSelection<F extends { id: number }>(friends: readonly F[], picked: Iterable<number>): F[] {
  const ids = new Set(picked);
  return friends.filter((f) => ids.has(f.id));
}

/** What to say when a run ended. `total`: how many the user confirmed. */
export function bulkSummary(all: readonly BulkResult<Friend["id"]>[], total: number): { text: string; good: boolean; /** Nobody knows about these. */ unclear: number[] } {
  const done = all.filter((r) => r.outcome.state === "done").length, unclear = all.filter((r) => r.outcome.state === "unknown").map((r) => r.item), refused = all.length - done - unclear.length, left = total - all.length;
  const why = all.map((r) => r.outcome).find((o) => o.state === "refused");
  const text = [`Removed ${done} of ${total}.`,
    unclear.length && `${unclear.length} may have worked: Roblox did not answer. Look at their profile before you try again.`,
    refused && `${refused} ${refused === 1 ? "was" : "were"} not removed. ${why?.state === "refused" ? new NotDone(why).message : ""}`,
    left > 0 && `Stopped before the last ${left}.`].filter(Boolean).join(" ").trim();
  return { text, good: done === total, unclear };
}
