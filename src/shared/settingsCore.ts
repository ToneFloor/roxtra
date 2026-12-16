// Runtime half of the settings registry: defaults, load/save/watch. Content scripts and the worker import this,
// never settings.ts, so the labels/descriptions/keywords (about 45 KB) stay out of every bundle.
// DEFAULTS is generated from OPTIONS (scripts/gen-defaults.mjs, run by build.mjs); a unit test checks they match.
import { DEFAULTS } from "./settingsDefaults";

export { DEFAULTS };
export type Settings = Record<string, boolean | string | number>;

const KEY = "roxtra.settings";

export async function loadSettings(): Promise<Settings> {
  const got = await chrome.storage.local.get(KEY);
  return { ...DEFAULTS, ...((got[KEY] as Settings) ?? {}) };
}

// Saving is read-then-write, so overlapping saves would drop one change. One lock per origin covers every open Roblox tab.
// shortcut: roblox.com and the extension's own pages are different origins and do not share it; send saves through the worker if that ever bites.
const locked = <T>(fn: () => Promise<T>): Promise<T> => navigator.locks.request(KEY, fn) as Promise<T>;

export function saveSettings(patch: Settings): Promise<void> {
  return locked(async () => {
    // merge into what is stored, never into DEFAULTS: otherwise every default gets frozen into storage on the first save
    const got = await chrome.storage.local.get(KEY);
    await chrome.storage.local.set({ [KEY]: { ...((got[KEY] as Settings) ?? {}), ...patch } });
  });
}

// Once per key (background worker start): saves made before the fix above froze every default. Drop stored values that equal a
// default we later turned off, so the new default applies. Other user choices stay. Add a key here when a default goes from on to off.
const OLD_RISKY_DEFAULTS: Settings = { "friends.bulkUnfriend": true, "events.panel": true };
const MIGRATED = "roxtra.settingsMigrated"; // the keys already handled; the first version stored 1 for bulkUnfriend
export function migrateSettings(risky: Settings = OLD_RISKY_DEFAULTS): Promise<void> {
  return locked(async () => {
    const got = await chrome.storage.local.get([KEY, MIGRATED]);
    const done = got[MIGRATED] === 1 ? ["friends.bulkUnfriend"] : ((got[MIGRATED] as string[] | undefined) ?? []);
    const todo = Object.keys(risky).filter((k) => !done.includes(k));
    if (!todo.length) return;
    const stored = { ...((got[KEY] as Settings) ?? {}) };
    const drop = todo.filter((k) => stored[k] === risky[k]);
    for (const k of drop) delete stored[k];
    await chrome.storage.local.set({ ...(drop.length ? { [KEY]: stored } : {}), [MIGRATED]: [...done, ...todo] });
  });
}

export function resetSettings(): Promise<void> {
  return locked(() => chrome.storage.local.remove(KEY));
}

export function watchSettings(cb: (s: Settings) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[KEY]) cb({ ...DEFAULTS, ...(changes[KEY].newValue as Settings) });
  });
}
