// Who can join me, who sees me online: reading both and planning the exact changes. Rules only.
// Adapted from RoValra (GPL-3.0) content/features/navigation/privacyToggles/{joinStatus,onlineStatus}.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { isObj, list, text } from "../data/read";

export type PrivacyKey = "whoCanJoinMeInExperiences" | "whoCanSeeMyOnlineStatus";
export type PrivacyOpt = { value: string; label: string };
export type PrivacySetting = { key: PrivacyKey; current: string; options: PrivacyOpt[] };
export type Change = { key: PrivacyKey; from: string; to: string };
export const JOIN = "whoCanJoinMeInExperiences", ONLINE = "whoCanSeeMyOnlineStatus";
export const settingTitle = (k: PrivacyKey): string => (k === JOIN ? "Who can join me in experiences" : "Who can see my online status");

// widest (0) to narrowest (5). Roblox refuses "who can join me" wider than "who sees me online"
const RANK: Readonly<Record<PrivacyKey, Readonly<Record<string, number>>>> = {
  [ONLINE]: { AllUsers: 0, Everyone: 0, FriendsFollowingAndFollowers: 1, FriendsAndFollowing: 2, Friends: 3, TrustedFriends: 4, NoOne: 5 },
  [JOIN]: { All: 0, Everyone: 0, Followers: 1, Following: 2, Friends: 3, TrustedFriends: 4, NoOne: 5 },
};
const WORDS = ["Everyone", "Friends, people I follow and my followers", "Friends and people I follow", "Friends", "Trusted friends", "No one"];
export const privacyLabel = (value: string): string => WORDS[RANK[ONLINE][value] ?? RANK[JOIN][value] ?? -1] ?? value.replace(/([a-z])([A-Z])/g, "$1 $2");

/** Both settings out of Roblox's `settings-and-options`. A part that is missing is left out. */
export const parsePrivacy = (raw: unknown): PrivacySetting[] => ([JOIN, ONLINE] as const).flatMap((key) => {
  const o = isObj(raw) && isObj(raw[key]) ? raw[key] : {}, current = text(o["currentValue"]);
  const values = new Set(list(o["options"]).map((x) => (isObj(x) && isObj(x["option"]) ? text(x["option"]["optionValue"]) : "")).filter(Boolean));
  return current && values.size ? [{ key, current, options: [...values].map((value) => ({ value, label: privacyLabel(value) })) }] : [];
});

/** What Roblox will take: join can't be wider than online. A narrower online is always fine, `planPrivacy` narrows join with it. */
export function selectable(target: PrivacySetting, other: PrivacySetting | undefined): PrivacyOpt[] {
  const floor = target.key === JOIN && other ? RANK[ONLINE][other.current] : undefined;
  return floor === undefined ? target.options : target.options.filter((o) => (RANK[JOIN][o.value] ?? 99) >= floor);
}
/** Every change one choice makes, in the order to send them. Join is narrowed first: while it is wider, Roblox may refuse the other. */
export function planPrivacy(key: PrivacyKey, to: string, all: readonly PrivacySetting[]): Change[] {
  const me = all.find((s) => s.key === key), join = all.find((s) => s.key === JOIN);
  if (!me || to === me.current || !me.options.some((o) => o.value === to)) return [];
  const change = { key, from: me.current, to }, floor = RANK[ONLINE][to];
  if (key !== ONLINE || !join || floor === undefined || (RANK[JOIN][join.current] ?? 99) >= floor) return [change];
  const fix = join.options.find((o) => RANK[JOIN][o.value] === floor);
  return fix ? [{ key: JOIN, from: join.current, to: fix.value }, change] : [change];
}

export type PrivacyRun = { done: Change[]; stopped: Change | null; error?: unknown };
/** Send the plan one by one. The first refusal ends it, and the answer says exactly what did change. */
export async function runPrivacy(plan: readonly Change[], send: (c: Change) => Promise<unknown>): Promise<PrivacyRun> {
  const done: Change[] = [];
  for (const c of plan) try { await send(c); done.push(c); } catch (error) { return { done, stopped: c, error }; }
  return { done, stopped: null };
}

const said = (c: Change): string => `${settingTitle(c.key)}: ${privacyLabel(c.to)}`;
/** What to tell the user after a run: what did change, what did not and why, and what nobody can know (`unclear`: it may have worked). */
export function privacyResult(r: PrivacyRun, why: { unclear: boolean; message: string } | null): { good: boolean; text: string } {
  if (!r.stopped) return { good: true, text: `Saved. ${r.done.map(said).join(". ")}.` };
  const stop = why?.unclear ? `This may have been saved, Roblox did not answer: ${said(r.stopped)}.` : `Not changed: ${settingTitle(r.stopped.key)}.${why ? ` ${why.message}` : ""}`;
  return { good: false, text: `${r.done.length ? `Changed: ${r.done.map(said).join(". ")}. ` : ""}${stop} Check your privacy settings on Roblox.` };
}
