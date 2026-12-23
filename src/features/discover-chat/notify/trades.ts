// Trades: which are new, which are over, and what became of them. No chrome.*, no network.
import { isObj } from "../lists/clean";
import { DAY, noteId, plain, posInt, rowsOf, type Note } from "./model";

export const LIMIT = 25, MAX_PENDING = 100, MAX_TRIES = 6;
/** `tries`: it is over, and this often its result could not be read. `user`: Roblox left the name out, so whoever shows it asks for it by this id. */
export type Pending = { id: number; dir: "in" | "out"; name: string; tries?: number; user?: number };
/** `cut`: the inbound list was longer than one page when it was read last. 0.8.0 did not store it. */
export type TradeState = { ready: boolean; inCount: number; outCount: number; pending: Pending[]; wake: number; cut?: boolean };
export type TradeEvent = { kind: "new" | "completed" | "declined"; id: number; name: string; key: string; ttl: number; user?: number };
export const EMPTY_TRADES: TradeState = { ready: false, inCount: -1, outCount: -1, pending: [], wake: 0 };

export function readTrades(v: unknown): TradeState {
  const s = isObj(v) ? v : {}, n = (k: string, or: number) => typeof s[k] === "number" ? s[k] : or;
  const pending = (Array.isArray(s["pending"]) ? s["pending"] : []).filter((p): p is Pending => isObj(p) && posInt(p["id"]) > 0 && (p["dir"] === "in" || p["dir"] === "out"));
  return { ready: s["ready"] === true, inCount: n("inCount", -1), outCount: n("outCount", -1), pending, wake: n("wake", 0), cut: typeof s["cut"] === "boolean" ? s["cut"] : pending.filter((p) => p.dir === "in").length >= LIMIT };
}

export const parsePending = (v: unknown, dir: Pending["dir"]): Pending[] => (rowsOf(v) ?? []).flatMap((t) => {
  const id = posInt(t["id"]), u = isObj(t["user"]) ? t["user"] : {}, name = plain(u["displayName"], 40) || plain(u["name"], 40), user = posInt(u["id"]);
  return id ? [{ id, dir, name: name || "Someone", ...(!name && user ? { user } : {}) }] : [];
}).slice(0, 50);
/** Roblox has more trades than this page shows. */
export function isCut(v: unknown): boolean {
  if (!isObj(v)) return false;
  const next = v["nextPageCursor"];
  return next === undefined ? (rowsOf(v)?.length ?? 0) >= LIMIT : typeof next === "string" && next !== "";
}

/** The lists are read when nothing is known, a count moved, or every 6th time (one new and one finished trade leave the count as it was). */
export function needsReconcile(s: TradeState, inCount: number | null, outCount: number | null, every = 6): boolean {
  return !s.ready || (inCount !== null && inCount !== s.inCount) || (outCount !== null && s.outCount >= 0 && outCount !== s.outCount) || (s.wake > 0 && s.wake % every === 0);
}

/** With a cut-off list, a trade that is not in it says nothing: it may only be further down.
 *  - older than the oldest row shown: not gone, just out of sight (`kept`), unless we know it is over
 *  - older than the newest one we knew: it moved up into sight, so it is not new */
export function diffTrades(prev: TradeState, current: readonly Pending[], cut: { in?: boolean; out?: boolean } = {}): { added: Pending[]; gone: Pending[]; kept?: Pending[] } {
  if (!prev.ready) return { added: [], gone: [] };
  const now = new Set(current.map((p) => p.id)), had = new Set(prev.pending.map((p) => p.id));
  const oldest = (dir: Pending["dir"]) => Math.min(...current.filter((p) => p.dir === dir).map((p) => p.id));
  const newest = prev.cut ? Math.max(0, ...prev.pending.filter((p) => p.dir === "in").map((p) => p.id)) : 0;
  const missing = prev.pending.filter((p) => !now.has(p.id)), below = (p: Pending) => !!cut[p.dir] && p.tries === undefined && p.id < oldest(p.dir);
  return { added: current.filter((p) => p.dir === "in" && !had.has(p.id) && p.id > newest), gone: missing.filter((p) => !below(p)), kept: missing.filter(below) };
}

const event = (kind: TradeEvent["kind"], p: Pending): TradeEvent => ({ kind, id: p.id, name: p.name, key: `t:${kind}:${p.id}`, ttl: 14 * DAY, ...(p.user ? { user: p.user } : {}) });
export const newTradeEvent = (p: Pending): TradeEvent => event("new", p);
/** Declining a trade someone sent me is my own doing: silent. */
export const resolvedEvent = (p: Pending, status: unknown): TradeEvent | null => status === "Completed" ? event("completed", p) : status === "Declined" && p.dir === "out" ? event("declined", p) : null;

export function tradeNote(e: TradeEvent, now: number): Note {
  const [title, message] = e.kind === "new" ? ["New trade", `${e.name} sent you a trade`] as const : e.kind === "completed" ? ["Trade completed", `Your trade with ${e.name} went through`] as const : ["Trade declined", `${e.name} declined your trade`] as const;
  return { id: noteId("t", e.id, now), title, message };
}
