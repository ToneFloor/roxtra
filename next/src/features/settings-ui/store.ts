// The one place where the settings page touches stored settings. Our own page saves itself; the panel in Roblox's page asks the worker,
// which refuses account actions, custom CSS, unknown ids and bad values once more.
import type { Patch } from "./save";
import type { Values } from "./model";

export type SettingsStore = {
  /** What is stored, defaults filled in. */
  read(): Promise<Values>;
  /** Rejects when nothing was saved. `expected`: only while these are still the stored values. */
  write(patch: Patch, expected?: Patch): Promise<void>;
  /** Everything back to its default; in the panel only what it shows. Returns nothing: read() tells the rest. */
  reset(): Promise<void>;
  /** After every change, also from other tabs. Returns the way to stop. */
  watch(run: (values: Values) => void): () => void;
  /** Open ROXTRA's own page, searching for `q`. */
  openFull(q: string): void;
};
