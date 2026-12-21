// "Appear offline" (content/presenceUi.ts, after the user's in-page approval): one dynamic rule that blocks roblox.com's presence
// heartbeat. Removed by the same message with block:false.
// Adapted from RoValra (GPL-3.0) public/Assets/Rules/StatusRules.json@4c2206d
const RULE_ID = 91001;

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (msg?.type !== "rx-presence" || sender.id !== chrome.runtime.id || !sender.url?.startsWith("https://www.roblox.com/")) return;
  chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [RULE_ID],
    addRules: msg.block === true ? [{
      id: RULE_ID, priority: 1, action: { type: "block" },
      condition: { urlFilter: "||apis.roblox.com/user-heartbeats-api/pulse", initiatorDomains: ["roblox.com"], resourceTypes: ["xmlhttprequest"] },
    } as chrome.declarativeNetRequest.Rule] : [],
  }).then(() => respond(true), () => respond(false));
  return true;
});
