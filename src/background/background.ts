// Toolbar button → open settings. The imports below add the background work: playtime and notification polling, the Rolimons
// cache, the account switcher (swaps login cookies), context menus and page routes. Most of it is off until its setting is on.
import { migrateSettings } from "../shared/settingsCore";
void migrateSettings();
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
import "./bannedRoute";
import "./playtime";
import "./notify";
import "./outfitTabs";
import "./openpage";
import "./devforumRoute";
import "./rolimons";
import "./accounts";
import "./contextmenu";
