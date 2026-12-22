// "Appear offline": one rule that stops Roblox's pages from saying "I am online". It matches that one address and nothing else, so a game launch
// never meets it. A session rule: the browser itself forgets it on a restart and on an update of ROXTRA, so it can't be left behind.
// Adapted from RoValra (GPL-3.0) public/Assets/Rules/StatusRules.json @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import type { Snapshot } from "../../../core/worker";

export type Mode = "offline" | "studio";
export const YES = "roxtra.presence", NO = "rx.presence.no", RULE = 91001;
/** Offline wins when both are on. */
export const wanted = (get: Snapshot["get"]): Mode | null => get("presence.offline") ? "offline" : get("presence.studio") ? "studio" : null;
export const block = (on: boolean): Promise<void> => chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [RULE], addRules: on ? [{
  id: RULE, priority: 1, action: { type: "block" }, condition: { urlFilter: "||apis.roblox.com/user-heartbeats-api/pulse", initiatorDomains: ["roblox.com"], resourceTypes: ["xmlhttprequest", "ping"] },
} as chrome.declarativeNetRequest.Rule] : [] });
/** After every settings save. Switched off: the rule goes now, and the next time ROXTRA asks again. */
export async function presenceSettings(get: Snapshot["get"]): Promise<void> {
  const mode = wanted(get);
  if (mode !== "offline") await block(false);
  if (!mode) { await chrome.storage.local.remove(YES); await chrome.storage.session.remove(NO); }
}
