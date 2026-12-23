// The one place that changes this area's saved data: pins, categories and titles, and the friend snapshot.
// Every edit changes one thing inside core's "read, change, save" step. No caller can save a whole list it kept in memory.
// `me` is the account the screen was drawn for. A list we can't read is left alone and the edit is refused.
import { updateFor, userId } from "../../../core/store";
import { addCategory, assign, BEST_ID, CATS, deleteCategory, editCategory, nameProblem, openCats, restoreCategory, setTitle, titlesFull, cleanTitle, MAX_TITLES, type CategoryState } from "./cats";
import { openPins, PINS, togglePinned } from "./pins";
import { Unreadable } from "./read";
import { own, readMine, type Key } from "./saved.shared";
export { onSaved, readCats, readPins } from "./saved.shared";
import { checkFriends, dismissGone, forgetFriends, openTracking, restoreGone, TRACK, type FriendRef, type GoneEntry, type Tracking } from "./track";

/** An edit that was refused, with a sentence for the user. */
export class Refused extends Error { override name = "Refused"; }
/** What to tell the user when an edit did not work. */
export const whyNot = (e: unknown): string => e instanceof Refused ? e.message
  : e instanceof Unreadable ? "ROXTRA can't read what is saved here, so it changed nothing." : "Couldn't save. Try again.";

async function change<T>(me: number, key: Key, open: (v: unknown) => T, edit: (now: T) => T): Promise<T> {
  if (!userId(me)) throw new Refused("Log in to Roblox first.");
  await own(me, key);
  let after!: T; // the step may run twice when another tab was faster: the last run is the one that was saved
  await updateFor(me, [key], (have) => { const now = open(have[key]); after = edit(now); return after === now ? null : { [key]: after }; });
  return after;
}

// ── pins ──
/** Sets a pin, instead of flipping it: a second press that arrives late can't undo the first. */
export const setPin = (me: number, user: number, on: boolean): Promise<number[]> => change(me, PINS, openPins, (p) => (p.includes(user) === on ? p : togglePinned(p, user)));

// ── categories, Best friend, titles ──
const cats = (me: number, edit: (s: CategoryState) => CategoryState) => change(me, CATS, openCats, edit);
export const setBest = (me: number, user: number, on: boolean) => cats(me, (s) => assign(s, user, BEST_ID, on));
export const setInCategory = (me: number, user: number, cat: string, on: boolean) => cats(me, (s) => {
  if (!s.defs.some((d) => d.id === cat)) throw new Refused("That category was deleted.");
  return assign(s, user, cat, on);
});
export const saveTitle = (me: number, user: number, title: string) => cats(me, (s) => {
  if (cleanTitle(title) && titlesFull(s, user)) throw new Refused(`You have ${MAX_TITLES} titles, the most ROXTRA keeps. Remove one first.`);
  return setTitle(s, user, title);
});
/** Resolves to the new state and the id of the new category. */
export async function newCategory(me: number, name: string, color: string): Promise<{ state: CategoryState; id: string }> {
  const id = `c${crypto.randomUUID().slice(0, 12)}`;
  const state = await cats(me, (s) => { const no = nameProblem(s, name); if (no) throw new Refused(no); return addCategory(s, name, color, id).state; });
  return { state, id };
}
export const changeCategory = (me: number, cat: string, patch: { name?: string; color?: string }) => cats(me, (s) => {
  const no = patch.name === undefined ? null : nameProblem(s, patch.name, cat);
  if (no) throw new Refused(no);
  return editCategory(s, cat, patch);
});
/** Gives back the way to undo it. */
export async function removeCategory(me: number, cat: string): Promise<() => Promise<CategoryState>> {
  let was!: CategoryState;
  await cats(me, (s) => deleteCategory(was = s, cat));
  return () => cats(me, (s) => {
    const d = was.defs.find((x) => x.id === cat), no = d && nameProblem(s, d.name); // its name was taken, or the list filled up
    if (no) throw new Refused(no);
    return restoreCategory(s, was, cat);
  });
}

// ── who is no longer a friend ──
export const readTracking = async (me: number): Promise<Tracking> => openTracking(await readMine(me, TRACK));
export const trackVisit = (me: number, friends: readonly FriendRef[], now = Date.now()) => change(me, TRACK, openTracking, (t) => checkFriends(t, friends, now));
/** You removed these people yourself. Always saved, also while the notice is off: turned on later, it must not list them. */
export const forget = (me: number, users: readonly number[]) => change(me, TRACK, openTracking, (t) => forgetFriends(t, users));
/** Gives back the way to undo it. */
export async function dismiss(me: number, entry: GoneEntry): Promise<() => Promise<Tracking>> {
  await change(me, TRACK, openTracking, (t) => dismissGone(t, entry.id));
  return () => change(me, TRACK, openTracking, (t) => restoreGone(t, entry));
}
