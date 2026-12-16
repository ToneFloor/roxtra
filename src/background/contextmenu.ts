// Right-click menu on roblox.com links and pages: "Copy ID" and "Copy clean link" (setting ui.contextMenu).
// Idea from BTRoblox's copy-id context items; the code is ROXTRA's own. Uses the browser's own context menu
// (contextMenus permission), shown only for links to Roblox games, items, bundles, users, communities, badges, passes
// and library assets on www.roblox.com. The click hands the text to the tab's content script (content/copyhelper.ts),
// which writes it to the clipboard. Nothing is requested from Roblox; nothing is stored.
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { linkTarget, MENU_PATTERNS } from "../shared/btrextras";

const LINK_ID = "rx-copy-id", LINK_URL = "rx-copy-link", PAGE_ID = "rx-copy-page-id";
let last: boolean | null = null;

async function sync(s?: Settings): Promise<void> {
  if (!chrome.contextMenus) return;
  const on = (s ?? (await loadSettings()))["ui.contextMenu"] === true;
  if (on === last) return;
  last = on;
  await chrome.contextMenus.removeAll();
  if (!on) return;
  const docs = ["https://www.roblox.com/*"];
  chrome.contextMenus.create({ id: LINK_ID, title: "Copy ID", contexts: ["link"], targetUrlPatterns: MENU_PATTERNS, documentUrlPatterns: docs });
  chrome.contextMenus.create({ id: LINK_URL, title: "Copy clean link", contexts: ["link"], targetUrlPatterns: MENU_PATTERNS, documentUrlPatterns: docs });
  chrome.contextMenus.create({ id: PAGE_ID, title: "Copy this page's ID", contexts: ["page"], documentUrlPatterns: MENU_PATTERNS });
}

if (chrome.contextMenus) {
  chrome.runtime.onInstalled.addListener(() => { last = null; void sync(); });
  chrome.runtime.onStartup.addListener(() => { last = null; void sync(); });
  watchSettings((s) => void sync(s));
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    const t = linkTarget(info.menuItemId === PAGE_ID ? info.pageUrl : info.linkUrl);
    if (!t || tab?.id === undefined) return;
    const text = info.menuItemId === LINK_URL ? t.url : String(t.id);
    chrome.tabs.sendMessage(tab.id, { type: "rx-copy", text, what: info.menuItemId === LINK_URL ? "Link" : "ID" }, { frameId: info.frameId ?? 0 }).catch(() => {});
  });
}
