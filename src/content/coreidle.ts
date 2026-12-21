// Always-on, document_idle: player peek gate + the Power Search hook in ONE content script. Both are listener-only until
// used (Power Search loads its window with import() on first open, see powersearch.ts).
import "./peekGate"; // the peek card itself (peek.ts = content/peek-ui.js) loads on the first hover over a player link
import "./powersearch";
import "./gearmenu"; // gear-menu shortcut to the ROXTRA tab: two delegated listeners, reads settings only when the gear is used
import "./accountsLauncher"; // Roblox's "Switch Accounts" opens ROXTRA unless disabled.
import "./copyhelper"; // clipboard end of the right-click Copy ID menu: one message listener, nothing else
import { loadSettings } from "../shared/settingsCore";
// RoValra trade lane (2026-12-21): trade pages and /plus have no bundle of their own (content/rvtrade-ui.js reads its switches)
if (/^\/([a-z]{2}(-[a-z]{2})?\/)?(trades|plus|users\/\d+\/trade)\b/i.test(location.pathname)) import(chrome.runtime.getURL("content/rvtrade-ui.js")).catch(String);
// chat "Mark all as read" / "Hide chat unread badges": chatRead.ts (content/chat-ui.js) checks the login and watches the settings itself
void loadSettings().then((s) => { if (s["chat.readAll"] || s["chat.noBadges"]) import(chrome.runtime.getURL("content/chat-ui.js")).catch(String); });
