// The toolbar button opens the quick panel (options/popup.html, set in the manifest). The imports below add the background work:
// playtime and notification polling, the Rolimons cache, the account switcher (swaps login cookies), context menus and page
// routes. Most of it is off until its setting is on.
import { migrateSettings } from "../shared/settingsCore";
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
