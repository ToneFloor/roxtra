// "Appear offline": one rule that stops Roblox's pages from saying "I am online". It matches that one address and nothing else, so a game launch
// never meets it. A session rule: the browser itself forgets it on a restart and on an update of ROXTRA, so it can't be left behind.
// Adapted from RoValra (GPL-3.0) public/Assets/Rules/StatusRules.json @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// What a Roblox page should do about your status: nothing, ask you first, or go on with what you agreed to. The yes belongs to one account and one
// choice; while it is not certain who is signed in, nothing is blocked and nothing is sent.
import { account, login, readSettings, type Snapshot } from "../../../core/worker";
import type { PresenceDo, PresenceSaid } from "../messages";

type Mode = "offline" | "studio";
const YES = "roxtra.presence", NO = "rx.presence.no", RULE = 91001;
/** Offline wins when both are on. */
const wanted = (get: Snapshot["get"]): Mode | null => get("presence.offline") ? "offline" : get("presence.studio") ? "studio" : null;
export const block = (on: boolean): Promise<void> => chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [RULE], addRules: on ? [{
  id: RULE, priority: 1, action: { type: "block" }, condition: { urlFilter: "||apis.roblox.com/user-heartbeats-api/pulse", initiatorDomains: ["roblox.com"], resourceTypes: ["xmlhttprequest", "ping"] },
} as chrome.declarativeNetRequest.Rule] : [] });
let offs = 0;
/** After every settings save. Switched off: the rule goes now, and the next time ROXTRA asks again. */
export async function presenceSettings(get: Snapshot["get"]): Promise<void> {
  const mode = wanted(get);
  if (mode !== "offline") await block(false);
  if (!mode) { offs++; await chrome.storage.local.remove(YES); await chrome.storage.session.remove(NO); }
}

/** `mark`: the login it was said with (a short hash), so most pages need no request. */
type Yes = { uid: number; mode: Mode; mark: string };
const now = async () => wanted((await readSettings()).get);

export async function decide(said: PresenceSaid | null): Promise<PresenceDo> {
  const mode = await now(), turn = login.revision(), was = offs, mark = await login.mark();
  let yes = (await chrome.storage.local.get(YES))[YES] as Yes | undefined;
  if (mode !== "offline" || !mark || yes?.mark !== mark || yes.mode !== mode) await block(false);
  if (!mode || !mark) return null; // off, signed out, or logins are being swapped
  let uid = yes?.uid;
  if (yes?.mark !== mark || said) {
    uid = await account({ signal: AbortSignal.timeout(15_000) });
    if (login.revision() !== turn || await now() !== mode || offs !== was) return null; // an answer that comes after the switch went off is not kept
    const agreed = said?.mode === mode && said.as === uid;
    if (agreed && !said.yes) { await chrome.storage.session.set({ [NO]: `${uid} ${mode}` }); return null; }
    yes = agreed ? { uid, mode, mark } : yes?.uid === uid ? { ...yes, mark } : undefined; // the same person with a new login, or someone else
    if (yes) await chrome.storage.local.set({ [YES]: yes }); else await chrome.storage.local.remove(YES);
  }
  if (yes?.mode !== mode) return (await chrome.storage.session.get(NO))[NO] === `${uid} ${mode}` ? null : "ask";
  if (mode === "offline") await block(true);
  if (await now() === mode && login.revision() === turn) return mode;
  await block(false); // switched off, or another login, while this ran
  return null;
}
