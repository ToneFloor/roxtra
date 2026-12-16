// The toolbar button opens the quick panel (options/popup.html, set in the manifest). The imports below add the background work:
// playtime and notification polling, the Rolimons cache, the account switcher (swaps login cookies), context menus and page
// routes. Most of it is off until its setting is on.
import { migrateSettings } from "../shared/settingsCore";
void migrateSettings();
// First install only: open the settings page, which greets new users with the welcome card (presets and the six headline features)
chrome.runtime.onInstalled.addListener((d) => { if (d.reason === "install") void chrome.runtime.openOptionsPage(); });
import "./bannedRoute";
import "./playtime";
import "./notify";
import "./outfitTabs";
import "./openpage";
import "./devforumRoute";
import "./rolimons";
import "./accounts";
import "./contextmenu";
