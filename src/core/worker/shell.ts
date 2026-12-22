// The background worker's frame: one listener per browser event, handed out to the areas' modules. Everything here is registered while the
// worker starts, before any await: the browser only delivers an event to a listener that exists by then.
import { changed, notice, swap, swapIn } from "../lock";
import { mayAsk, type From, type Message, open, reason } from "../messages";
import { isOn } from "../on";
import { KEY, readSettings, type Snapshot } from "../settings/store";
import type { SettingId } from "../settings/registry";

type Sender = chrome.runtime.MessageSender;
type Handler = { readonly m: Message<unknown, unknown>; run(data: unknown, sender: Sender): unknown };
/** Answer a message. What `run` throws reaches the asker as text: never put a secret in it. */
export const answer = <I, O>(m: Message<I, O>, run: (data: I, sender: Sender) => O | Promise<O>): Handler => ({ m, run } as unknown as Handler);

export type WorkerModule = {
  /** At every worker start, before everything else and without await. For repair work, and for browser events the shell has no field for. Keep it
   *  tiny: it runs each time the worker wakes. */
  top?(): void;
  on?: readonly Handler[];
  /** By alarm name. Make them with setAlarm(). */
  alarms?: Readonly<Record<string, () => unknown>>;
  /** Long connections, by name. */
  ports?: Readonly<Record<string, { readonly from: From; open(port: chrome.runtime.Port): void }>>;
  menus?: { readonly on: SettingId; readonly items: readonly (chrome.contextMenus.CreateProperties & { id: string })[]; click(info: chrome.contextMenus.OnClickData, tab: chrome.tabs.Tab | undefined): void };
  /** After an install or update (`reason`), and at each browser start (null). Not at every wake. */
  started?(reason: `${chrome.runtime.OnInstalledReason}` | null): unknown;
  /** After `started`, and after every settings save: decide alarms and the like. */
  settings?(s: Snapshot): unknown;
  /** `run` after one of these stored keys changed through update() (or updateFor(): then without "@<user id>"). */
  changed?: { readonly keys: readonly string[]; run(keys: string[]): unknown };
  /** true: something is running that a restart would break. The updater waits. */
  busy?(): boolean | Promise<boolean>;
};

const safe = async (what: string, run: () => unknown): Promise<void> => { try { await run(); } catch (e) { console.warn(`ROXTRA ${what}:`, reason(e)); } };
/** The alarm, made only when it is not there with this period already: making it again would start its wait over. null removes it. */
export async function setAlarm(name: string, minutes: number | null): Promise<void> {
  if (minutes === null) { await chrome.alarms.clear(name); return; }
  if ((await chrome.alarms.get(name))?.periodInMinutes !== minutes) await chrome.alarms.create(name, { periodInMinutes: minutes });
}
/** Send to the page script of a tab's top frame. Rejects when nobody listens there. */
export const toPage = async <I, O>(tab: number, m: Message<I, O>, ...data: [I] extends [void] ? [] : [I]): Promise<O> =>
  open(await chrome.tabs.sendMessage(tab, { type: m.name, data: data[0] }, { frameId: 0 }).catch(() => null));

/** At most `burst` at once per sender and message, then one per `everyMs`. In memory: a restart fills it up again. */
function limiter() {
  const buckets = new Map<string, { left: number; at: number }>();
  return (m: Message<unknown, unknown>, s: Sender): boolean => {
    if (!m.limit) return true;
    const [burst, everyMs] = m.limit, key = `${m.name} ${s.tab?.id !== undefined ? `${s.tab.id}:${s.frameId ?? 0}` : s.url}`, now = Date.now(), b = buckets.get(key) ?? { left: burst, at: now };
    buckets.delete(key);
    if (buckets.size >= 500) buckets.delete(buckets.keys().next().value!); // the one unused for longest
    const left = Math.min(burst, b.left + Math.max(0, now - b.at) / everyMs), ok = left >= 1;
    buckets.set(key, { left: ok ? left - 1 : left, at: now });
    return ok;
  };
}

