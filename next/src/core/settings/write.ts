// The one place that changes stored settings: the worker. Pages ask it (save.ts), and it checks every id and value of a page script.
import { ACCOUNT, SWITCHES } from "rx:limits";
import { VALUES } from "rx:settings";
import { locked, tell } from "../lock";
import { readKeys } from "./keys";
import { CSS_ID, foldMerged, isSetting, validValue } from "./rules";
import type { Save } from "./save";
import { KEY, readStored, type Stored, valueIn } from "./store";

/** The preset the streamer shortcut goes back to. Not in the registry, stored with the settings. */
const LAST = "streamer.last";
/** May a script on roblox.com change it? */
const siteId = (id: string): boolean => isSetting(id) && id !== CSS_ID && !ACCOUNT.includes(id);
/** Everything a page script's "reset" resets. */
export const siteIds = (): string[] => [...Object.keys(VALUES), ...SWITCHES].filter(siteId).concat(LAST);

/** `site`: asked by a script on roblox.com. Throws, and nothing is saved, when one id or value is not allowed. */
export function check({ patch, expected }: Save, site: boolean): void {
  const may = site ? siteId : isSetting;
  if (expected && !Object.keys(expected).every((id) => Object.hasOwn(patch, id) && may(id))) throw new Error("Not a setting");
  for (const [id, value] of Object.entries(patch)) {
    const as = id === LAST && (!site || patch["streamer.preset"] === "off") ? "streamer.preset" : id;
    if (!may(as) || !validValue(as, value)) throw new Error(`Not allowed: ${id}`);
  }
}

/** With `expected`, nothing is saved when one of those no longer has that value (undo, import). */
export async function saveSettings(patch: Stored, expected?: Stored): Promise<void> {
  await locked(async () => {
    const stored = await readStored();
    if (expected && Object.entries(expected).some(([id, v]) => valueIn(stored, id) !== v)) throw new Error("Settings changed before saving");
    // only what the user chose is stored, never the defaults: they may change with an update
    await chrome.storage.local.set({ [KEY]: { ...stored, ...patch } });
  });
  tell([KEY]);
}
/** Back to the defaults: these ids, or everything. */
export async function resetSettings(ids?: readonly string[]): Promise<void> {
  await locked(async () => {
    if (!ids) return chrome.storage.local.remove(KEY);
    const stored = { ...await readStored() };
    for (const id of ids) delete stored[id];
    await chrome.storage.local.set({ [KEY]: stored });
  });
  tell([KEY]);
}

/** Defaults that went from on to off, while old versions had stored every default: such a stored `true` was never a choice. Once per id. */
const WAS_ON = ["friends.bulkUnfriend", "groups.pendingRequests"], DONE = "roxtra.settingsMigrated";
export const migrateSettings = (): Promise<void> => locked(async () => {
  const got = await readKeys([KEY, DONE]), mark = got[DONE], done: string[] = mark === 1 ? [WAS_ON[0]!] : Array.isArray(mark) ? mark : [];
  if (got[KEY] !== undefined && !(!!got[KEY] && typeof got[KEY] === "object" && !Array.isArray(got[KEY]))) return; // not readable: leave it alone
  const stored = (got[KEY] ?? {}) as Stored, next = foldMerged(stored), todo = WAS_ON.filter((id) => !done.includes(id));
  for (const id of todo) if (next[id] === true) delete next[id];
  const moved = Object.keys(next).length !== Object.keys(stored).length || Object.keys(next).some((id) => next[id] !== stored[id]);
  if (moved || todo.length) await chrome.storage.local.set({ ...(moved ? { [KEY]: next } : {}), ...(todo.length ? { [DONE]: [...done, ...todo] } : {}) });
});
