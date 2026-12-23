// The friend requests you got, page by page. The dates under the cards and the panel share one list. Opening the panel loads it anew: some may have been answered since.
import { read, type Life } from "../../../core/net";
import { isObj, text } from "../data/read";
import { normalizeRequests, type FriendRequest } from "./requests-model";

export const MOST = 1000;
export type Inbox = { readonly all: readonly FriendRequest[]; /** Roblox has no more. */ readonly complete: boolean; /** We stop here: there may be more. */ readonly full: boolean };
let all: FriendRequest[] = [], next: string | null = "", running: Promise<Inbox> | null = null, turn = 0;
export const inbox = (): Inbox => ({ all, complete: next === null, full: all.length >= MOST });

/** From the top again: requests came in, or were answered. A page that is still on its way belongs to the old list. */
export const again = (): void => { all = []; next = ""; running = null; turn++; };

/** The next 100. Rejects when Roblox gives no list; calling it again goes on from the same place. */
export function moreRequests(life: Life): Promise<Inbox> {
  if (next === null || all.length >= MOST) return Promise.resolve(inbox());
  const mine = turn;
  return (running ??= (async () => {
    const page = await read(life, `https://friends.roblox.com/v1/my/friends/requests?limit=100&sortOrder=Desc${next ? `&cursor=${encodeURIComponent(next)}` : ""}`, {
      private: true, fresh: true, parse: (v) => { if (!isObj(v) || !Array.isArray(v["data"])) throw new Error("no list"); return { rows: normalizeRequests(v["data"]), next: text(v["nextPageCursor"]) || null }; },
    });
    if (mine !== turn) return inbox();
    const known = new Set(all.map((r) => r.id));
    all = [...all, ...page.rows.filter((r) => !known.has(r.id))]; next = page.next;
    return inbox();
  })().finally(() => { if (mine === turn) running = null; }));
}
