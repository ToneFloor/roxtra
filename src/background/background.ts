// The toolbar button opens the quick panel (options/popup.html, set in the manifest). The imports below add the background work:
// playtime and notification polling, the Rolimons cache, the account switcher (swaps login cookies), context menus and page
// routes. Most of it is off until its setting is on.
import { DEFAULTS, migrateSettings, resetSettings, saveSettings } from "../shared/settingsCore";
import { ACCOUNT_ACTIONS, CHOICES, RANGES } from "../shared/settingsDefaults";
import { CSS_ID } from "../shared/settingsImport";

// Only our top-level Roblox content script can request a site edit. Reject the entire patch on any forbidden key.
const siteKey = (id: string) => Object.hasOwn(DEFAULTS, id) && id !== CSS_ID && !ACCOUNT_ACTIONS.includes(id);
const onRoblox = (sender: chrome.runtime.MessageSender) =>
  sender.frameId === 0 && sender.url?.startsWith("https://www.roblox.com/");
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if ((msg?.type !== "rx-save-settings" && msg?.type !== "rx-reset-settings") || sender.id !== chrome.runtime.id || !onRoblox(sender)) return;
  if (msg.type === "rx-reset-settings") {
    resetSettings(Object.keys(DEFAULTS).filter(siteKey)).then(() => respond(true), () => respond(false));
    return true;
  }
  const { patch, expected } = msg;
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return respond(false);
  if (expected !== undefined && (!expected || typeof expected !== "object" || Array.isArray(expected) ||
      Object.keys(expected).some(key => !Object.hasOwn(patch, key) || !siteKey(key)))) return respond(false);
  for (const [key, value] of Object.entries(patch)) {
    const id = key === "streamer.last" && patch["streamer.preset"] === "off" ? "streamer.preset" : key;
    if (!siteKey(id) || typeof value !== typeof DEFAULTS[id]) return respond(false);
    if (typeof value === "string" && (value.length > 100_000 || (CHOICES[id] && !CHOICES[id].includes(value)))) return respond(false);
    if (typeof value === "number" && (!Number.isFinite(value) || value < RANGES[id][0] || value > RANGES[id][1])) return respond(false);
    if (id === "theme.accent" && !/^#[0-9a-f]{6}$/i.test(String(value))) return respond(false);
  }
  saveSettings(patch, expected).then(() => respond(true), () => respond(false));
  return true;
});
// Friend imports and theme edits hold their turn until the write finishes or the tab closes.
let panelWrite = Promise.resolve();
chrome.runtime.onConnect.addListener(port => {
  if (port.name !== "rx-panel-write") return;
  const sender = port.sender;
  if (sender?.id !== chrome.runtime.id || (!onRoblox(sender) &&
      sender.url?.split(/[?#]/)[0] !== chrome.runtime.getURL("options/options.html"))) {
    port.disconnect();
    return;
  }
  const closed = new Promise<void>(resolve => port.onDisconnect.addListener(() => resolve()));
  panelWrite = panelWrite.then(() => {
    try { port.postMessage(true); } catch { return; } // closed while waiting
    return closed;
  });
});

// One-time work runs at install/update and browser start, not on every wake: stored settings only change shape with an update.
chrome.runtime.onInstalled.addListener((d) => { void migrateSettings(); if (d.reason === "install") void chrome.runtime.openOptionsPage(); });
chrome.runtime.onStartup.addListener(() => void migrateSettings());
import "./bannedRoute";
import "./playtime";
import "./notify";
import "./outfitTabs";
import "./openpage";
import "./devforumRoute";
import "./rolimons";
import "./accounts";
import "./contextmenu";
import "./mcp";
import "./updates";
