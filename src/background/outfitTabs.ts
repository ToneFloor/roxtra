// The outfit detail view's "Open all items" button asks us to open item pages (a web page cannot open
// several tabs from one click; the popup blocker stops all but the first). Only plain catalog links are accepted.
import { OPEN_ALL_MAX, isOpenableCatalogUrl } from "../shared/outfitMath";
import { allowMessage } from "./msgLimit";

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type !== "rx-open-tabs" || sender.id !== chrome.runtime.id || !Array.isArray(msg.urls) || !allowMessage(msg.type, sender)) return;
  const urls = (msg.urls as unknown[]).filter(isOpenableCatalogUrl).slice(0, OPEN_ALL_MAX);
  urls.forEach((url, i) => chrome.tabs.create({ url, active: false, ...(sender.tab ? { index: sender.tab.index + 1 + i } : {}) }));
});
