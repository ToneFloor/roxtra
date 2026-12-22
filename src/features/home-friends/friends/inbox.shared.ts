// The friend requests you got, page by page. The dates under the cards and the panel share one list, so nothing is loaded twice.
import { read, type Life } from "../../../core/net";
import { isObj, text } from "../data/read";
import { normalizeRequests, type FriendRequest } from "./requests-model";

export const MOST = 1000;
export type Inbox = { readonly all: readonly FriendRequest[]; /** Roblox has no more. */ readonly complete: boolean; /** We stop here: there may be more. */ readonly full: boolean };
let all: FriendRequest[] = [], next: string | null = "", running: Promise<Inbox> | null = null;
export const inbox = (): Inbox => ({ all, complete: next === null, full: all.length >= MOST });

/** Look from the top again: requests may have come in. What is known stays. */
export const again = (): void => { if (next === null) next = ""; };

/** The next 100. Rejects when Roblox gives no list; calling it again goes on from the same place. */
export function moreRequests(life: Life): Promise<Inbox> {
  if (next === null || all.length >= MOST) return Promise.resolve(inbox());
  return (running ??= (async () => {
    const page = await read(life, `https://friends.roblox.com/v1/my/friends/requests?limit=100&sortOrder=Desc${next ? `&cursor=${encodeURIComponent(next)}` : ""}`, {
      private: true, maxAge: 0, parse: (v) => { if (!isObj(v) || !Array.isArray(v["data"])) throw new Error("no list"); return { rows: normalizeRequests(v["data"]), next: text(v["nextPageCursor"]) || null }; },
    });
    const known = new Set(all.map((r) => r.id));
    all = [...all, ...page.rows.filter((r) => !known.has(r.id))]; next = page.next;
    return inbox();
  })().finally(() => { running = null; }));
}
