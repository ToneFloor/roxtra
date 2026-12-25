// Stored settings, for our own page and the panel in Roblox's page. The worker does every write and checks each id and value again.
import { readStored, setting, settingsReady, watchSettings, type SettingId } from "../../core";
import { resetSettings, saveSettings } from "../../core/settings/save";
import type { Patch } from "./save";
import type { Values } from "./model";

export type SettingsStore = {
  /** What is stored, defaults filled in. */
  read(): Promise<Values>;
  /** Rejects when nothing was saved. `expected`: only while these are still the stored values. */
  write(patch: Patch, expected?: Patch): Promise<void>;
  /** Everything back to its default. */
  reset(): Promise<void>;
  /** After every change, also from other tabs. Returns the way to stop. */
  watch(run: (values: Values) => void): () => void;
};
/** The preset the streamer shortcut goes back to. Stored with the settings, but not one of them. */
const LAST = "streamer.last";
export function settingsStore(ids: readonly string[]): SettingsStore {
  let last: Values = {};
  const all = (): Values => ({ ...Object.fromEntries(ids.map((id) => [id, setting(id as SettingId)])), ...last });
  const look = async () => { const v = (await readStored())[LAST]; last = typeof v === "string" ? { [LAST]: v } : {}; };
  return {
    read: async () => { await Promise.all([settingsReady(), look()]); return all(); },
    write: (p, e) => saveSettings(p, e), reset: () => resetSettings(),
    watch: (run) => watchSettings(() => { run(all()); void look().catch(() => {}); }),
  };
}
