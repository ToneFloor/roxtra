// The only place that asks the DevForum. Worker only; loaded with the first search.
import { CATEGORIES, categoryNames, readDevforum, searchUrl, type Category, type DevforumReply } from "./devforum";

/** ms for one answer: somebody is waiting. `NAMES`: what the names of the categories may hold finished results back. */
const TIMEOUT = 10_000, NAMES = 800, MAX_BYTES = 4_000_000;
const lost = (): never => { throw new Error("The DevForum did not answer. Check your connection and try again."); };
const tooBig = (): never => { throw new Error("The DevForum's answer is too big. Try a more exact search."); };
const odd = (): never => { throw new Error("The DevForum sent an answer Roxtra can't read. Try again later."); };

async function get(url: string): Promise<unknown> {
  const r = await fetch(url, { credentials: "omit", redirect: "error", signal: AbortSignal.timeout(TIMEOUT), headers: { accept: "application/json", "x-requested-with": "XMLHttpRequest" } }).catch(lost);
  if (!r.ok) {
    void r.body?.cancel().catch(() => {});
    // sources.ts looks for "slow down" and then leaves the forum alone for a while
    throw new Error(r.status === 429 ? "The DevForum asks you to slow down. Try again in half a minute." : `The DevForum has a problem right now (error ${r.status}). Give it a few minutes.`);
  }
  // counts what passes; an error in here also stops the loading
  let size = 0;
  const counted = r.body?.pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(part, out) { size += part.length; if (size > MAX_BYTES) out.error(new Error("too big")); else out.enqueue(part); },
  }));
  const text = await new Response(counted).text().catch(() => size > MAX_BYTES ? tooBig() : lost());
  if (!size) lost();
  try { return JSON.parse(text); } catch { return odd(); }
}

/** What the categories are called, for the life of the worker; empty until the forum told us. */
let labels: Category[] = [];
let labelsComing: Promise<void> | undefined;
async function fetchLabels(): Promise<void> {
  try { labels = categoryNames(await get(CATEGORIES)); }
  catch { /* only a detail of a row: the next search asks again */ }
  finally { labelsComing = undefined; }
}

/** Rejects with a sentence for the user. */
export async function devforum(q: string): Promise<DevforumReply> {
  if (!labels.length) labelsComing ??= fetchLabels();
  const answer = await get(searchUrl(q));
  if (labelsComing) await Promise.race([labelsComing, new Promise((ok) => setTimeout(ok, NAMES))]);
  return readDevforum(answer, labels) ?? odd();
}
