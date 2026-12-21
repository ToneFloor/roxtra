// The one file other areas may import from discover-chat. Nothing runs on import; everything heavy loads on the first hover or focus.
//
// Buttons that open our windows: put `[LISTS]: ""` on the element in Roblox's page that holds your button (the host you gave to mount()):
//   const host = h("div", { [LISTS]: "" });
// Pointing at it or tabbing to it loads the windows, so the press opens them at once. Then call openAddToPlaylist / openBlockList in onPress.
import { lists } from "./lists/doors.shared";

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
export { bookmarkedGames } from "./lists/saved.shared";
export { blockedBy } from "./lists/hidden";

// ── DevForum search, for Power Search ──
//   const { topics, posts, categories } = await send(searchDevforum, "text")   2 to 100 characters. Rejects with a sentence for the user.
export { searchDevforum } from "./messages";
export type { DevforumReply } from "./search/devforum";
