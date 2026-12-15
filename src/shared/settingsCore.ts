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
  const cur = await loadSettings();
  await chrome.storage.local.set({ [KEY]: { ...cur, ...patch } });
}

export async function resetSettings(): Promise<void> {
  await chrome.storage.local.remove(KEY);
}

export function watchSettings(cb: (s: Settings) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[KEY]) cb({ ...DEFAULTS, ...(changes[KEY].newValue as Settings) });
  });
}
