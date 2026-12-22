// The background part: the playtime check, once a minute, only while somebody needs it. The check itself is in playtime/tracker.ts.
import { answer, onForget, readSettings, setAlarm, type Snapshot, type WorkerModule } from "../../core/worker";
import { openPlaytime } from "./playtime/messages";
import { riders } from "./playtime/riders";

const ALARM = "rx-playtime";
const tracker = () => import("./playtime/tracker");
async function decide(s?: Snapshot): Promise<void> {
  const { get } = s ?? await readSettings();
  // nobody asked for it: decided without loading the check
  const on = get("playtime.track") || riders.some((r) => r.wants(get)) && await (await tracker()).needed({ get, riders });
  await setAlarm(ALARM, on ? 1 : null);
}
async function check(more: { now?: number; online?: boolean } = {}): Promise<string> {
  const { get } = await readSettings(), status = await (await tracker()).check({ get, riders, ...more });
  if (status === "off") await setAlarm(ALARM, null);
  return status;
}
export const worker: WorkerModule = {
  top() {
    onForget(() => void decide()); // someone else signed in: whose friends, if any?
    if (__RX_TEST__) Object.assign(globalThis, { __rxPlaytime: { ensureAlarm: () => decide(), async runTick({ fetch: f = fetch, ...more } = {}) { const was = fetch; globalThis.fetch = f; try { return await check(more); } finally { globalThis.fetch = was; } } } });
  },
  on: [answer(openPlaytime, async () => { await chrome.tabs.create({ url: chrome.runtime.getURL("options/playtime.html") }); })],
  alarms: { [ALARM]: () => check() },
  settings: decide,
  changed: { get keys() { return riders.flatMap((r) => r.keys); }, run: () => decide() },
};
