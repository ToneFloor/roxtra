// The rules of the two privacy buttons: what Roblox accepts, what one choice changes, and what to say afterwards. It sends nothing itself.
import { isObj, list, text } from "../data/read";

export const JOIN = "whoCanJoinMeInExperiences", ONLINE = "whoCanSeeMyOnlineStatus";
export type PrivacyKey = typeof JOIN | typeof ONLINE;
export type PrivacyOpt = { value: string; label: string };
export type PrivacySetting = { key: PrivacyKey; current: string; options: PrivacyOpt[] };
export type Change = { key: PrivacyKey; from: string; to: string };

/** Wide to narrow: our words, then Roblox's names for that step in both settings. Roblox refuses a join step above the online one. */
const STEPS: readonly (readonly [label: string, ...values: string[]])[] = [
  ["Everyone", "All", "AllUsers", "Everyone"],
  ["Friends, people I follow and my followers", "Followers", "FriendsFollowingAndFollowers"],
  ["Friends and people I follow", "Following", "FriendsAndFollowing"],
  ["Friends", "Friends"],
  ["Trusted friends", "TrustedFriends"],
  ["No one", "NoOne"],
];
/** -1: a value nobody knows. */
const step = (value: string): number => STEPS.findIndex(([, ...values]) => values.includes(value));

export const settingTitle = (k: PrivacyKey): string => (k === JOIN ? "Who can join me in games" : "Who can see my online status");
export const privacyLabel = (value: string): string => STEPS[step(value)]?.[0] ?? value.replace(/([a-z\d])([A-Z])/g, "$1 $2");

export function parsePrivacy(raw: unknown): PrivacySetting[] {
  return ([JOIN, ONLINE] as const).flatMap((key) => {
    const s = isObj(raw) ? raw[key] : null;
    if (!isObj(s)) return [];
    const current = text(s["currentValue"]), values = new Set(list(s["options"]).map((o) => (isObj(o) && isObj(o["option"]) ? text(o["option"]["optionValue"]) : "")).filter(Boolean));
    return current && values.size ? [{ key, current, options: [...values].map((value) => ({ value, label: privacyLabel(value) })) }] : [];
  });
}

export function selectable(target: PrivacySetting, other: PrivacySetting | undefined): PrivacyOpt[] {
  const widest = target.key === JOIN && other ? step(other.current) : -1;
  return target.options.filter(({ value }) => step(value) < 0 || step(value) >= widest);
}

/** Every change one choice makes, in sending order. */
export function planPrivacy(key: PrivacyKey, to: string, all: readonly PrivacySetting[]): Change[] {
  const target = all.find((s) => s.key === key), join = all.find((s) => s.key === JOIN);
  if (!target || target.current === to || !target.options.some((o) => o.value === to)) return [];
  const plan: Change[] = [{ key, from: target.current, to }];
  if (key === ONLINE && join && step(join.current) >= 0 && step(join.current) < step(to)) {
    const narrow = join.options.find((o) => step(o.value) === step(to));
    if (narrow) plan.unshift({ key: JOIN, from: join.current, to: narrow.value }); // first: Roblox may refuse the other while join is wider
  }
  return plan;
}

export type PrivacyRun = { done: Change[]; stopped: Change | null; error?: unknown };
/** One by one. The first failure ends it, and nothing is tried again. */
export async function runPrivacy(plan: readonly Change[], send: (c: Change) => Promise<unknown>): Promise<PrivacyRun> {
  const done: Change[] = [];
  for (const c of plan) {
    try { await send(c); } catch (error) { return { done, stopped: c, error }; }
    done.push(c);
  }
  return { done, stopped: null };
}

/** `why`: what is known about the change that stopped it. */
export function privacyResult(r: PrivacyRun, why: { unclear: boolean; message: string } | null): { good: boolean; text: string } {
  const say = (c: Change) => `${settingTitle(c.key)}: ${privacyLabel(c.to)}.`, done = r.done.map(say).join(" ");
  if (!r.stopped) return { good: true, text: `Saved. ${done}` };
  return { good: false, text: [
    done && `Changed: ${done}`,
    why?.unclear ? `This may have been saved, Roblox did not answer: ${say(r.stopped)}` : `Not changed: ${settingTitle(r.stopped.key)}.`,
    !why?.unclear && why?.message,
    "Check your privacy settings on Roblox.",
  ].filter(Boolean).join(" ") };
}
