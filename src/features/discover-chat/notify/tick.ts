// Loaded by ../worker.ts only once a notification is on. When the background checks run. One alarm every 5 minutes; every check has its own turn and its own pause after an error, so one that
// fails never holds up the others. Signed out pauses all of them. Nothing is kept in memory: the worker is shut down between two alarms.
import type { SettingId } from "../../../core";
import { ApiError } from "../../../core/net";
import { load } from "../lists/keep";
import { cleanCreators, cleanWatches } from "./items";
import { isDue, K } from "./model";
import { inbox, items, Switched, trades, type Check } from "./steps";
import type { Get, Job } from "./show";

/** Also in this part: friends, and where a click on a pop-up goes. */
export { clickUrl } from "./model";
export { friendIds, friends } from "./steps";

const MIN = 60_000, PAUSES = [2, 4, 8, 16, 30], SIGNED_OUT = 10;
type Name = "trades" | "items" | "msgs";
type Turn = { on: SettingId; last: "lastTrades" | "lastItems" | "lastMsgs"; gap: number; run(job: Check): Promise<void> };
const TURNS: Record<Name, Turn> = {
  trades: { on: "notify.trades", last: "lastTrades", gap: 5 * MIN, run: trades },
  items: { on: "notify.items", last: "lastItems", gap: 10 * MIN, run: items },
  msgs: { on: "notify.messages", last: "lastMsgs", gap: 5 * MIN, run: inbox },
};
const NAMES = Object.keys(TURNS) as Name[];
export type Status = "off" | "backoff" | "offline" | "toosoon" | "loggedout" | "ratelimited" | "error" | "ok";
/** `rx.nt.meta`. `pause` is new; 0.8.0 paused everything with backoffUntil, which now only means "signed out". */
export type Meta = { lastTrades?: number; lastItems?: number; lastMsgs?: number; backoffUntil?: number; backoffStep?: number; pause?: Partial<Record<Name, { until: number; step: number }>>; status?: Status; statusAt?: number };
export type Deps = { now: number; online: boolean; get: Get; /** Who is signed in. null: nobody. Asked again before a check saves. */ user(): Promise<number | null>; /** Changes when a swap of the login begins and when it ends: also there and back again. */ swaps(): number; ask: Job["ask"] };

/** Is the alarm needed? An empty watch list needs none. No request: with an account nobody knows yet, one check finds out. */
export async function needed(get: Get, known: () => Promise<number | null>): Promise<boolean> {
  if (get("notify.trades") === true || get("notify.messages") === true) return true;
  if (get("notify.items") !== true) return false;
  const user = await known();
  if (!user) return true;
  const got = await load(user, K.items, K.creators);
  return cleanWatches(got[K.items]).length > 0 || get("notify.newReleases") === true && cleanCreators(got[K.creators]).length > 0;
}

let running = false;
export async function tick(d: Deps): Promise<Status> {
  if (running) return "toosoon";
  running = true;
  try { return await go(d); } finally { running = false; }
}
async function go({ now, online, get, user, swaps, ask }: Deps): Promise<Status> {
  const on = NAMES.filter((n) => get(TURNS[n].on) === true);
  if (!on.length) return "off";
  const meta: Meta = { ...(await chrome.storage.local.get(K.meta))[K.meta] as Meta | undefined }, save = () => chrome.storage.local.set({ [K.meta]: meta });
  const free = (until: number | undefined) => !until || now >= until || until - now > 60 * MIN; // more than an hour away: the clock was changed
  if (!free(meta.backoffUntil)) return "backoff";
  if (!online) return "offline";
  const open = on.filter((n) => free(meta.pause?.[n]?.until)), due = open.filter((n) => isDue(meta[TURNS[n].last], now, TURNS[n].gap));
  if (!due.length) return open.length < on.length && !open.length ? "backoff" : "toosoon";
  for (const n of due) meta[TURNS[n].last] = now;
  await save(); // the turns are taken before the first request: a crash can't make them run again at once

  const end = async (status: Status): Promise<Status> => { Object.assign(meta, { status, statusAt: now }); await save(); return status; };
  const signedOut = () => { meta.backoffUntil = now + SIGNED_OUT * MIN; return end("loggedout"); };
  let me: number | null = null, worst: Status = "ok";
  const first = swaps(), swapped = () => swaps() !== first; // an answer from meanwhile, also a 401, can be about the other login
  try { me = await user(); } catch (e) {
    if (!swapped() && !(e instanceof ApiError && e.status === 401)) { const step = Math.min(meta.backoffStep ?? 0, PAUSES.length - 1); meta.backoffStep = step + 1; meta.backoffUntil = now + PAUSES[step]! * MIN; return end("error"); }
  }
  if (swapped()) return end(worst);
  if (!me) return signedOut();
  meta.backoffStep = 0; meta.backoffUntil = 0;
  const same = async () => { if (await user() !== me || swapped()) throw new Switched(); };
  for (const n of due) {
    try { await TURNS[n].run({ user: me, now, get, ask, same }); if (meta.pause) delete meta.pause[n]; } catch (e) {
      if (e instanceof Switched || swapped()) break; // no fault, so no pause. The others would ask for the wrong account too
      const status = e instanceof ApiError ? e.status : 0, after = e instanceof ApiError ? (e.retryAfter ?? 0) * 1000 : 0;
      if (status === 401) return signedOut();
      const step = Math.min(meta.pause?.[n]?.step ?? 0, PAUSES.length - 1);
      (meta.pause ??= {})[n] = { step: step + 1, until: now + Math.max(PAUSES[step]! * MIN, Math.min(after, 60 * MIN)) };
      if (status === 429) worst = "ratelimited"; else if (worst === "ok") worst = "error";
    }
  }
  return end(worst);
}
