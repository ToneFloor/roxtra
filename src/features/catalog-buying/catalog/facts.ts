// What a Marketplace card needs to know about its item: do I own it, how many are left, who made it, what it cost. One lookup answers all four.
// Pure except for `io`: the queue, retries and ages run in a test.
import { AGAIN, passes } from "../../../core/again";
import { number } from "../../../core/format";
import { cardItem, itemKey, parseDetails, wasPrice } from "../../items/public";
import { posInt, row } from "../buy/offer";

export { cardItem, itemKey };
export type Left = { left: number; total: number };
export type Maker = { id: number; type: "User" | "Group"; name: string };
export type Facts = { owned?: boolean; left?: Left | null; maker?: Maker | null; /** An off-sale item's last price. */ was?: number | null };
export type Need = keyof Facts;

const LIMITED = /^(Collectible|Limited|LimitedUnique)$/;
const count = (v: unknown): number | null => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null;
export function leftOf(r: Record<string, unknown>): Left | null {
  const kinds = r["itemRestrictions"], left = count(r["unitsAvailableForConsumption"]), total = count(r["totalQuantity"]);
  return Array.isArray(kinds) && kinds.some((k) => LIMITED.test(String(k))) && left !== null && total && left <= total ? { left, total } : null;
}
export const leftText = (l: Left): string => l.left === 0 ? "Sold out" : `${number(l.left)} left`;

/** POST catalog/v1/catalog/items/details: "Asset:1" to its facts. `owned` is only there when Roblox sent it. */
export function readFacts(json: unknown): Map<string, Facts> {
  const data = row(json)?.["data"], out = new Map<string, Facts>();
  if (!Array.isArray(data)) throw new Error("not a list of items");
  for (const x of data) {
    const d = parseDetails(x), r = row(x), id = posInt(r?.["id"]), who = posInt(r?.["creatorTargetId"]);
    if (!r || !id) continue;
    out.set(itemKey({ type: r["itemType"] === "Bundle" ? "Bundle" : "Asset", id }), { left: leftOf(r), was: d && wasPrice(d), ...(typeof r["owned"] === "boolean" ? { owned: r["owned"] } : {}),
      maker: who ? { id: who, type: r["creatorType"] === "Group" || r["creatorType"] === 2 ? "Group" : "User", name: typeof r["creatorName"] === "string" ? r["creatorName"].slice(0, 80) : "" } : null });
  }
  return out;
}

// ── the tab's memory of what is owned (sessionStorage "rx.btr.owned", the shape of 0.8.0). It only decides ticks, never a purchase. ──
export const AGE = 10 * 60_000;
type Owned = Map<string, { owned: boolean; at: number }>;
export function readOwned(raw: string | null, uid: number, now: number): Owned {
  const out: Owned = new Map();
  let c: Record<string, unknown> | null = null;
  try { c = row(JSON.parse(raw ?? "null")); } catch { /* not ours */ }
  const at = c?.["at"], v = row(c?.["v"]);
  if (!v || c?.["uid"] !== uid || typeof at !== "number" || at > now || now - at > AGE) return out;
  for (const [k, owned] of Object.entries(v).slice(0, 2000)) if (/^(Asset|Bundle):\d{1,20}$/.test(k) && typeof owned === "boolean") out.set(k, { owned, at });
  return out;
}
/** `at` is the oldest entry's time, so nothing in it outlives its ten minutes. Only a yes: Roblox's own Buy button tells us nothing, so the next page asks again. */
export function writeOwned(all: Owned, uid: number, now: number): string {
  const keep = [...all].filter(([, e]) => e.owned && now - e.at < AGE).sort((a, b) => b[1].at - a[1].at).slice(0, 2000);
  return JSON.stringify({ uid, at: Math.min(now, ...keep.map(([, e]) => e.at)), v: Object.fromEntries(keep.map(([k, e]) => [k, e.owned])) });
}

export interface FactsIO {
  /** At most 120 items. `again`: past an answer that is kept. Rejects on failure, with `retryAfter` (s) when Roblox said how long to wait. */
  ask(items: { itemType: string; id: number }[], again: boolean): Promise<Map<string, Facts>>;
  /** One item, for where Roblox leaves `owned` out of its list. */
  owns(uid: number, key: string): Promise<boolean>;
  now(): number;
  after(ms: number, run: () => void): void;
  store: { get(): string | null; set(v: string): void };
}
const MAX = 120, TRIES = 3, SINGLE = 60, NO = 60_000; // NO: how long a "no" counts for a card in view

