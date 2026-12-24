// Which trades are new and what became of the others. It only computes, for steps.ts, and nothing here or there ever answers a trade.
import { isObj } from "../lists/clean";
import { DAY, noteId, plain, posInt, rowsOf, type Note } from "./model";

/** Rows of one page. Saved states of 0.8.0 are judged by it. */
export const LIMIT = 25;
/** The two pages of 25 four times over: trades that wait for their result or lie below a page need room too. */
export const MAX_PENDING = 200;
/** At one try in 5 minutes: half an hour without an answer. */
export const MAX_TRIES = 6;
const LOOK_EVERY = 6; // checks: half an hour
const TTL = 14 * DAY;
const NOBODY = "Unknown user";

/** `tries`: the trade is over, and that often its result couldn't be read. `user`: the partner's id, only when Roblox left the name out. */
export type Pending = { id: number; dir: "in" | "out"; name: string; tries?: number; user?: number };
/** Counts are -1 while unknown. `wake` counts the checks. `cut`: the inbound list had more than one page when it was last read. */
export type TradeState = { ready: boolean; inCount: number; outCount: number; pending: Pending[]; wake: number; cut?: boolean };
export type TradeEvent = { kind: "new" | "completed" | "declined"; id: number; name: string; key: string; ttl: number; user?: number };
export const EMPTY_TRADES: TradeState = { ready: false, inCount: -1, outCount: -1, pending: [], wake: 0 };

const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
/** One waiting trade, or null when the id or the direction is none. */
function waiting(tradeId: unknown, dir: unknown, name: string, partner: unknown): Pending | null {
  const id = posInt(tradeId), user = posInt(partner);
  if (!id || (dir !== "in" && dir !== "out")) return null;
  const trade: Pending = { id, dir, name: name || NOBODY };
  if (user) trade.user = user;
  return trade;
}
function savedPending(r: unknown): Pending[] {
  const trade = isObj(r) ? waiting(r["id"], r["dir"], plain(r["name"]), r["user"]) : null;
  if (!trade) return [];
  const { tries } = r as Record<string, unknown>;
  return [whole(tries) ? { ...trade, tries } : trade];
}
export function readTrades(v: unknown): TradeState {
  if (!isObj(v)) return { ...EMPTY_TRADES, cut: false };
  const list = v["pending"], pending = Array.isArray(list) ? list.flatMap(savedPending) : [], count = (n: unknown) => whole(n) ? n : -1;
  return {
    ready: v["ready"] === true && Array.isArray(list), // without its list every waiting trade would be told as new
    inCount: count(v["inCount"]), outCount: count(v["outCount"]), pending, wake: whole(v["wake"]) ? v["wake"] : 0,
    cut: typeof v["cut"] === "boolean" ? v["cut"] : pending.filter((p) => p.dir === "in").length >= LIMIT,
  };
}
/** The rows of one page. */
export function parsePending(v: unknown, dir: Pending["dir"]): Pending[] {
  const page: Pending[] = [];
  for (const { id, user } of rowsOf(v) ?? []) {
    const partner = isObj(user) ? user : {}, name = plain(partner["displayName"]) || plain(partner["name"]);
    const trade = waiting(id, dir, name, name ? null : partner["id"]); // with a name nobody has to look it up
    if (trade) page.push(trade);
  }
  return page;
}
/** Does Roblox have more than this page? */
export function isCut(v: unknown): boolean {
  const next = isObj(v) ? v["nextPageCursor"] : null;
  return next === undefined ? (rowsOf(v) ?? []).length >= LIMIT : typeof next === "string" && next.length > 0;
}
/** Must the lists be read? Now and then also without a sign: one new and one finished trade leave the count as it was. */
export function needsReconcile(s: TradeState, inCount: number | null, outCount: number | null): boolean {
  const moved = (now: number | null, saved: number) => now !== null && now !== saved;
  const routine = s.wake > 0 && s.wake % LOOK_EVERY === 0;
  return routine || !s.ready || moved(inCount, s.inCount) || (s.outCount >= 0 && moved(outCount, s.outCount));
}

/** `cut`: the list just read goes on below. `gone`: over, look up how. `kept`: only out of sight, below the end of a cut list. */
export function diffTrades(prev: TradeState, current: readonly Pending[], cut: { in?: boolean; out?: boolean } = {}): { added: Pending[]; gone: Pending[]; kept?: Pending[] } {
  if (!prev.ready) return { added: [], gone: [] };
  const shown = new Set<number>(), lowest = { in: Infinity, out: Infinity };
  for (const { id, dir } of current) { shown.add(id); lowest[dir] = Math.min(lowest[dir], id); }
  const known = new Set<number>(), gone: Pending[] = [], kept: Pending[] = [];
  let newest = 0; // of a cut list: what comes up from below it is old
  for (const p of prev.pending) {
    known.add(p.id);
    if (prev.cut && p.dir === "in") newest = Math.max(newest, p.id);
    if (shown.has(p.id)) continue;
    const below = cut[p.dir] && p.tries === undefined && p.id < lowest[p.dir];
    (below ? kept : gone).push(p);
  }
  return { added: current.filter(({ id, dir }) => dir === "in" && id > newest && !known.has(id)), gone, kept };
}

/** What to tell of a trade, for one kind of news. */
const news = (kind: TradeEvent["kind"]) => (p: Pending): TradeEvent => {
  const e: TradeEvent = { kind, id: p.id, name: p.name, key: ["t", kind, p.id].join(":"), ttl: TTL };
  if (p.user) e.user = p.user;
  return e;
};
export const newTradeEvent = news("new");
const RESULTS = new Map<unknown, "completed" | "declined">([["Completed", "completed"], ["Declined", "declined"]]);
/** null: nothing to tell. Declining a trade I received is my own act. */
export function resolvedEvent(p: Pending, status: unknown): TradeEvent | null {
  const kind = RESULTS.get(status);
  return !kind || (kind === "declined" && p.dir === "in") ? null : news(kind)(p);
}
const WORDS: Record<TradeEvent["kind"], { title: string; says: (name: string) => string }> = {
  new: { title: "Trade received", says: (name) => `${name} wants to trade with you.` },
  completed: { title: "Trade accepted", says: (name) => `You and ${name} made a trade.` },
  declined: { title: "Trade turned down", says: (name) => `${name} said no to the trade you sent.` },
};
export const tradeNote = ({ kind, id, name }: TradeEvent, now: number): Note => ({ id: noteId("t", id, now), title: WORDS[kind].title, message: WORDS[kind].says(name) });
