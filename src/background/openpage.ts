// Power Search can open Roxtra's own pages (settings, playtime), which a web page cannot do itself.
// Only these two fixed pages are ever opened; the message carries a name, never a URL.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type !== "rx-open-page" || sender.id !== chrome.runtime.id) return;
  if (msg.page === "options") chrome.runtime.openOptionsPage();
  else if (msg.page === "playtime") chrome.tabs.create({ url: chrome.runtime.getURL("options/playtime.html") });
});
