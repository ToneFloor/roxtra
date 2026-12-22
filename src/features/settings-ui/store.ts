// Stored settings, for our own page and the panel in Roblox's page. The worker does every write and checks it again: a page script can't
// change account actions or custom CSS, whatever this file asks for.
import { readStored, setting, settingsReady, watchSettings, type SettingId } from "../../core";
import { resetSettings, saveSettings } from "../../core/settings/save";
import type { Patch } from "./save";
import type { Values } from "./model";

export type SettingsStore = {
  /** What is stored, defaults filled in. */
  read(): Promise<Values>;
  /** Rejects when nothing was saved. `expected`: only while these are still the stored values. */
  write(patch: Patch, expected?: Patch): Promise<void>;
  /** Everything back to its default; in the panel only what it shows. */
  reset(): Promise<void>;
  /** After every change, also from other tabs. Returns the way to stop. */
  watch(run: (values: Values) => void): () => void;
  /** Open ROXTRA's own page, searching for `q`. */
  openFull(q: string): void;
};
/** The preset the streamer shortcut goes back to. Stored with the settings, but not one of them. */
const LAST = "streamer.last";
export function settingsStore(ids: readonly string[], openFull: (q: string) => void): SettingsStore {
  let last: Values = {};
  const all = (): Values => ({ ...Object.fromEntries(ids.map((id) => [id, setting(id as SettingId)])), ...last });
  const look = async () => { const v = (await readStored())[LAST]; last = typeof v === "string" ? { [LAST]: v } : {}; };
  return {
    read: async () => { await Promise.all([settingsReady(), look()]); return all(); },
    write: (p, e) => saveSettings(p, e), reset: () => resetSettings(), openFull,
    watch: (run) => watchSettings(() => { run(all()); void look().catch(() => {}); }),
  };
}
