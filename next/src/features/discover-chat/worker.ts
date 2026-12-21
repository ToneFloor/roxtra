// The background part: the notification checks (an alarm every 5 minutes, only while one is on), clicks on our pop-ups, and the DevForum search.
import { account, answer, read, readSettings, remember, setAlarm, type WorkerModule } from "../../core/worker";
import { searchDevforum } from "./messages";
import { clickUrl } from "./notify/model";
import { ALARM, forget, tick, wanted } from "./notify/tick";

async function check(): Promise<void> {
  const life = { signal: AbortSignal.timeout(120_000) }, { get } = await readSettings();
  await tick({ now: Date.now(), online: navigator.onLine !== false, get,
    user: async () => { const me = await account(life); await remember(me); return me; },
    ask: (url, body) => read(life, url, { parse: (v) => v, fresh: true, retry: false, ...(body === undefined ? {} : { body }) }) }); // tick.ts has its own pauses after a "too many"
}
export const worker: WorkerModule = {
  top() {
    chrome.notifications?.onClicked.addListener((id) => {
      const url = clickUrl(id); // null: not one of ours
      if (!url) return;
      void chrome.notifications.clear(id);
      void chrome.tabs.create({ url });
    });
  },
  on: [answer(searchDevforum, async (q) => (await import("./search/devforumFetch")).devforum(q))],
  alarms: { [ALARM]: check },
  settings: async ({ get }) => { await setAlarm(ALARM, wanted(get) ? 5 : null); await forget(get); },
};