export function startShell(list: readonly (WorkerModule | readonly WorkerModule[])[]): { busy(): Promise<boolean> } {
  const modules = list.flat() as WorkerModule[], handlers = new Map<string, Handler>(), allowed = limiter();
  for (const m of modules) try { m.top?.(); } catch (e) { console.warn("ROXTRA worker start:", reason(e)); }

  const apply = async () => { const s = await readSettings(); await Promise.all([menus(s), ...modules.map((m) => m.settings && safe("settings", () => m.settings!(s)))]); };
  const hear = (keys: string[]) => {
    const base = [...new Set(keys.map((k) => k.replace(/@\d{1,15}$/, "")))];
    if (base.includes(KEY)) void safe("settings", apply);
    for (const m of modules) { const hit = m.changed ? base.filter((k) => m.changed!.keys.includes(k)) : []; if (hit.length) void safe("change", () => m.changed!.run(hit)); }
  };
  notice.run = hear;
  if (__RX_TEST__) Object.assign(globalThis, { __rxPing: hear }); // tests write storage from here

  for (const h of [...modules.flatMap((m) => m.on ?? []), answer(swap, swapIn), answer(changed, hear)]) {
    if (handlers.has(h.m.name)) throw new Error(`Two answers for ${h.m.name}`);
    handlers.set(h.m.name, h);
  }
  chrome.runtime.onMessage.addListener((msg, sender, respond) => {
    const h = handlers.get(String((msg as { type?: unknown } | null)?.type));
    if (!h) return;
    const no = (error: string) => { respond({ ok: false, error }); };
    if (!mayAsk(h.m.from, sender)) return no("Not allowed from here");
    if (!allowed(h.m, sender)) return no("Too many at once. Wait a moment and try again.");
    const data = h.m.input((msg as { data?: unknown }).data);
    if (data === null) return no("Not readable");
    void (async () => h.run(data, sender))().then((value) => respond({ ok: true, value }), (e) => no(reason(e)));
    return true; // the answer comes later
  });

  chrome.runtime.onConnect.addListener((port) => {
    const p = modules.find((m) => m.ports && Object.hasOwn(m.ports, port.name))?.ports![port.name];
    if (p && port.sender && mayAsk(p.from, port.sender)) p.open(port); else port.disconnect();
  });
  chrome.alarms?.onAlarm.addListener((a) => { for (const m of modules) if (m.alarms && Object.hasOwn(m.alarms, a.name)) void safe(a.name, m.alarms[a.name]!); });

  let made = "", making: Promise<void> = Promise.resolve();
  /** Menus outlive the worker, so they are made again only when it can matter: after a start or a save. */
  const menus = (s: Snapshot) => making = making.then(() => safe("menus", async () => {
    if (!chrome.contextMenus) return;
    const want = modules.flatMap((m) => m.menus && isOn(m.menus.on, s.get as never) ? m.menus.items : []), key = "#" + want.map((i) => i.id);
    if (key === made) return;
    await chrome.contextMenus.removeAll();
    for (const i of want) chrome.contextMenus.create(i);
    made = key;
  }));
  if (modules.some((m) => m.menus)) chrome.contextMenus?.onClicked.addListener((info, tab) => modules.find((m) => m.menus?.items.some((i) => i.id === info.menuItemId))?.menus!.click(info, tab));

  const start = async (why: Parameters<NonNullable<WorkerModule["started"]>>[0]) => { await Promise.all(modules.map((m) => m.started && safe("start", () => m.started!(why)))); await safe("settings", apply); };
  chrome.runtime.onInstalled.addListener((d) => void start(d.reason));
  chrome.runtime.onStartup.addListener(() => void start(null));

  /** A module that can't say counts as busy. */
  return { busy: async () => (await Promise.all(modules.map(async (m) => { try { return await m.busy?.() ?? false; } catch { return true; } }))).includes(true) };
}
