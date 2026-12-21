// The one file other areas may import from discover-chat. Nothing runs on import; everything heavy loads on the first hover or focus.
//
// Buttons that open our windows: put `[LISTS]: ""` on the element in Roblox's page that holds your button (the host you gave to mount()):
//   const host = h("div", { [LISTS]: "" });
// Pointing at it or tabbing to it loads the windows, so the press opens them at once. Then call openAddToPlaylist / openBlockList in onPress.
import type { Life } from "../../core/net";
import { lists } from "./lists/doors.shared";
import type { Saved } from "./lists/saved";
import type { Activity, ActivityOp } from "./notify/activity";
import type { Job } from "./notify/show";
import type { Found } from "./search/exact";

export type { Creator, HiddenGame, HiddenOp, HiddenState, Maker, Rules } from "./lists/hidden";
/** `placeId`: the root place. */
export type Game = { universeId: number; placeId: number; name: string };

export { LISTS } from "./lists/doors.shared";
/** The "Add to playlist" popover on `anchor`. Needs `discover.playlists`. Rejects with a sentence for the user when it can't open. */
export const openAddToPlaylist = async (anchor: HTMLElement, game: Game): Promise<void> => (await lists.get()).add(anchor, game);
/** The block list window: keywords and creators, for experiences and Catalog items. Needs `discover.hide`. */
export const openBlockList = async (): Promise<void> => (await lists.get()).block();

// ── hidden experiences and block rules of the signed-in account ──
//   hiddenList()            what is stored now; nobody signed in: an empty list. Rejects when it can't be read: then change nothing.
//   changeHidden(op)        { type: "hide", universeId, name } or { type: "unhide", universeId }. Resolves to the new list; rejects with a sentence for the user.
//   onHiddenList(run)       `run` after every change, from any tab. Returns the way to stop: ctx.undo(onHiddenList(run)).
//   blockedBy(rules, name, maker?)   the rule that hides this card or item, or null. Leave `maker` out while it is unknown.
//   bookmarkedGames()       the Bookmarks list, newest first, for Power Search.
export { changeHidden, hiddenList, onHiddenList } from "./lists/store.shared";
export const bookmarkedGames = async (): Promise<Saved[]> => (await import("./lists/bookmarked")).bookmarkedGames();
export { blockedBy } from "./lists/hidden";

// ── DevForum search, for Power Search ──
//   const { topics, posts, categories } = await send(searchDevforum, "text")   2 to 100 characters. Rejects with a sentence for the user.
export { searchDevforum } from "./messages";
export type { DevforumReply } from "./search/devforum";

// ── one account by its exact username, banned ones too ──
/** null: nobody has this name. `banned` null: Roblox did not say. Rejects when it could not be asked. */
export const findAccount = async (life: Life, username: string): Promise<Found | null> => (await import("./search/exact")).findAccount(life, username);
export type { Found } from "./search/exact";

// ── watch lists, friend log and item alerts, for the Activity page ──
//   readActivity(uid)          { watches, creators, friends, log, alerts }. Rejects when a list can't be read: then offer no change.
//   changeActivity(uid, op)    one change on what is stored now; resolves to the new state, rejects with a sentence for the user.
//   onActivity(uid, run)       after a change from any tab or the background.
export const readActivity = async (uid: number): Promise<Activity> => (await import("./notify/activity")).readActivity(uid);
export const changeActivity = async (uid: number, op: ActivityOp): Promise<Activity> => (await import("./notify/activity")).changeActivity(uid, op);
export const onActivity = async (uid: number, run: () => void): Promise<() => void> => (await import("./notify/activity")).onActivity(uid, run);
export type { Activity, ActivityOp } from "./notify/activity";
/** A profile or community link, or a bare id (then `fallback` says which kind). null: neither. */
export const readCreator = async (text: string, fallback: "User" | "Group"): Promise<{ id: number; type: "User" | "Group" } | null> => (await import("./notify/activity")).parseCreatorInput(text, fallback);

// ── worker only: friend notifications ride on the presence check of `servers`, once a minute ──
//   const ids = await friendIds({ user, get });        who to ask about besides the user; empty while notify.friends is off
//   await friendsSeen({ user, now, get, ask }, answer, ids);   the raw presence answer: saves "last seen" and the log, and shows the pop-ups
export const friendIds = async (job: Pick<Job, "user" | "get">): Promise<number[]> => (await import("./notify/steps")).friendIds(job);
export const friendsSeen = async (job: Job, answer: unknown, ids: readonly number[]): Promise<void> => (await import("./notify/steps")).friends(job, answer, ids);
export type { Job } from "./notify/show";
