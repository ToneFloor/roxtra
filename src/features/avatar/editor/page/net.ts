// Takes the place of core/net inside the frame (build.mjs): same names, but every request goes through the worker, and the account is the one the
// editor was opened for. So the avatar area's own reads, tools and its one writer run here unchanged.
import { createNet, type Life, type Outcome, type WriteOptions } from "../../../../core/netcore";
import { isReply } from "../../../../core/messages";
import { put, type Put, type PutResult } from "../messages";
import { getCode } from "./wire";
export { ApiError, type Life, type Outcome, type ReadOptions, type WriteOptions } from "../../../../core/netcore";

let me: number | null = null;
export const setMe = (id: number | null): void => { me = id; };
/** The account the page around us showed when it opened the editor. */
export const viewer = (): number | null => me;
export const whoIs = (_: Life): Promise<number | null> => Promise.resolve(me);
/** An answer kept from before this editor was opened is asked for again. */
export const outdated = (at: number): boolean => at < performance.timeOrigin;

const net = createNet({
  shown: viewer,
  token: { get: () => "worker", set: () => {} }, // the worker has the real one and adds it
  relayed: true, // the worker sends a silent read a second time, so we don't
  awake: (signal) => new Promise((ok, no) => {
    if (signal.aborted) return no(new DOMException("Stopped", "AbortError"));
    if (!document.hidden) return ok();
    const done = new AbortController();
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { done.abort(); ok(); } }, { signal: done.signal });
    signal.addEventListener("abort", () => { done.abort(); no(new DOMException("Stopped", "AbortError")); }, { signal: done.signal });
  }),
});
export const { read, batch, pages, download, freshViewer, sleep } = net;

const going = new Set<Promise<unknown>>();
let sent = false;
/** Resolves when no change is on its way to Roblox any more. true: at least one went out since the editor opened. */
export async function settled(): Promise<boolean> { while (going.size) await Promise.allSettled([...going]); return sent; }
/** Changes go to the worker as they are: it checks its table, asks Roblox who is signed in, and sends once. */
export function write<T = unknown>(life: Life, url: string, o: WriteOptions<T>): Promise<Outcome<T>> {
  const p = pass(life, url, o);
  going.add(p); void p.finally(() => going.delete(p)).catch(() => {});
  return p;
}
async function pass<T>(life: Life, url: string, o: WriteOptions<T>): Promise<Outcome<T>> {
  if (life.signal.aborted) return { state: "refused", why: "cancelled", status: 0, retryAfter: null };
  const data: Put = { token: getCode(), as: o.as, method: (o.method ?? "POST") as Put["method"], url, body: o.body ?? "" };
  sent = true;
  const reply: unknown = await chrome.runtime.sendMessage({ type: put.name, data }).catch(() => null);
  if (!isReply(reply)) return { state: "unknown", status: 0 }; // the worker went away: it may have sent it
  if (!reply.ok) return { state: "refused", why: "answer", status: 0, retryAfter: null, body: { errors: [{ message: reply.error }] } }; // it said no before sending
  const r = reply.value as PutResult;
  if (r.state !== "done") return r;
  try { return { state: "done", value: o.parse ? o.parse(r.value) : r.value as T }; } catch { return { state: "unknown", status: 200 }; }
}
