// The background checks themselves. Each one reads what it knew, asks Roblox, saves, and only then shows something. No timers here: tick.ts.
import { change, load } from "../lists/keep";
import { ApiError } from "../../../core/net";
import { must } from "../net";
import { appendLog, diffPresence, friendNote, logRowsFor, mergeNames, recordLastSeen, watchList, type Names } from "./friends";
import { INBOX, messageNote, needsInbox, newMessages, parseInbox, readMsgState, UNREAD } from "./inbox";
import { cleanCreators, cleanWatches, creatorKey, creatorSearchUrl, diffItem, diffReleases, indexDetails, itemAlerts, itemKey, itemNote, itemsBody, parseReleases, releaseNote, snapOf, type ItemSnap, type ItemType, type ReleaseEvent } from "./items";
import { DAY, dedupe, K, parseCount, rowsOf, type Note } from "./model";
import { diffTrades, isCut, LIMIT, MAX_PENDING, MAX_TRIES, needsReconcile, newTradeEvent, parsePending, readTrades, resolvedEvent, tradeNote, type Pending, type TradeEvent, type TradeState } from "./trades";
import { show, type Job } from "./show";

const TRADES = "https://trades.roblox.com/v1/trades", DETAILS = "https://catalog.roblox.com/v1/catalog/items/details", USERS = "https://users.roblox.com/v1/users";
const LOOKUPS = 5; // finished trades looked up per wake
const obj = (v: unknown): Record<string, unknown> => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
export type Check = Job & { /** Right before saving. Rejects with Switched when what Roblox said can be about another account. */ same(): Promise<void> };
export class Switched extends Error {}
/** Another account, signed out or too many requests: no use in asking the same place again now. */
const stops = (e: unknown): boolean => e instanceof Switched || e instanceof ApiError && (e.status === 401 || e.status === 429);

// ── friends: no request of their own, they ride on the playtime check ──
/** Who to ask about besides me. */
export async function friendIds({ user, get }: Pick<Job, "user" | "get">): Promise<number[]> {
  if (!get("notify.friends")) return [];
  const got = await load(user, K.extra, K.pins);
  return watchList(got[K.extra], got[K.pins], get("notify.friendsPinned"));
}
/** Names by user id: those we know, the rest from Roblox. Someone it gives no answer for is not in there. */
async function namesOf(job: Job, ids: readonly number[]): Promise<Names> {
  if (!ids.length) return {};
  const names = obj((await chrome.storage.local.get(K.names))[K.names]) as Names, unknown = [...new Set(ids)].filter((id) => !names[id]);
  const more = unknown.length ? await job.ask(USERS, { userIds: unknown, excludeBannedUsers: false }).catch(() => null) : null;
  if (!more) return names;
  const all = mergeNames(names, more);
  await chrome.storage.local.set({ [K.names]: all });
  return all;
}
export async function friends(job: Job, answer: unknown, ids: readonly number[]): Promise<void> {
  const { user, now, get } = job, keys = [K.lastSeen, K.pres, K.seen];
  let fresh: ReturnType<typeof diffPresence>["events"] = [];
  await change(user, keys, (had) => {
    const { next, events } = diffPresence(had[K.pres], answer, ids, { online: get("notify.friendEvents") === "both" }), d = dedupe(events, had[K.seen], now);
    fresh = d.fresh;
    return { [K.pres]: next, [K.lastSeen]: recordLastSeen(had[K.lastSeen], answer, ids, now), ...(events.length ? { [K.seen]: d.seen } : {}) };
  });
  if (!fresh.length) return;
  const names = await namesOf(job, fresh.map((e) => e.id)); // without one the pop-up says "User 123"
  // the names took a while: add to what the log is now, so rows deleted meanwhile stay gone
  await change(user, [K.log], (had) => ({ [K.log]: appendLog(had[K.log], logRowsFor(fresh, names, now), now) }));
  await show(job, "friend", fresh.map((e) => friendNote(e, names, now)));
}

