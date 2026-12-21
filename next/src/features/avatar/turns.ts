// The worker's side of api/turn.ts: whose turn it is to change an avatar.
import { answer, type WorkerModule } from "../../core/worker";
import { idle } from "./editor/worker";
import { holdTurn, takeTurn } from "./messages";

/** The turn ends only when no change of the editor is still on its way: its tab can be closed while the worker sends. LEASE: a tab that crashed says nothing any more. A hidden tab may speak only once a minute. */
const WAIT = 10_000, LEASE = 90_000;
const turns = new Map<string, { end(): void; stay(): void }>();
const keyOf = (s: chrome.runtime.MessageSender, id: string) => `${s.tab?.id} ${s.frameId} ${id}`;

export const turnWorker: WorkerModule = {
  busy: () => turns.size > 0,
  on: [
    answer(takeTurn, ({ uid, id }, from) => new Promise<boolean>((tell) => {
      const key = keyOf(from, id), wait = new AbortController();
      if (turns.has(key)) return tell(false);
      let mine = false, over = () => {};
      const ended = new Promise<void>((ok) => { over = ok; });
      const end = () => { clearTimeout(timer); turns.delete(key); wait.abort(); over(); tell(false); }; // telling twice does nothing
      let timer = setTimeout(end, WAIT);
      const stay = () => { if (mine) { clearTimeout(timer); timer = setTimeout(end, LEASE); } };
      turns.set(key, { end, stay });
      navigator.locks.request(`roxtra-avatar@${uid}`, { signal: wait.signal }, () => { mine = true; stay(); tell(true); return ended.then(idle); }).catch(() => end());
    })),
    answer(holdTurn, ({ id, on }, from) => { const t = turns.get(keyOf(from, id)); if (on) t?.stay(); else t?.end(); }),
  ],
};
