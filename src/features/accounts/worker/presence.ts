// The worker's half of "Appear offline" and "Appear as In Studio": what a page should do, the yes and the no, and the one browser rule that keeps
// Roblox's pages from saying "I am here". While it is not certain who is signed in, nothing is blocked.
import { account, login, readSettings, type Snapshot } from "../../../core/worker";
import type { PresenceDo, PresenceSaid } from "../messages";

type Mode = PresenceSaid["mode"];
/** `mark`: the login it was given with, as a hash. */
type Yes = { uid: number; mode: Mode; mark: string };
const YES = "roxtra.presence", NO = "rx.presence.no", RULE = 91001, WHO_MS = 15_000;

/** Joining and playing use other addresses: this one only, or a launch could be hit. */
export const block = (on: boolean): Promise<void> => chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [RULE], addRules: on ? [{
  id: RULE, priority: 1, action: { type: "block" as chrome.declarativeNetRequest.RuleActionType },
  condition: { urlFilter: "||apis.roblox.com/user-heartbeats-api/pulse", initiatorDomains: ["roblox.com"], resourceTypes: ["xmlhttprequest", "ping"] as chrome.declarativeNetRequest.ResourceType[] },
}] : [] });

const choice = (get: Snapshot["get"]): Mode | null => get("presence.offline") ? "offline" : get("presence.studio") ? "studio" : null;
const savedYes = async () => (await chrome.storage.local.get(YES))[YES] as Yes | undefined;

let line: Promise<unknown> = Promise.resolve();
/** One at a time, in the order it came in: an older question must not take the rule of a newer one away, and a newer one must not find the yes that a save is about to remove. */
const next = <T>(run: () => Promise<T>): Promise<T> => { const mine = line.then(run); line = mine.catch(() => {}); return mine; };

/** How often each choice was found not to be the one, after a save. More than when a question came in: its choice ended meanwhile, also when it is on again now. */
const ended: Record<Mode, number> = { offline: 0, studio: 0 };
export async function presenceSettings(get: Snapshot["get"]): Promise<void> {
  const mode = choice(get);
  for (const m of ["offline", "studio"] as const) if (m !== mode) ended[m]++;
  await Promise.all([mode !== "offline" && block(false), next(async () => { // the rule goes at once, whatever is running
    if (!mode) await chrome.storage.session.remove(NO);
    const yes = await savedYes();
    if (yes && yes.mode !== mode) await chrome.storage.local.remove(YES);
  })]);
}

async function work(said: PresenceSaid | null, before: typeof ended, late: AbortSignal): Promise<PresenceDo> {
  const swaps = login.revision(), mode = choice((await readSettings()).get);
  const mark = mode && await login.mark();
  if (!mode || !mark) { await block(false); return null; }
  let yes = await savedYes();
  if (said || yes?.mode !== mode || yes.mark !== mark) await block(false);

  const who = yes?.mark === mark ? yes.uid : await account({ signal: late });
  const no = (await chrome.storage.session.get(NO))[NO], same = async () => await login.mark() === mark && choice((await readSettings()).get) === mode && ended[mode] === before[mode] && swaps === login.revision();
  if (!await same()) { await block(false); return null; }
  if (yes && yes.uid !== who) { yes = undefined; await chrome.storage.local.remove(YES); }

  const key = `${who} ${mode}`;
  // a "Not now" on a question that is still open here, after a yes in another tab: the yes stays
  if (said?.as === who && said.mode === mode && (said.yes || yes?.mode !== mode)) {
    if (!said.yes) { await chrome.storage.session.set({ [NO]: key }); await chrome.storage.local.remove(YES); return null; }
    await chrome.storage.session.remove(NO);
  } else if (yes?.mode !== mode) return no === key ? null : "ask";
  if (ended[mode] !== before[mode]) return null;
  if (yes?.mode !== mode || yes.mark !== mark) await chrome.storage.local.set({ [YES]: { uid: who, mode, mark } satisfies Yes });
  if (mode === "offline") await block(true);
  let sure = false;
  try { sure = await same(); } finally { if (!sure) await block(false); }
  return sure ? mode : null;
}

/** What counts, and the time to wait, is from when it came in, not from its turn: a yes that waited can have ended, and nobody waits longer than for one answer. */
export function decide(said: PresenceSaid | null): Promise<PresenceDo> {
  const before = { ...ended }, late = AbortSignal.timeout(WHO_MS);
  return next(() => work(said, before, late));
}
