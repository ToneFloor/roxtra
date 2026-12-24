// The friend requests you got, page by page. The dates under the cards and the panel share one list. Opening the panel loads it anew: some may have been answered since.
import { read, type Life } from "../../../core/net";
import { isObj, once, text } from "../data/read";
import { normalizeRequests, type FriendRequest } from "./requests-model";

export const MOST = 1000;
export type Inbox = { readonly all: readonly FriendRequest[]; /** Roblox has no more. */ readonly complete: boolean; /** We stop here: there may be more. */ readonly full: boolean };
let all: FriendRequest[] = [], next: string | null = "", full = false, running: Promise<Inbox> | null = null, turn = 0;
const from = new Map<number, string>(); // person -> the cursor of the page they came with
export const inbox = (): Inbox => ({ all, complete: next === null, full });

/** From the top again: requests came in, or were answered. A page that is still on its way belongs to the old list. */
export const again = (): void => { all = []; next = ""; full = false; running = null; turn++; };
/** The same for a window that opens or an empty list: a first page that is still on its way is new enough. */
export const anew = (): void => { if (!running || next !== "") again(); };

type Page = { rows: FriendRequest[]; next: string | null };
/** 100 requests. A cursor names the request before the page, so it gives the same page also after others were answered. */
const ask = async (life: Life, cursor: string): Promise<Page> => {
  const page = await read(life, `https://friends.roblox.com/v1/my/friends/requests?limit=100&sortOrder=Desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, {
    private: true, fresh: true, parse: (v) => { if (!isObj(v) || !Array.isArray(v["data"])) throw new Error("no list"); return { rows: normalizeRequests(v["data"]), next: text(v["nextPageCursor"]) || null }; },
  });
  for (const r of page.rows) from.set(r.id, cursor);
  return page;
};

/** The next 100. Rejects when Roblox gives no list; calling it again goes on from the same place. */
export function moreRequests(life: Life): Promise<Inbox> {
  if (next === null || full) return Promise.resolve(inbox());
  const mine = turn;
  return (running ??= ask(life, next).then((page) => {
    if (mine === turn) { all = once([...all, ...page.rows], (r) => r.id); next = page.next; full = all.length >= MOST; }
    return inbox();
  }).finally(() => { if (mine === turn) running = null; }));
}

const same = (r: FriendRequest) => `${r.id} ${r.sentAt}`; // a request that was sent anew stands at the top, not where the old one was
/** Is the first of `who` still waiting? Reads their page again, and on from there only while that is not clear: new requests push the others down. Whoever stood in that part and
 *  is not there any more leaves the list, new requests come in. Gives back those of `who` who stand in another part. Rejects, and changes nothing, when Roblox gives no list. */
export const recheck = (life: Life, who: readonly number[]): Promise<number[]> => { const mine = line.then(() => compare(life, who)); line = mine.catch(() => {}); return mine; };
let line: Promise<unknown> = Promise.resolve(); // one after the other: each counts places in the list that the one before left
async function compare(life: Life, who: readonly number[]): Promise<number[]> {
  const mine = turn, place = new Map(all.map((r, i) => [r.id, i])), first = who.find((i) => place.has(i));
  if (first === undefined) return [];
  const top = from.get(first)!, start = all.findIndex((r) => from.get(r.id) === top), came: FriendRequest[] = [];
  for (let cursor: string | null = top, left = MOST / 100; cursor !== null && left > 0; left--) {
    const page: Page = await ask(life, cursor);
    if (mine !== turn) break;
    came.push(...page.rows); cursor = page.next;
    const there = new Set(came.map(same));
    let end = all.length; // Roblox's list ends here, so ours does too. Else: we read past everybody before the last one we know
    if (cursor !== null) while (end > 0 && !there.has(same(all[end - 1]!))) end--;
    if (end <= place.get(first)!) continue;
    all = once([...all.slice(0, start), ...came, ...all.slice(end)], (r) => r.id);
    return who.filter((i) => { const n = place.get(i); return n !== undefined && (n < start || n >= end); });
  }
  return [];
}
