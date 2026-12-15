// Small chrome.storage.local helpers for the two features that outlive a page: the outfit rotator state and the outfit-per-game map.
// The pure rules (normalising, picking, due checks) are in avatareditor.ts; this file only reads and writes them.
// Read-modify-write of the rotator state is serialised with a Web Lock (same idea as RoGold's "rogold-outfit-rotator-state" lock), so two tabs
// cannot overwrite each other's claim.
import { GAME_OUTFITS_KEY, ROTATOR_KEY, normalizeGameOutfits, normalizeRotator, type GameOutfits, type RotatorState } from "./avatareditor";

export async function readRotator(): Promise<RotatorState> {
  const g = await chrome.storage.local.get(ROTATOR_KEY);
  return normalizeRotator(g[ROTATOR_KEY]);
}
export function updateRotator(patch: Partial<RotatorState> | ((s: RotatorState) => Partial<RotatorState>)): Promise<RotatorState> {
  const run = async () => {
    const cur = await readRotator();
    const next = normalizeRotator({ ...cur, ...(typeof patch === "function" ? patch(cur) : patch) });
    await chrome.storage.local.set({ [ROTATOR_KEY]: next });
    return next;
  };
  return typeof navigator !== "undefined" && navigator.locks ? navigator.locks.request("roxtra-outfit-rotator-state", run) : run();
}
/** Calls back whenever any tab changes the rotator state. Returns the unsubscribe function. */
export function watchRotator(cb: (s: RotatorState) => void): () => void {
  const f = (changes: Record<string, chrome.storage.StorageChange>, area: string) => { if (area === "local" && changes[ROTATOR_KEY]) cb(normalizeRotator(changes[ROTATOR_KEY].newValue)); };
  chrome.storage.onChanged.addListener(f);
  return () => chrome.storage.onChanged.removeListener(f);
}

export async function readGameOutfits(): Promise<GameOutfits> {
  const g = await chrome.storage.local.get(GAME_OUTFITS_KEY);
  return normalizeGameOutfits(g[GAME_OUTFITS_KEY]);
}
export async function writeGameOutfits(fn: (cur: GameOutfits) => GameOutfits): Promise<GameOutfits> {
  const next = normalizeGameOutfits(fn(await readGameOutfits()));
  await chrome.storage.local.set({ [GAME_OUTFITS_KEY]: next });
  return next;
}
