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

export async function saveSettings(patch: Settings): Promise<void> {
  // merge into what is stored, never into DEFAULTS: otherwise every default gets frozen into storage on the first save
  const got = await chrome.storage.local.get(KEY);
  await chrome.storage.local.set({ [KEY]: { ...((got[KEY] as Settings) ?? {}), ...patch } });
}

// One-time (background worker start): saves made before the fix above froze every default. Drop stored values that equal a
// default we later made safer, so the new default applies. Other user choices stay. Add a key here when a risky default flips.
const OLD_RISKY_DEFAULTS: Settings = { "friends.bulkUnfriend": true };
const MIGRATED = "roxtra.settingsMigrated";
export async function migrateSettings(): Promise<void> {
  const got = await chrome.storage.local.get([KEY, MIGRATED]);
  if (got[MIGRATED]) return;
  const stored = { ...((got[KEY] as Settings) ?? {}) };
  for (const [k, old] of Object.entries(OLD_RISKY_DEFAULTS)) if (stored[k] === old) delete stored[k];
  await chrome.storage.local.set({ ...(got[KEY] ? { [KEY]: stored } : {}), [MIGRATED]: 1 });
}

export async function resetSettings(): Promise<void> {
  await chrome.storage.local.remove(KEY);
}

export function watchSettings(cb: (s: Settings) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[KEY]) cb({ ...DEFAULTS, ...(changes[KEY].newValue as Settings) });
  });
}
