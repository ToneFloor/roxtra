// The toolbar button opens the quick panel (options/popup.html, set in the manifest). The imports below add the background work:
// playtime and notification polling, the Rolimons cache, the account switcher (swaps login cookies), context menus and page
// routes. Most of it is off until its setting is on.
import { DEFAULTS, migrateSettings, saveSettings } from "../shared/settingsCore";
import { ACCOUNT_ACTIONS } from "../shared/settingsDefaults";
import { CSS_ID } from "../shared/settingsImport";

// Only our top-level Roblox content script can request a site edit. Reject the entire patch on any forbidden key.
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (msg?.type !== "rx-save-settings" || sender.id !== chrome.runtime.id || sender.frameId !== 0 ||
      !sender.url?.startsWith("https://www.roblox.com/")) return;
  const patch = msg.patch;
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return respond(false);
  for (const [id, value] of Object.entries(patch)) {
    if (id === "streamer.last" && patch["streamer.preset"] === "off" && typeof value === "string") continue;
    if (!Object.hasOwn(DEFAULTS, id) || id === CSS_ID || ACCOUNT_ACTIONS.includes(id) ||
        typeof value !== typeof DEFAULTS[id]) return respond(false);
  }
  saveSettings(patch).then(() => respond(true), () => respond(false));
  return true;
});
// One-time work runs at install/update and browser start, not on every wake: stored settings only change shape with an update.
// First install only: open the settings page, which greets new users with the welcome card (presets and the six headline features)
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
