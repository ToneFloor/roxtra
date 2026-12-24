// The background part: the notification checks (an alarm every 5 minutes, only while one is on and has something to check), clicks on our
// pop-ups, and the DevForum search. Friend notifications ride on the presence check of `servers`: notify/rider.ts.
// This file only decides whether the alarm is needed. The checks themselves (notify/tick.ts) load once a notification is on.
import { account, answer, known, login, onForget, read, readSettings, remember, setAlarm, type Snapshot, type WorkerModule } from "../../core/worker";
import { searchDevforum } from "./messages";
import { rideAlong } from "../servers/public";
import { forget } from "./notify/forget";
import { ID, K } from "./notify/model";
import { friendRider } from "./notify/rider";
import type { Deps } from "./notify/tick";

const ALARM = "rx-notify", checks = () => import("./notify/tick");

/** tick.ts has its own pauses after a "too many". */
const asker = (ms: number): Deps["ask"] => { const life = { signal: AbortSignal.timeout(ms) }; return (url, body) => read(life, url, { parse: (v) => v, fresh: true, retry: false, ...(body === undefined ? {} : { body }) }); };
async function decide(s?: Snapshot): Promise<void> {
  const { get } = s ?? await readSettings();
  const any = get("notify.trades") || get("notify.messages") || get("notify.items"); // all off: decided without loading the checks
  await setAlarm(ALARM, any && await (await checks()).needed(get, known) ? 5 : null);
}
async function check({ now = Date.now(), online = navigator.onLine !== false }: { now?: number; online?: boolean } = {}): Promise<string> {
  const { get } = await readSettings(), before = await known();
  const status = await (await checks()).tick({ now, online, get, ask: asker(120_000), swaps: () => login.revision(), user: async () => { const me = await account({ signal: AbortSignal.timeout(120_000) }, now); await remember(me); return me; } });
  if (!before) await decide(); // now it is known whose list it is: an empty one needs no alarm
  return status;
}
async function clicked(id: string): Promise<void> {
  const url = (await checks()).clickUrl(id);
  if (!url) return; // "3 more notifications" leads nowhere
  void chrome.notifications.clear(id);
  void chrome.tabs.create({ url });
}
rideAlong(friendRider(() => asker(20_000)));
export const worker: WorkerModule = {
  top() {
    onForget(() => void decide()); // someone else signed in: whose list, if any?
    chrome.notifications?.onClicked.addListener((id) => { if (id.startsWith(ID)) void clicked(id).catch(() => {}); });
    if (__RX_TEST__) Object.assign(globalThis, { __rxNotify: { async runNotifyTick({ fetch: f = fetch, ...more } = {}) { const was = fetch; globalThis.fetch = f; try { return await check(more); } finally { globalThis.fetch = was; } } } });
  },
  on: [answer(searchDevforum, async (q) => (await import("./search/devforumFetch")).devforum(q))],
  alarms: { [ALARM]: () => check() },
  settings: async (s) => { await decide(s); await forget(s.get); },
  changed: { keys: [K.items, K.creators], run: () => decide() },
};