// ── trades ──
export async function trades(job: Check): Promise<void> {
  const { user, now, ask } = job, was = readTrades((await load(user, K.trades))[K.trades]), wake = (was.wake + 1) % 1_000_000;
  const inCount = must(parseCount(await ask(`${TRADES}/Inbound/count`)), "trade count"); // there is no Outbound/count: Roblox answers 400
  const list = async (dir: "Inbound" | "Outbound") => {
    const page = await ask(`${TRADES}/${dir}?limit=${LIMIT}&sortOrder=Desc`);
    must(rowsOf(page), "trade list");
    return { rows: parsePending(page, dir === "Inbound" ? "in" : "out"), cut: isCut(page) };
  };
  const again = needsReconcile({ ...was, wake }, inCount, null), inbound = again ? await list("Inbound") : { rows: was.pending.filter((p) => p.dir === "in"), cut: false }, outbound = await list("Outbound");
  const current = [...inbound.rows, ...outbound.rows], { added, gone, kept = [] } = diffTrades(was, current, { in: inbound.cut, out: outbound.cut });
  const events: TradeEvent[] = added.map(newTradeEvent), carry: Pending[] = [];
  let stop: unknown;
  for (const [i, p] of gone.entries()) {
    const tries = p.tries ?? 0;
    if (stop || i >= LOOKUPS) { carry.push({ ...p, tries }); continue; }
    try { const e = resolvedEvent(p, obj(await ask(`${TRADES}/${p.id}`))["status"]); if (e) events.push(e); }
    catch (e) { if (stops(e)) { stop = e; carry.push({ ...p, tries }); } else if (tries + 1 < MAX_TRIES) carry.push({ ...p, tries: tries + 1 }); }
  }
  await job.same();
  let fresh: TradeEvent[] = [];
  await change(user, [K.trades, K.seenTrades], (had) => {
    const d = dedupe(events, had[K.seenTrades], now), next: TradeState = { ready: true, inCount: carry.length ? -1 : inCount, outCount: was.outCount, pending: [...current, ...carry, ...kept].slice(0, MAX_PENDING), wake, cut: again ? inbound.cut : !!was.cut };
    fresh = d.fresh;
    return { [K.trades]: next, [K.seenTrades]: d.seen };
  });
  const names = await namesOf(job, fresh.flatMap((e) => e.user ?? [])); // the trade list leaves some names out
  await show(job, "trade", fresh.map((e) => tradeNote({ ...e, name: names[e.user ?? 0]?.n ?? e.name }, now)));
  if (stop) throw stop;
}

// ── new messages ──
export async function inbox(job: Check): Promise<void> {
  const { user, now, ask, get } = job, was = readMsgState((await load(user, K.msg))[K.msg]), wake = (was.wake + 1) % 1_000_000;
  const count = must(parseCount(await ask(UNREAD)), "unread count");
  if (!needsInbox(was, count, wake)) { await job.same(); await change(user, [K.msg], () => ({ [K.msg]: { ...was, count, wake } })); return; }
  const { fresh, seen } = newMessages(was, must(parseInbox(await ask(INBOX)), "inbox"), get("notify.trades"));
  await job.same();
  await change(user, [K.msg], () => ({ [K.msg]: { ready: true, count, seen, wake } }));
  await show(job, "message", fresh.map((m) => messageNote(m, now)));
}

// ── watched items and creators ──
async function tell(job: Check, seenKey: string, from: readonly { id: number; type: ItemType; name: string }[], notes: readonly Note[], save: Record<string, unknown>): Promise<void> {
  await job.same();
  const rows = from.map(({ id, type, name }, i) => ({ t: job.now, id, type, name, message: notes[i]!.message }));
  await change(job.user, [K.alerts, seenKey, ...Object.keys(save)], (had) => ({ ...save, ...(rows.length ? { [K.alerts]: [...rows, ...itemAlerts(had[K.alerts], job.now)].slice(0, 100) } : {}) }));
  await show(job, "item", notes);
}
async function prices(job: Check): Promise<void> {
  const { user, now, ask } = job, got = await load(user, K.items, K.snaps, K.seenItems), watched = cleanWatches(got[K.items]);
  if (!watched.length) return;
  const answer = await ask(DETAILS, itemsBody(watched));
  must(rowsOf(answer), "item details");
  const rows = indexDetails(answer), old = obj(got[K.snaps]) as Record<string, ItemSnap>, next: Record<string, ItemSnap> = {};
  const events = watched.flatMap((w) => {
    const k = itemKey(w), cur = snapOf(rows.get(k));
    if (cur ?? old[k]) next[k] = (cur ?? old[k])!; // not in the answer: what we knew still stands
    return cur ? diffItem(w, old[k], cur) : [];
  });
  const d = dedupe(events, got[K.seenItems], now);
  await tell(job, K.seenItems, d.fresh, d.fresh.map((e) => itemNote(e, now)), { [K.snaps]: next, [K.seenItems]: d.seen });
}
async function releases(job: Check): Promise<void> {
  const { user, now, ask } = job, got = await load(user, K.creators, K.known, K.seenReleases), creators = cleanCreators(got[K.creators]);
  if (!creators.length) return;
  const old = obj(got[K.known]), next: Record<string, unknown> = {}, events: ReleaseEvent[] = [];
  let stop: unknown, failed: unknown, bad = 0;
  for (const c of creators) {
    const k = creatorKey(c);
    if (Array.isArray(old[k])) next[k] = old[k];
    if (stop) continue;
    try {
      const d = diffReleases(old[k], must(parseReleases(await ask(creatorSearchUrl(c))), "creator search"), Math.max(c.added, now - 30 * DAY));
      next[k] = d.known; events.push(...d.events);
    } catch (e) { bad++; failed = e; if (stops(e)) stop = e; } // one creator's odd answer doesn't hold up the others
  }
  const d = dedupe(events, got[K.seenReleases], now);
  await tell(job, K.seenReleases, d.fresh, d.fresh.map((e) => releaseNote(e, now)), { [K.known]: next, [K.seenReleases]: d.seen });
  if (stop ?? bad === creators.length) throw stop ?? failed; // none could be asked: say so and wait
}
export async function items(job: Check): Promise<void> {
  let failed: unknown;
  try { await prices(job); } catch (e) { if (stops(e)) throw e; failed = e; }
  if (job.get("notify.newReleases")) await releases(job);
  if (failed) throw failed;
}
