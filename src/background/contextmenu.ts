// Right-click menu on roblox.com links and pages: "Copy ID", "Copy clean link" and, on experiences, "Copy universe ID" (setting ui.contextMenu).
// Idea from BTRoblox's copy-id context items; the code is ROXTRA's own. Uses the browser's own context menu
// (contextMenus permission), shown only for links to Roblox games, items, bundles, users, communities, badges, passes
// and library assets on www.roblox.com. The click hands the text to the tab's content script (content/copyhelper.ts),
// which writes it to the clipboard. Only "Copy universe ID" asks Roblox for anything (one lookup, made by that content script); nothing is stored.
import { loadSettings } from "../shared/settingsCore";
import { onPing } from "../shared/workerPing";
import { linkTarget, MENU_PATTERNS } from "../shared/btrextras";

const LINK_ID = "rx-copy-id", LINK_URL = "rx-copy-link", PAGE_ID = "rx-copy-page-id", LINK_UNIV = "rx-copy-universe", PAGE_UNIV = "rx-copy-page-universe";
const GAME_PATTERNS = ["https://www.roblox.com/games/*", "https://www.roblox.com/*/games/*"];
let last: boolean | null = null;

async function sync(): Promise<void> {
  if (!chrome.contextMenus) return;
  const on = (await loadSettings())["ui.contextMenu"] === true;
  if (on === last) return;
  last = on;
  await chrome.contextMenus.removeAll();
  if (!on) return;
  const docs = ["https://www.roblox.com/*"];
  chrome.contextMenus.create({ id: LINK_ID, title: "Copy ID", contexts: ["link"], targetUrlPatterns: MENU_PATTERNS, documentUrlPatterns: docs });
  chrome.contextMenus.create({ id: LINK_URL, title: "Copy clean link", contexts: ["link"], targetUrlPatterns: MENU_PATTERNS, documentUrlPatterns: docs });
  chrome.contextMenus.create({ id: PAGE_ID, title: "Copy this page's ID", contexts: ["page"], documentUrlPatterns: MENU_PATTERNS });
  chrome.contextMenus.create({ id: LINK_UNIV, title: "Copy universe ID", contexts: ["link"], targetUrlPatterns: GAME_PATTERNS, documentUrlPatterns: docs });
  chrome.contextMenus.create({ id: PAGE_UNIV, title: "Copy universe ID", contexts: ["page"], documentUrlPatterns: GAME_PATTERNS });
}

if (chrome.contextMenus) {
  chrome.runtime.onInstalled.addListener(() => { last = null; void sync(); });
  chrome.runtime.onStartup.addListener(() => { last = null; void sync(); });
  onPing((keys) => { if (keys.includes("roxtra.settings")) void sync(); }); // a settings save messages the worker (no storage.onChanged)
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    const page = info.menuItemId === PAGE_ID || info.menuItemId === PAGE_UNIV;
    const t = linkTarget(page ? info.pageUrl : info.linkUrl);
    if (!t || tab?.id === undefined) return;
    if (info.menuItemId === LINK_UNIV || info.menuItemId === PAGE_UNIV) {
      if (t.kind !== "game") return;
      chrome.tabs.sendMessage(tab.id, { type: "rx-copy", universeOf: t.id }, { frameId: info.frameId ?? 0 }).catch(() => {});
      return;
    }
    const text = info.menuItemId === LINK_URL ? t.url : String(t.id);
    chrome.tabs.sendMessage(tab.id, { type: "rx-copy", text, what: info.menuItemId === LINK_URL ? "Link" : "ID" }, { frameId: info.frameId ?? 0 }).catch(() => {});
  });
}
