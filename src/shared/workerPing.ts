// Tells the background worker that data it decides alarms or menus from has changed.
// The worker used to listen to chrome.storage.onChanged, which Chrome cannot filter: every storage.local write from any tab
// (recent items, search history, layout ...) woke it. Now the few writers that matter send one message, and only for these keys.
// Writers: saveSettings/resetSettings (settingsCore.ts), writeScoped/removeScoped (userScope.ts), the Home pins (content/home.ts),
// the friend-data import (settingsUi.ts). Readers: src/background/playtime.ts, notify.ts, contextmenu.ts.

export const PING = "rx-changed";
/** Base keys (no "@<user id>") the worker acts on. test/unit/workerping.test.mjs checks they match the constants they mirror. */
export const WORKER_KEYS = ["roxtra.settings", "roxtra.friends.pins", "rx.nt.friends", "rx.nt.items", "rx.nt.creators"];
const base = (k: string) => k.replace(/@\d{1,15}$/, "");

/** After a write: wake the worker only when one of `keys` (plain or per-account) is a key it acts on. Never throws. */
export function pingWorker(keys: string[]): void {
  const hit = [...new Set(keys.map(base))].filter((k) => WORKER_KEYS.includes(k));
  if (!hit.length) return;
  try {
    // no listener (the worker's own writes) or an orphaned content script: nothing to do, the worker re-checks at its next start
    const p = chrome.runtime.sendMessage({ type: PING, keys: hit }) as Promise<unknown> | undefined;
    p?.catch?.(() => undefined);
  } catch { /* extension context gone */ }
}

const handlers: ((keys: string[]) => void)[] = [];
const fire = (keys: string[]) => { for (const h of handlers) { try { h(keys); } catch { /* one handler must not stop the others */ } } };
/** Worker side: `cb` gets the changed base keys. Messages from other extensions or web pages are ignored. */
export function onPing(cb: (keys: string[]) => void): void {
  if (!handlers.length) {
    chrome.runtime.onMessage.addListener((msg, sender) => {
      if (msg?.type !== PING || sender.id !== chrome.runtime.id || !Array.isArray(msg.keys)) return;
      fire(msg.keys.filter((k: unknown): k is string => typeof k === "string"));
    });
    // e2e tests write storage from the worker itself, where a message cannot reach its own listener: they call this instead
    (globalThis as { __rxPing?: unknown }).__rxPing = fire;
  }
  handlers.push(cb);
}
