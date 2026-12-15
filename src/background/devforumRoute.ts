// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. rogold-deob/src/main-1.js (`getURL` background fetch, ~217757; categories ~159069)
// Power Search `?` prefix: DevForum search. The DevForum's CORS header is not readable by a web page, so Roxtra's own
// content script asks the worker. Scope: this extension's own scripts only (sender.id), one host (devforum.roblox.com),
// two fixed paths (/search.json with the validated query as the only parameter, and /categories.json for category
// names, once per worker life). No cookies are sent (credentials omitted), nothing is stored.
import { DEVFORUM_CATEGORIES_URL, DEVFORUM_MSG, categoryNames, devforumQueryOk, devforumUrl, trimDevforum, type DevforumReply } from "../shared/devforum";

export type DevforumAnswer = { ok: true; data: DevforumReply } | { ok: false; status: number; retryAfter: number };

const get = (url: string) => fetch(url, { credentials: "omit", signal: AbortSignal.timeout(8000), headers: { accept: "application/json", "x-requested-with": "XMLHttpRequest" } });

let cats: Promise<{ id: number; name: string }[]> | null = null;
/** Category names, fetched once; a failure is not remembered (the next search tries again) and never fails the search. */
function categories(): Promise<{ id: number; name: string }[]> {
  cats ??= get(DEVFORUM_CATEGORIES_URL).then((r) => (r.ok ? r.json() : null)).then((j) => { const c = categoryNames(j); if (!c.length) cats = null; return c; }, () => { cats = null; return []; });
  return cats;
}

async function search(q: string): Promise<DevforumAnswer> {
  try {
    const [res, names] = await Promise.all([get(devforumUrl(q)), categories()]);
    if (!res.ok) return { ok: false, status: res.status, retryAfter: Number(res.headers.get("retry-after")) || 0 };
    return { ok: true, data: trimDevforum(await res.json(), names) };
  } catch {
    return { ok: false, status: 0, retryAfter: 0 };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (msg?.type !== DEVFORUM_MSG || sender.id !== chrome.runtime.id || !devforumQueryOk(msg.q)) return;
  void search(msg.q).then(respond);
  return true; // async response
});
