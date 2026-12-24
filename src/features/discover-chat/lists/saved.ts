// Reading the bookmarked games without the playlists code: for other areas that only look.
import { isObj, num, posId, text } from "./clean";

/** The two places bookmarks can be: the playlists, and the old button's key until it has moved. */
export const BOOKMARKS = { now: "roxtra.playlists", old: "roxtra.gameBookmarks" } as const;
export type Saved = { universeId: number; placeId: number; name: string; addedAt: number };
/** Newest first. Until the old bookmarks have moved, their games count too. Broken data gives what can be read: nothing is written from this. */
export function savedGames(playlists: unknown, legacy: unknown): Saved[] {
  const lists = isObj(playlists) && Array.isArray(playlists["lists"]) ? playlists["lists"].filter(isObj) : [];
  const main = lists.find((l) => l["id"] === "bookmarks") ?? lists.find((l) => text(l["name"], 60).toLowerCase() === "bookmarks");
  const old = isObj(legacy) && isObj(legacy["bookmarks"]) && !(isObj(playlists) && playlists["bookmarksMigrated"] === true) ? Object.values(legacy["bookmarks"]) : [];
  const out = new Map<number, Saved>();
  for (const e of [...(Array.isArray(main?.["items"]) ? main["items"] : []), ...old]) {
    const universeId = isObj(e) ? posId(e["universeId"]) : null, placeId = isObj(e) ? posId(e["rootPlaceId"]) : null;
    if (isObj(e) && universeId && placeId && !out.has(universeId)) out.set(universeId, { universeId, placeId, name: text(e["name"], 120), addedAt: Math.max(0, num(posId(e["addedAt"]) ?? e["addedAt"])) /* as in bookmarks.ts: digits as text are a date too */ });
  }
  return [...out.values()].sort((a, b) => b.addedAt - a.addedAt || a.universeId - b.universeId);
}
