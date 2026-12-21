// Stored settings for ROXTRA's own pages. Saving waits for the core's locked save helper (docs/rewrite/areas/settings-ui.md, "Needs"):
// until it is there a save is refused, which the page says out loud, instead of racing other tabs with a second way to write.
import { settingsReady, setting, watchSettings } from "../../core/settings/store";
import type { SettingId } from "../../core/settings/registry";
import type { Values } from "./model";
import type { SettingsStore } from "./store";

const missing = () => Promise.reject(new Error("Saving settings is not available yet"));
export function pageStore(ids: readonly string[]): SettingsStore {
  const all = (): Values => Object.fromEntries(ids.map((id) => [id, setting(id as SettingId)]));
  return {
    read: () => settingsReady().then(all),
    write: missing, reset: missing,
    watch: (run) => watchSettings(() => run(all())),
    openFull() {}, // this is it
  };
}
