// Looking for the day a trade was completed: first in the inbox, then in the Robux records. Reads as little as it can, and says so when
// Roblox stops it: "not found" only when it really looked. Order of the sources as in RoValra (GPL-3.0), see dates.ts.
import { matchMessage, matchRobux, type BalanceTx, type CompletedDate, type InboxMessage } from "./dates";
import type { TradeUser } from "../money/sum";

export type Pages = { inbox(n: number): Promise<{ list: InboxMessage[]; pages: number }>; robux(cursor: string): Promise<{ list: BalanceTx[]; next: string | null }> };
const MAX_INBOX = 50, MAX_ROBUX = 10, NEAR = 2 * 60_000;
const oldest = (l: readonly { created: string }[]) => Date.parse(l.at(-1)?.created ?? "") || Infinity;

/** Its errors are the caller's: a rate limit must not read as "not found". `find` gives undefined when the records don't reach back far enough. */
export function dateFinder(pages: Pages): (t: { user: TradeUser; created: string }) => Promise<CompletedDate | null | undefined> {
  const inbox: InboxMessage[] = [], robux: BalanceTx[] = [];
  let page = 0, total = Infinity, cursor = "", robuxPages = 0, robuxDone = false;
  return async ({ user, created }) => {
    const sent = Date.parse(created);
    if (!Number.isFinite(sent)) return null;
    while (page < Math.min(total, MAX_INBOX) && oldest(inbox) > sent - NEAR) { const p = await pages.inbox(page++); inbox.push(...p.list); total = p.pages; }
    const said = matchMessage(inbox, user.name, sent);
    if (said) return said;
    while (!robuxDone && robuxPages < MAX_ROBUX && oldest(robux) > sent) {
      const p = await pages.robux(cursor);
      robuxPages++; robux.push(...p.list);
      if (p.next && p.next !== cursor) cursor = p.next; else robuxDone = true;
    }
    const paid = matchRobux(robux, user.id, sent);
    if (paid) return paid;
    const allRead = (page >= total || oldest(inbox) <= sent - NEAR) && (robuxDone || oldest(robux) <= sent);
    return allRead ? null : undefined;
  };
}
