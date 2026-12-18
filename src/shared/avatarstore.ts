// Small chrome.storage.local helpers for the two features that outlive a page: the outfit rotator state and the outfit-per-game map.
// The pure rules (normalising, picking, due checks) are in avatareditor.ts; this file only reads and writes them.
// Outfit ids belong to ONE Roblox account, so both stores are per account (key@<user id>, see userScope.ts / userStores.ts G_OUTFITS):
// switching accounts never shows or wears another account's outfits. The old unscoped keys move once to the account that started the
// rotator (userStores.migrateOutfits). With no known signed-in account nothing is read or written (reads give an empty, switched-off state).
// Read-modify-write of the rotator state is serialised with a Web Lock (same idea as RoGold's "rogold-outfit-rotator-state" lock), so two tabs
// cannot overwrite each other's claim.
import { GAME_OUTFITS_KEY, ROTATOR_KEY, normalizeGameOutfits, normalizeRotator, type GameOutfits, type RotatorState } from "./avatareditor";
import { viewerId } from "./session";
import { scopedKey, type Area } from "./userScope";
import { migrateOutfits } from "./userStores";

const migrations = new Map<number, Promise<unknown>>();
/** The signed-in account after the one-time migration ran for it (once per page); null when logged out / unknown. */
async function account(): Promise<number | null> {
  const uid = await viewerId();
  if (uid === null) return null;
  let p = migrations.get(uid);
  if (!p) { p = migrateOutfits(chrome.storage.local as unknown as Area, uid).catch(() => false); migrations.set(uid, p); }
  await p;
  return uid;
}
const none = () => normalizeRotator(undefined);

/** `forUser`: read/write THAT account's state instead of the signed-in one's. The runner pins the account it was armed for: after an
 *  account switch under an open tab the signed-in key is the other account's (empty), so the owner's state must be read to stop it. */
export async function readRotator(forUser?: number): Promise<RotatorState> {
  const uid = forUser ?? await account();
  const key = uid === null ? null : scopedKey(ROTATOR_KEY, uid);
  if (!key) return none();
  return normalizeRotator((await chrome.storage.local.get(key))[key]);
}
export function updateRotator(patch: Partial<RotatorState> | ((s: RotatorState) => Partial<RotatorState>), forUser?: number): Promise<RotatorState> {
  const run = async () => {
    const uid = forUser ?? await account();
    const key = uid === null ? null : scopedKey(ROTATOR_KEY, uid);
    if (!key) return none(); // logged out: never write a per-account value
    const cur = normalizeRotator((await chrome.storage.local.get(key))[key]);
    const next = normalizeRotator({ ...cur, ...(typeof patch === "function" ? patch(cur) : patch) });
    await chrome.storage.local.set({ [key]: next });
    return next;
  };
  return typeof navigator !== "undefined" && navigator.locks ? navigator.locks.request("roxtra-outfit-rotator-state", run) : run();
}
/** Calls back whenever any tab changes the signed-in account's rotator state (other accounts' changes are ignored). Returns the unsubscribe function. */
export function watchRotator(cb: (s: RotatorState) => void): () => void {
  let key: string | null = null;
  void viewerId().then((uid) => { key = scopedKey(ROTATOR_KEY, uid); });
  const f = (changes: Record<string, chrome.storage.StorageChange>, area: string) => { if (area === "local" && key && changes[key]) cb(normalizeRotator(changes[key].newValue)); };
  chrome.storage.onChanged.addListener(f);
  return () => chrome.storage.onChanged.removeListener(f);
}

export async function readGameOutfits(): Promise<GameOutfits> {
  const uid = await account();
  const key = uid === null ? null : scopedKey(GAME_OUTFITS_KEY, uid);
  if (!key) return {};
  return normalizeGameOutfits((await chrome.storage.local.get(key))[key]);
}
export async function writeGameOutfits(fn: (cur: GameOutfits) => GameOutfits): Promise<GameOutfits> {
  const uid = await account();
  const key = uid === null ? null : scopedKey(GAME_OUTFITS_KEY, uid);
  if (!key) return {}; // logged out: nothing is saved
  const next = normalizeGameOutfits(fn(normalizeGameOutfits((await chrome.storage.local.get(key))[key])));
  await chrome.storage.local.set({ [key]: next });
  return next;
}
/** The storage key of the signed-in account's per-game outfits (for storage.onChanged listeners); null when unknown. */
export async function gameOutfitsKey(): Promise<string | null> { return scopedKey(GAME_OUTFITS_KEY, await viewerId()); }
