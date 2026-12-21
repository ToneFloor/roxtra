// Only for unpacked Chromium installs: scripts/update.py swaps a whole new release into the folder, and this restarts ROXTRA when nothing is
// going on. It reads its own folder, never the internet.
declare const clients: { matchAll(o: { type: "window"; includeUncontrolled: true }): Promise<unknown[]> };
const ALARM = "roxtra.release";

export function newer(next: unknown, current: string): boolean {
  if (typeof next !== "string" || !/^\d+(\.\d+){2,3}$/.test(next)) return false;
  const a = next.split(".").map(Number), b = current.split(".").map(Number);
  for (let i = 0; i < 4; i++) { const d = (a[i] ?? 0) - (b[i] ?? 0); if (d) return d > 0; }
  return false;
}
async function check(busy: () => Promise<boolean>): Promise<void> {
  const disk = await (await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" })).json() as { name?: unknown; version?: unknown }, now = chrome.runtime.getManifest();
  if (disk.name !== now.name || !newer(disk.version, now.version)) return;
  // A restart clears session storage: the open vault and a login being added live there.
  const kept = await chrome.storage.session.getKeys();
  if (kept.includes("rx.accounts.key") || kept.includes("rx.accounts.pending")) return;
  if ((await clients.matchAll({ type: "window", includeUncontrolled: true })).length) return; // our own pages; Vivaldi leaves them out of getContexts()
  if ((await chrome.tabs.query({ active: true, lastFocusedWindow: true, url: "https://*.roblox.com/*" })).length) return;
  if (await busy()) return;
  chrome.runtime.reload();
}
export function startUpdater(busy: () => Promise<boolean>): void {
  const plan = async () => { if ((await chrome.management?.getSelf?.())?.installType === "development") await chrome.alarms.create(ALARM, { periodInMinutes: 15 }); };
  chrome.runtime.onInstalled.addListener(() => void plan());
  chrome.runtime.onStartup.addListener(() => void plan());
  chrome.alarms?.onAlarm.addListener((a) => { if (a.name === ALARM) void check(busy).catch(() => {}); }); // the folder can be gone for a moment during a swap: next time
}
