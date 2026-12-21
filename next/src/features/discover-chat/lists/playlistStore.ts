// The playlists of the signed-in account. The first use also moves the old Bookmark button's games into the Bookmarks list.
import { viewer } from "../net";
import { allMoved, BOOKMARKS_KEY, mergeBookmarks } from "./bookmarks";
import { change, follow, load } from "./keep";
import { changePlaylists, planImport, PLAYLISTS_KEY, readPlaylists, withBookmarks, type ImportPlan, type Playlist, type PlaylistOp, type PlaylistState } from "./playlists";

const KEYS = [PLAYLISTS_KEY, BOOKMARKS_KEY];
async function me(): Promise<number> {
  const id = await viewer();
  if (!id) throw new Error("Sign in to Roblox to use playlists.");
  return id;
}
/** Old bookmarks into the playlists, inside one step with both keys, so two tabs can't undo each other. The old key goes only once a
 *  second look shows every game in the new list. Nothing to move: nothing is written. */
export async function moveBookmarks(user: number): Promise<boolean> {
  if ((await load(user, BOOKMARKS_KEY))[BOOKMARKS_KEY] === undefined) return false;
  const saved = await change(user, KEYS, (now) => { const s = mergeBookmarks(now[PLAYLISTS_KEY], now[BOOKMARKS_KEY]); return s && { [PLAYLISTS_KEY]: s }; });
  if (!saved) return false; // moved before: a list marked as moved is never merged again
  const gone = await change(user, KEYS, (now) => now[BOOKMARKS_KEY] !== undefined && allMoved(now[PLAYLISTS_KEY], now[BOOKMARKS_KEY]) ? { [BOOKMARKS_KEY]: undefined } : null);
  return !!gone;
}

/** With Bookmarks first, also when nothing is stored yet. */
export async function playlists(): Promise<PlaylistState> {
  const user = await viewer();
  if (!user) return withBookmarks({ version: 1, lists: [] });
  await moveBookmarks(user);
  return withBookmarks(readPlaylists((await load(user, PLAYLISTS_KEY))[PLAYLISTS_KEY]));
}
export async function changeLists(op: PlaylistOp): Promise<PlaylistState> {
  const user = await me();
  await moveBookmarks(user);
  return withBookmarks((await change(user, [PLAYLISTS_KEY], (now) => ({ [PLAYLISTS_KEY]: changePlaylists(now[PLAYLISTS_KEY], op) })))[PLAYLISTS_KEY]);
}
/** What an import would do now, for the question before it. */
export const previewImport = async (lists: readonly Playlist[]): Promise<ImportPlan> => planImport((await load(await me(), PLAYLISTS_KEY))[PLAYLISTS_KEY], lists);
/** The import itself, worked out again on what is stored at that moment. */
export async function importLists(lists: readonly Playlist[]): Promise<ImportPlan> {
  let plan!: ImportPlan;
  await change(await me(), [PLAYLISTS_KEY], (now) => { plan = planImport(now[PLAYLISTS_KEY], lists); return { [PLAYLISTS_KEY]: plan.state }; });
  return plan;
}
export async function onPlaylists(run: (s: PlaylistState) => void): Promise<() => void> {
  const user = await viewer();
  return user ? follow(user, PLAYLISTS_KEY, (raw) => { try { run(withBookmarks(readPlaylists(raw))); } catch { /* not readable: what is on screen stays */ } }) : () => {};
}
