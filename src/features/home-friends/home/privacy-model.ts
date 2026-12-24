// The rules of the two privacy buttons: what Roblox accepts, what one choice changes, and what to say afterwards. It sends nothing itself.
import { isObj, list, text } from "../data/read";

export const JOIN = "whoCanJoinMeInExperiences", ONLINE = "whoCanSeeMyOnlineStatus";
export type PrivacyKey = typeof JOIN | typeof ONLINE;
/** `value` is Roblox's word, `label` ours. */
export type PrivacyOpt = { value: string; label: string };
export type PrivacySetting = { key: PrivacyKey; current: string; options: PrivacyOpt[] };
export type Change = { key: PrivacyKey; from: string; to: string };

/** From the widest circle to the narrowest. The two settings have different words for the same one. */
const CIRCLES: readonly { label: string; words: readonly string[] }[] = [
  { label: "Everyone", words: ["All", "AllUsers", "Everyone"] },
  { label: "Friends, followers, people I follow", words: ["Followers", "FriendsFollowingAndFollowers"] },
  { label: "Friends and anyone I follow", words: ["Following", "FriendsAndFollowing"] },
  { label: "Friends", words: ["Friends"] },
  { label: "Trusted friends", words: ["TrustedFriends"] },
  { label: "No one", words: ["NoOne"] },
];
/** A higher number is a narrower circle. -1: a word we don't know, so nothing can be said about it. */
const circle = (word: string): number => CIRCLES.findIndex((c) => c.words.includes(word));

export const settingTitle = (k: PrivacyKey): string => k === JOIN ? "Who can join me" : "Who sees me online"; // the names on the buttons
export const privacyLabel = (value: string): string => CIRCLES[circle(value)]?.label ?? value.replace(/(?<=[^A-Z\s])(?=[A-Z])/g, " ");

/** Join first. A setting that can't be read whole is left out. */
export function parsePrivacy(raw: unknown): PrivacySetting[] {
  return ([JOIN, ONLINE] as const).flatMap((key): PrivacySetting[] => {
    const s = isObj(raw) ? raw[key] : null;
    if (!isObj(s)) return [];
    const current = text(s["currentValue"]), words = list(s["options"]).map((o) => isObj(o) && isObj(o["option"]) ? text(o["option"]["optionValue"]) : "").filter(Boolean);
    return current && words.length ? [{ key, current, options: [...new Set(words)].map((value) => ({ value, label: privacyLabel(value) })) }] : [];
  });
}

/** Roblox refuses a join circle wider than the online one. What we can't judge is offered: Roblox will. */
export function selectable(target: PrivacySetting, other: PrivacySetting | undefined): PrivacyOpt[] {
  const widest = target.key === JOIN && other ? circle(other.current) : -1;
  return target.options.filter((o) => { const c = circle(o.value); return c < 0 || c >= widest; });
}

/** Every change one choice makes, in the order they are sent. */
export function planPrivacy(key: PrivacyKey, to: string, all: readonly PrivacySetting[]): Change[] {
  const settings = new Map(all.map((s) => [s.key, s])), target = settings.get(key), join = settings.get(JOIN);
  const offered = target?.options.some((o) => o.value === to);
  if (!target || !offered || to === target.current) return [];
  const plan: Change[] = [];
  if (key === ONLINE && join) {
    const today = circle(join.current), wanted = circle(to), same = join.options.find((o) => circle(o.value) === wanted);
    if (same && today >= 0 && today < wanted) plan.push({ key: JOIN, from: join.current, to: same.value }); // first: online is refused while join is wider
  }
  plan.push({ key, from: target.current, to });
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
