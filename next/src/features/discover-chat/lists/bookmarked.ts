// A look at the bookmarks for Power Search, without the rest of the lists.
import { viewer } from "../../../core/net";
import { load } from "./keep";
import { BOOKMARKS, savedGames, type Saved } from "./saved";

export async function bookmarkedGames(): Promise<Saved[]> {
  const me = viewer(), got = me ? await load(me, BOOKMARKS.now, BOOKMARKS.old) : {};
  return savedGames(got[BOOKMARKS.now], got[BOOKMARKS.old]);
}
