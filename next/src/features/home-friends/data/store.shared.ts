// The one place that reads and changes this area's saved data: pins, categories and titles, and the friend snapshot.
// Every edit changes one thing inside core's "read, change, save" step. No caller can save a whole list it kept in memory.
// `me` is the account the screen was drawn for. A list we can't read is left alone and the edit is refused.
import type { Ctx } from "../../../core";
import { adopt, readFor, updateFor, userId, watchFor } from "../../../core/store";
import { addCategory, assign, BEST_ID, CATS, deleteCategory, editCategory, nameProblem, normalizeCats, openCats, setTitle, titlesFull, cleanTitle, MAX_TITLES, type CategoryState } from "./cats";
import { normalizePins, openPins, PINS, togglePinned } from "./pins";
import { Unreadable } from "./read";
import { checkFriends, dismissGone, forgetFriends, openTracking, TRACK, type FriendRef, type Tracking } from "./track";

/** An edit that was refused, with a sentence for the user. */
export class Refused extends Error { override name = "Refused"; }
/** What to tell the user when an edit did not work. */
export const whyNot = (e: unknown): string => e instanceof Refused ? e.message
  : e instanceof Unreadable ? "ROXTRA can't read what is saved here, so it changed nothing." : "Could not save. Try again.";

type Key = typeof PINS | typeof CATS | typeof TRACK;
/** 0.7 kept these lists without an account. The first signed-in one got them; the marks are the ones 0.8.0 wrote. */
const own = (me: number, key: Key): Promise<void> => key === CATS ? adopt(me, "tg", [CATS]) : adopt(me, "fr", [PINS, TRACK]);
async function readMine(me: number, key: Key): Promise<unknown> { await own(me, key); return (await readFor(me, [key]))[key]; }
async function change<T>(me: number, key: Key, open: (v: unknown) => T, edit: (now: T) => T): Promise<T> {
  if (!userId(me)) throw new Refused("Sign in to Roblox first.");
  await own(me, key);
  let after!: T; // the step may run twice when another tab was faster: the last run is the one that was saved
  await updateFor(me, [key], (have) => { const now = open(have[key]); after = edit(now); return after === now ? null : { [key]: after }; });
  return after;
}

// ── pins ──
export const readPins = async (me: number): Promise<number[]> => normalizePins(await readMine(me, PINS));
/** Sets a pin, instead of flipping it: a second press that arrives late can't undo the first. */
export const setPin = (me: number, user: number, on: boolean): Promise<number[]> => change(me, PINS, openPins, (p) => (p.includes(user) === on ? p : togglePinned(p, user)));

// ── categories, Best friend, titles ──
export const readCats = async (me: number): Promise<CategoryState> => normalizeCats(await readMine(me, CATS));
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
export const removeCategory = (me: number, cat: string) => cats(me, (s) => deleteCategory(s, cat));

// ── who is no longer a friend ──
export const readTracking = async (me: number): Promise<Tracking> => openTracking(await readMine(me, TRACK));
export const trackVisit = (me: number, friends: readonly FriendRef[], now = Date.now()) => change(me, TRACK, openTracking, (t) => checkFriends(t, friends, now));
/** You removed these people yourself. Always saved, also while the notice is off: turned on later, it must not list them. */
export const forget = (me: number, users: readonly number[]) => change(me, TRACK, openTracking, (t) => forgetFriends(t, users));
export const dismiss = (me: number, user: number) => change(me, TRACK, openTracking, (t) => dismissGone(t, user));

/** `run` after a change in any tab, ours included, until the feature stops. */
export function onSaved(ctx: Pick<Ctx, "undo">, me: number, run: { pins?(p: number[]): void; cats?(s: CategoryState): void; track?(t: Tracking): void }): void {
  const when = (key: Key, go: (v: unknown) => void) => ctx.undo(watchFor(me, [key], (now) => go(now[key])));
  if (run.pins) when(PINS, (v) => run.pins!(normalizePins(v)));
  if (run.cats) when(CATS, (v) => run.cats!(normalizeCats(v)));
  if (run.track) when(TRACK, (v) => { try { run.track!(openTracking(v)); } catch { /* not ours to read: the list on screen stays */ } });
}
