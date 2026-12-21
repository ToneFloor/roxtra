// The hidden list and the playlists of the signed-in account: read, change, follow. One change at a time, also between tabs, is the
// core's job ("change one list" in core/user). Until that lands every call here says so and touches nothing.
import type { HiddenOp, HiddenState } from "./hidden";

const later = (): never => { throw new Error("Saved lists are waiting for the core's account storage."); };

export async function hiddenList(): Promise<HiddenState> { return later(); }
export async function changeHidden(_op: HiddenOp): Promise<HiddenState> { return later(); }
export function onHiddenList(_run: (s: HiddenState) => void): () => void { return () => {}; }
export async function bookmarkedGames(): Promise<{ universeId: number; placeId: number; name: string; addedAt: number }[]> { return later(); }