/** `changed(keys)` after every answer. */
export function createFacts(io: FactsIO, changed: (keys: readonly string[]) => void) {
  const known = new Map<string, Facts>(), when = new Map<string, number>(), queue = new Map<string, number>(), asked = new Set<string>(), owning = new Set<string>(), alone = new Set<string>(); // owning: a tick waits for it, so it may cost a request of its own. alone: waits for that request
  let owned: Owned = new Map(), uid: number | null = null, timer = false, busy = false, singles = SINGLE, single = false, lost = 0;

  const get = (key: string): Facts => {
    const o = owned.get(key);
    return { ...known.get(key), owned: o && io.now() - o.at < AGE ? o.owned : undefined };
  };
  const wake = (ms: number) => { if (timer) return; timer = true; io.after(ms, () => { timer = false; void flush(); }); };

  async function flush(): Promise<void> {
    if (busy || !queue.size) return;
    busy = true;
    const me = uid, from = io.now(), batch = [...queue].slice(0, MAX), keys = batch.map(([k]) => k);
    for (const k of keys) queue.delete(k);
    let wait = 50;
    try {
      const got = await io.ask(keys.map((k) => ({ itemType: k.split(":")[0]!, id: Number(k.split(":")[1]) })), keys.some((k) => owned.has(k)));
      for (const k of keys) {
        const f = got.get(k);
        if (me && uid === me && owning.has(k)) { asked.add(k); if (got.size && f?.owned === undefined) alone.add(k); } // logged out: whether it is owned was never answered
        known.set(k, { left: f?.left ?? null, maker: f?.maker ?? null, was: f?.was ?? null }); when.set(k, io.now()); // Roblox knows nothing about it: asked once
        if (me && uid === me && f?.owned !== undefined) own(k, f.owned, from);
      }
      changed(keys);
      save();
      void oneByOne();
    } catch (e) {
      const s = (e as { retryAfter?: number }).retryAfter ?? 0, tries = Math.max(...batch.map(([, n]) => n)) + 1;
      wait = Math.max(s * 1000, 2000 * 2 ** Math.min(tries - 1, 2));
      const put = (k: string, n: number) => { if (!queue.has(k)) queue.set(k, n + 1); };
      if ((e as Error).name !== "AbortError") for (const [k, n] of batch) if (n + 1 < TRIES) put(k, n);
      // the quick tries are used up: twice more, later, without holding up the cards that come meanwhile
      if (passes(e)) for (const [i, ms] of AGAIN.entries()) { const left = batch.filter(([, n]) => n + 1 === TRIES + i); if (left.length) io.after(Math.max(s * 1000, ms), () => { for (const [k, n] of left) put(k, n); wake(50); }); }
    }
    busy = false;
    if (queue.size) wake(wait);
  }
  /** Those whose `owned` the list left out. One run at a time, and no list waits for it: one silent answer takes 15 s. */
  async function oneByOne(): Promise<void> {
    if (single) return;
    single = true;
    for (const k of alone) { // also those that are added meanwhile
      const me = uid, from = io.now(), o = owned.get(k);
      if (!me || singles <= 0) { alone.clear(); break; }
      alone.delete(k);
      if (o && from - o.at < (o.owned ? AGE : NO)) continue;
      singles--;
      try { const yes = await io.owns(me, k); if (uid !== me) continue; lost = 0; own(k, yes, from); save(); changed([k]); } catch (e) {
        if (uid !== me) continue;
        const ms = AGAIN[lost++], gone = (e as Error).name === "AbortError";
        if (passes(e) && ms && singles > 0) { // the others first then: it may be this item
          alone.add(k); io.after(Math.max(((e as { retryAfter?: number }).retryAfter ?? 0) * 1000, ms), () => { single = false; void oneByOne(); }); return;
        }
        if ((passes(e) || gone) && singles > 0) for (const x of [k, ...alone]) asked.delete(x); // not answered: the next look asks again
        lost = 0; alone.clear(); // refused: the rest is not worth more requests
      }
    }
    single = false;
  }
  /** `from`: when it was asked. What was bought since stays bought. */
  const own = (k: string, yes: boolean, from: number) => { if ((owned.get(k)?.at ?? -1) < from) owned.set(k, { owned: yes, at: io.now() }); };
  const save = () => { if (uid) io.store.set(writeOwned(owned, uid, io.now())); };

  return {
    get,
    /** Whose ticks. null: logged out, `owned` stays unknown. */
    user(id: number | null): void { if (id === uid) return; uid = id; asked.clear(); alone.clear(); owned = id ? readOwned(io.store.get(), id, io.now()) : new Map(); },
    /** `view`: the card comes into view, or the user comes back to it. A "no" counts for a minute there: it may have been bought with Roblox's own button. */
    want(key: string, need: Need, view = false): void {
      if (need === "owned") owning.add(key);
      const now = io.now(), o = owned.get(key), no = view && need === "owned" && o?.owned === false && now - o.at >= NO, old = no || now - (when.get(key) ?? now) >= AGE;
      if (queue.has(key) || (!old && get(key)[need] !== undefined) || (need === "owned" && (!uid || (asked.has(key) && !owned.has(key))))) return;
      queue.set(key, 0);
      wake(50);
    },
    /** After a purchase. */
    bought(key: string): void { own(key, true, Infinity); save(); changed([key]); },
  };
}
