// Banned-profile routing helper (one of several background files; see background.ts for the list).
// Roblox answers a banned user's /users/<id>/profile with a server-side 302 to /request-error?code=404, so no
// content script ever sees the profile URL. This remembers the id (per tab, 20 s) and hands it to the
// request-error content script, which decides with one users API call whether to send you to /banned-users/<id>/profile.
import { profileUserId, type VisitRecord } from "../shared/banned";

const key = (tabId: number) => `rx.bp.${tabId}`;

if (chrome.webNavigation?.onBeforeNavigate) {
  chrome.webNavigation.onBeforeNavigate.addListener((d) => {
    if (d.frameId !== 0) return;
    let uid = 0;
    try { uid = profileUserId(new URL(d.url).pathname); } catch { /* ignore */ }
    if (uid) chrome.storage.session.set({ [key(d.tabId)]: { uid, t: Date.now() } satisfies VisitRecord });
  }, { url: [{ hostEquals: "www.roblox.com", pathContains: "/profile" }] });
}

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (msg?.type !== "rx-take-profile-visit" || sender.tab?.id == null) return;
  const k = key(sender.tab.id);
  chrome.storage.session.get(k).then((got) => {
    chrome.storage.session.remove(k); // one-shot: a later real 404 must not reuse it
    respond((got[k] as VisitRecord | undefined) ?? null);
  }, () => respond(null));
  return true; // async response
});
