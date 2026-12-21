// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. rogold-deob/src/main-1.js (`getURL` background fetch, ~217757; categories ~159069)
// Worker only: the DevForum requests. No cookies, no redirects to elsewhere, at most 2 MB, 8 seconds.
import { CATEGORIES, categoryNames, readDevforum, searchUrl, type Category, type DevforumReply } from "./devforum";

const MAX = 2_000_000;
async function ask(url: string): Promise<unknown> {
  const res = await fetch(url, { credentials: "omit", redirect: "error", signal: AbortSignal.timeout(8000), headers: { accept: "application/json", "x-requested-with": "XMLHttpRequest" } }).catch(() => null);
  if (!res) throw new Error("The DevForum did not answer");
  if (!res.ok) { void res.body?.cancel(); throw new Error(res.status === 429 ? "The DevForum asks to slow down. Try again in a minute." : `The DevForum answered with an error (${res.status})`); }
  const reader = res.body!.getReader(), read = new TextDecoder();
  let text = "", size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((size += value.length) > MAX) { void reader.cancel(); throw new Error("The DevForum's answer is too big"); }
    text += read.decode(value, { stream: true });
  }
  try { return JSON.parse(text); } catch { throw new Error("The DevForum did not answer as expected"); }
}
let names: Promise<Category[]> | null = null;
/** Names of the categories, asked once per worker life. Failing here never fails the search. */
const categories = () => names ??= ask(CATEGORIES).then(categoryNames).catch(() => []).then((c) => { if (!c.length) names = null; return c; });
export async function devforum(q: string): Promise<DevforumReply> {
  const [raw, known] = await Promise.all([ask(searchUrl(q)), categories()]), r = readDevforum(raw, known);
  if (!r) throw new Error("The DevForum did not answer as expected");
  return r;
}
