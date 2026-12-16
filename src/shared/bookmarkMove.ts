// The one-time move of the old Bookmark button's key (roxtra.gameBookmarks) into the built-in Bookmarks playlist (roxtra.playlists).
// Runs in every tab that loads a page using playlists, so two tabs can run it at the same time after the update. The rules that keep
// that safe: (1) both keys are read in ONE storage get, so a tab sees either both old or both new, never new playlists beside an
// already-removed old key; (2) with no old key there is nothing to move and NOTHING is written (never an empty Bookmarks list or a
// marker over what another tab stored); (3) just before writing, one more joint read narrows (does not close) the window in which a tab that finished meanwhile could be overwritten; both tabs then write the same moved data.
// Over a plain storage-area object (like userScope.ts), so test/unit/bookmarkmove.test.mjs runs it against a fake.
import { readScoped, writeScoped, removeScoped, type Area } from "./userScope";
import { BOOKMARKS_KEY, PLAYLISTS_KEY, migrateBookmarks, normalizePlaylists, withBookmarksList } from "./discover";
import { normalizeBookmarks } from "./gameextras";

const both = (area: Area, uid: unknown) => readScoped(area, uid, [PLAYLISTS_KEY, BOOKMARKS_KEY]); // ONE get

/** true = the old key's games are in the playlists now (and the old key was removed). false = nothing was moved or removed. Never throws on logged-out; storage errors propagate. */
export async function moveBookmarks(area: Area, uid: unknown): Promise<boolean> {
  const first = await both(area, uid);
  if (!first || first[BOOKMARKS_KEY] === undefined) return false;
  const r = migrateBookmarks(first[PLAYLISTS_KEY], first[BOOKMARKS_KEY]);
  if (!r.changed) return false; // already marked: a leftover old key is never merged again
  const again = await both(area, uid); // another tab may have finished while this one was computing
  if (!again || again[BOOKMARKS_KEY] === undefined || normalizePlaylists(again[PLAYLISTS_KEY]).bookmarksMigrated) return false;
  if (!(await writeScoped(area, uid, { [PLAYLISTS_KEY]: r.state }))) return false;
  const back = await readScoped(area, uid, [PLAYLISTS_KEY]);
  const stored = normalizePlaylists(back?.[PLAYLISTS_KEY]);
  const have = new Set(withBookmarksList(stored).lists[0].items.map((i) => i.universeId));
  if (!stored.bookmarksMigrated || !Object.keys(normalizeBookmarks(first[BOOKMARKS_KEY]).bookmarks).every((id) => have.has(Number(id)))) return false;
  await removeScoped(area, uid, [BOOKMARKS_KEY]);
  return true;
}
