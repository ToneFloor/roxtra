// The hidden list of the signed-in account: small, for the pages that only need these. Playlists: playlistStore.ts.
import { viewer } from "../../../core/net";
import { changeHidden as apply, HIDDEN_KEY, readHidden, type HiddenOp, type HiddenState } from "./hidden";
import { change, follow, load } from "./keep";

const PLAYLISTS = "roxtra.playlists";
export async function hiddenList(): Promise<HiddenState> {
  const me = viewer();
  return readHidden(me ? (await load(me, HIDDEN_KEY))[HIDDEN_KEY] : undefined);
}
export async function changeHidden(op: HiddenOp): Promise<HiddenState> {
  const me = viewer();
  if (!me) throw new Error("Sign in to Roblox to hide experiences.");
  return (await change(me, [HIDDEN_KEY], (now) => ({ [HIDDEN_KEY]: apply(now[HIDDEN_KEY], op) })))[HIDDEN_KEY];
}
export function onHiddenList(run: (s: HiddenState) => void): () => void {
  const me = viewer();
  return me ? follow(me, HIDDEN_KEY, (raw) => { try { run(readHidden(raw)); } catch { /* not readable: what is on screen stays */ } }) : () => {};
}
/** How many lists there are, for a button. An empty Bookmarks list does not count. */
export async function countLists(run: (n: number) => void): Promise<() => void> {
  const me = viewer(), count = (v: unknown) => {
    const lists = (v as { lists?: { id?: unknown; items?: unknown[] }[] } | undefined)?.lists;
    run(Array.isArray(lists) ? lists.filter((l) => l?.id !== "bookmarks" || l.items?.length).length : 0);
  };
  if (!me) { run(0); return () => {}; }
  count((await load(me, PLAYLISTS))[PLAYLISTS]);
  return follow(me, PLAYLISTS, count);
}
