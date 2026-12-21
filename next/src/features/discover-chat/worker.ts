// The background part: the notification checks (an alarm every 5 minutes, only while one is on and has something to check), clicks on our
// pop-ups, and the DevForum search. Friend notifications ride on the presence check of `servers`: notify/rider.ts.
import { account, answer, known, onForget, read, readSettings, remember, setAlarm, type Snapshot, type WorkerModule } from "../../core/worker";
import { searchDevforum } from "./messages";
import { clickUrl, K } from "./notify/model";
import { ALARM, forget, needed, tick, type Deps } from "./notify/tick";

/** tick.ts has its own pauses after a "too many". */
const asker = (ms: number): Deps["ask"] => { const life = { signal: AbortSignal.timeout(ms) }; return (url, body) => read(life, url, { parse: (v) => v, fresh: true, retry: false, ...(body === undefined ? {} : { body }) }); };
async function decide(s?: Snapshot): Promise<void> {
  const { get } = s ?? await readSettings();
  await setAlarm(ALARM, await needed(get, known) ? 5 : null);
}
async function check({ now = Date.now(), online = navigator.onLine !== false }: { now?: number; online?: boolean } = {}): Promise<string> {
  const { get } = await readSettings(), before = await known();
  const status = await tick({ now, online, get, ask: asker(120_000), user: async () => { const me = await account({ signal: AbortSignal.timeout(120_000) }, now); await remember(me); return me; } });
  if (!before) await decide(); // now it is known whose list it is: an empty one needs no alarm
  return status;
}
export const worker: WorkerModule = {
  top() {
    onForget(() => void decide()); // someone else signed in: whose list, if any?
    chrome.notifications?.onClicked.addListener((id) => {
      const url = clickUrl(id); // null: not one of ours
      if (!url) return;
      void chrome.notifications.clear(id);
      void chrome.tabs.create({ url });
    });
    if (__RX_TEST__) Object.assign(globalThis, { __rxNotify: { async runNotifyTick({ fetch: f = fetch, ...more } = {}) { const was = fetch; globalThis.fetch = f; try { return await check(more); } finally { globalThis.fetch = was; } } } });
  },
  on: [answer(searchDevforum, async (q) => (await import("./search/devforumFetch")).devforum(q))],
  alarms: { [ALARM]: () => check() },
  settings: async (s) => { await decide(s); await forget(s.get); },
  changed: { keys: [K.items, K.creators], run: () => decide() },
};
