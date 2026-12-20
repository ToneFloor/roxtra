// Only unpacked Chromium builds. The local updater swaps in a complete release.
// The worker reads its own files, never GitHub or the user's GitHub credentials.
import { K_KEY, K_PENDING } from "../shared/accounts";
import { mcpBusy } from "./mcpLog";

const ALARM = "roxtra.release";
// The project uses DOM types. This global belongs to the service worker.
declare const clients: { matchAll(options: { type: "window"; includeUncontrolled: true }): Promise<unknown[]> };

async function schedule() {
  if ((await chrome.management?.getSelf?.())?.installType === "development") {
    await chrome.alarms.create(ALARM, { periodInMinutes: 15 });
  }
}

function newer(next: string, current: string) {
  if (!/^\d+(\.\d+){2,3}$/.test(next)) return false;
  const a = next.split(".").map(Number), b = current.split(".").map(Number);
  for (let i = 0; i < 4; i++) {
    const delta = (a[i] ?? 0) - (b[i] ?? 0);
    if (delta) return delta > 0;
  }
  return false;
}

async function reloadIfReady() {
  const res = await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" });
  const disk = await res.json();
  const running = chrome.runtime.getManifest();
  if (disk.name !== running.name || !newer(disk.version, running.version)) return;

  // Reload clears session storage. Wait for the vault to lock and edits to finish.
  const keys = await chrome.storage.session.getKeys();
  if (keys.includes(K_KEY) || keys.includes(K_PENDING)) return;
  // Vivaldi omits open settings tabs from runtime.getContexts().
  if ((await clients.matchAll({ type: "window", includeUncontrolled: true })).length) return;
  if ((await chrome.tabs.query({ active: true, lastFocusedWindow: true, url: "https://*.roblox.com/*" })).length) return;
  if (mcpBusy()) return;
  chrome.runtime.reload();
}

chrome.runtime.onInstalled.addListener(() => void schedule());
chrome.runtime.onStartup.addListener(() => void schedule());
chrome.alarms?.onAlarm.addListener(a => {
  // The folder can briefly be unavailable during a swap. Retry on the next tick.
  if (a.name === ALARM) void reloadIfReady().catch(() => {});
});
