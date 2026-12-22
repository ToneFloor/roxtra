// The worker's side of the full editor: it sends what the framed page may ask, and nothing for anyone else.
import { answer, ApiError, raw, readSettings, write, type WorkerModule } from "../../../core/worker";
import { mayRead, mayWrite } from "./allow";
import { ask, put } from "./messages";
import { closed, opened, PAGE } from "./open";

type Sender = chrome.runtime.MessageSender;
type Open = { token: string; doc?: string };
const KEY = "rx.editor.open.", WWW = "https://www.roblox.com/";
const life = { signal: new AbortController().signal };
const record = async (tab: number): Promise<Open | undefined> => (await chrome.storage.session.get(KEY + tab))[KEY + tab] as Open | undefined;

/** The frame documents that proved themselves since this worker started. */
const proven = new Map<string, string>();
/** Is the asker the page our own script opened in this tab? Its address, its code, and the Roblox page around it must all fit. */
export async function isOurs(s: Sender, token: string): Promise<boolean> {
  const tab = s.tab?.id;
  if (tab === undefined || !s.frameId || !s.url) return false;
  const u = new URL(s.url), own = new URL(chrome.runtime.getURL("/"));
  if (u.protocol !== own.protocol || u.host !== own.host || u.pathname !== `/${PAGE}` || !s.tab?.url?.startsWith(WWW)) return false;
  const key = `${tab} ${s.frameId} ${s.documentId ?? ""}`;
  if (s.documentId && proven.get(key) === token) return true;
  const o = await record(tab);
  if (!o || o.token !== token) return false;
  if (o.doc) { // the Roblox page that opened it is still the one in this tab
    const top = await chrome.webNavigation.getFrame({ tabId: tab, frameId: 0 }).catch(() => null);
    if (top?.documentId !== o.doc) { await chrome.storage.session.remove(KEY + tab); return false; }
  }
  if (s.documentId) { if (proven.size > 50) proven.clear(); proven.set(key, token); }
  return true;
}
const NOT_OURS = "This is not the editor ROXTRA opened";
const GIVEN = ["content-type", "retry-after", "x-ratelimit-reset"];

/** One write at a time: Roblox answers two at once in any order. */
let last: Promise<unknown> = Promise.resolve(), going = 0;
const inTurn = <T>(run: () => Promise<T>): Promise<T> => { going++; const p = last.then(run, run); last = p.catch(() => {}).finally(() => { going--; }); return p; };
/** Resolves when no change of the editor is on its way any more, also when the tab that asked for it is gone. */
export const idle = (): Promise<unknown> => last;

export const editorWorker: WorkerModule = {
  busy: () => going > 0, // an update of the extension waits
  on: [
    answer(opened, async ({ token }, from) => {
      const tab = from.tab?.id;
      if (tab === undefined || (await readSettings()).get("avatar.studio") !== true) return false;
      await chrome.storage.session.set({ [KEY + tab]: { token, ...(from.documentId ? { doc: from.documentId } : {}) } satisfies Open });
      return true;
    }),
    answer(closed, async (_, from) => {
      const tab = from.tab?.id;
      if (tab === undefined) return;
      for (const k of [...proven.keys()]) if (k.startsWith(`${tab} `)) proven.delete(k);
      await chrome.storage.session.remove(KEY + tab);
    }),
    answer(ask, async (a, from) => {
      if (!await isOurs(from, a.token)) throw new Error(NOT_OURS);
      if (!mayRead(a.method, a.url)) throw new Error(`Not on the editor's list: ${a.method} ${a.url.split("?")[0]!.slice(0, 120)}`);
      try {
        const r = await raw(life, a.url, { method: a.method, headers: a.headers, ...(a.body !== undefined ? { body: a.body } : {}) });
        if ("state" in r) throw new Error("No answer");
        return { status: r.status, text: r.text, headers: Object.fromEntries(GIVEN.flatMap((k) => { const v = r.headers.get(k); return v ? [[k, v]] : []; })) };
      } catch (e) {
        if (e instanceof ApiError && e.status === 429) return { status: 429, text: "", headers: e.retryAfter ? { "retry-after": String(e.retryAfter) } : {} }; // still waiting from an earlier one
        throw e;
      }
    }),
    answer(put, async (p, from) => {
      if (!await isOurs(from, p.token)) throw new Error(NOT_OURS);
      if (!mayWrite(p.method, p.url, p.body)) throw new Error(`Not on the editor's list of changes: ${p.method} ${p.url.slice(0, 120)}`);
      return inTurn(() => write(life, p.url, { as: p.as, method: p.method, ...(p.body === "" ? {} : { body: p.body }) }));
    }),
  ],
};
