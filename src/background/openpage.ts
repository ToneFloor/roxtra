// Power Search and the settings button of ROXTRA section headers can open Roxtra's own pages (settings, playtime), which a
// web page cannot do itself. Only these two fixed pages are ever opened; the message carries a name and, for settings, an
// optional search text (sent as a query parameter of the fixed page, never a URL of its own).
import { allowMessage } from "./msgLimit";

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type !== "rx-open-page" || sender.id !== chrome.runtime.id || !allowMessage(msg.type, sender)) return;
  const q = msg.page === "options" && typeof msg.q === "string" ? msg.q.slice(0, 80) : "";
  if (q) chrome.tabs.create({ url: chrome.runtime.getURL("options/options.html?q=" + encodeURIComponent(q)) });
  else if (msg.page === "options") chrome.runtime.openOptionsPage();
  else if (msg.page === "playtime") chrome.tabs.create({ url: chrome.runtime.getURL("options/playtime.html") });
});
