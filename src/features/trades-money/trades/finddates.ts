// Looking for the day a trade was completed: first in the inbox, then in the Robux records. Reads as little as it can, and says so when
// Roblox stops it: "not found" only when it really looked.
import { matchMessage, matchRobux, ASKED_NEAR, type BalanceTx, type CompletedDate, type InboxMessage } from "./dates";
import type { TradeUser } from "../money/sum";

export type Pages = { inbox(n: number): Promise<{ list: InboxMessage[]; pages: number }>; robux(cursor: string): Promise<{ list: BalanceTx[]; next: string | null }> };
const MAX_ROBUX = 10;
const MAX_INBOX = 40; // months of a busy inbox, and still under a minute of requests
/** A trade's end that has an owner. The inbox and the Robux records write one end a moment apart; two trades can't be confirmed that fast. */
export type Taken = { user: number; /** When that trade was sent, in ms. */ sent: number; completed: string };
const SAME = 5_000;
const oldest = (l: readonly { created: string }[]) => Date.parse(l.at(-1)?.created ?? "") || Infinity;

/** The order to ask in: one person's trades together and the oldest first, so that each takes its own end. They wait for the place of the oldest one,
 *  so that a rate limit far back in the inbox comes after what the first pages can answer. */
export const inTurn = <T extends { user: { id: number } }>(newestFirst: readonly T[]): T[] => newestFirst.flatMap((t) => { const same = newestFirst.filter((x) => x.user.id === t.user.id); return same.at(-1) === t ? same.reverse() : []; });

/** Two trades with one person don't get the same end when the older one is asked first: `taken` are the ends already known, and each one found joins them.
 *  Only an older trade keeps a younger one from an end: the first end is the older one's more often than not.
 *  Its errors are the caller's: a rate limit must not read as "not found". `find` gives undefined when the records don't reach back far enough. */
export function dateFinder(pages: Pages, taken: readonly Taken[] = []): (t: { user: TradeUser; created: string }) => Promise<CompletedDate | null | undefined> {
  const inbox: InboxMessage[] = [], robux: BalanceTx[] = [];
  const ends = [...taken];
  let page = 0, total = Infinity, cursor = "", robuxPages = 0, robuxDone = false;
  return async ({ user, created }) => {
    const sent = Date.parse(created);
    if (!Number.isFinite(sent)) return null;
    while (page < Math.min(total, MAX_INBOX) && oldest(inbox) > sent - ASKED_NEAR) { const p = await pages.inbox(page++); inbox.push(...p.list); total = p.pages; }
    const free = <T extends { created: string; subject?: string }>(l: readonly T[]) => l.filter((x) => x.subject?.startsWith("You have") || !ends.some((e) => e.user === user.id && e.sent <= sent && Math.abs(Date.parse(e.completed) - Date.parse(x.created)) < SAME));
    const mine = (d: CompletedDate) => { ends.push({ user: user.id, sent, completed: d.completed }); return d; };
    const said = matchMessage(free(inbox), user.name, sent);
    if (said) return mine(said);
    while (!robuxDone && robuxPages < MAX_ROBUX && oldest(robux) > sent) {
      const p = await pages.robux(cursor);
      robuxPages++; robux.push(...p.list);
      if (p.next && p.next !== cursor) cursor = p.next; else robuxDone = true;
    }
    const paid = matchRobux(free(robux), user.id, sent);
    if (paid) return mine(paid);
    const allRead = (page >= total || oldest(inbox) <= sent - ASKED_NEAR) && (robuxDone || oldest(robux) <= sent);
    return allRead ? null : undefined;
  };
}
