// Runtime half of the settings registry: defaults, load/save/watch. Content scripts and the worker import this,
// never settings.ts, so the labels/descriptions/keywords (about 45 KB) stay out of every bundle.
// DEFAULTS is generated from OPTIONS (scripts/gen-defaults.mjs, run by build.mjs); a unit test checks they match.
import { DEFAULTS } from "./settingsDefaults";
import { shared } from "./shared";
import { pingWorker } from "./workerPing";

export { DEFAULTS };
export type Settings = Record<string, boolean | string | number>;

const KEY = "roxtra.settings";
export { KEY as SETTINGS_KEY };

// One storage read per tab and ONE storage.onChanged listener for the tab (state lives on shared(), so every bundle uses the same).
// The saved settings are read once and kept; the listener keeps that copy current and tells the watchers. Writers in this file drop the
// copy when they finish, so a load right after a save never sees the old values.
const S = shared().settings;
type Changes = Record<string, { oldValue?: unknown; newValue?: unknown }>;

/** True when the tab-wide listener is on (it is not where `chrome.storage.onChanged` is missing: then nothing is kept, every load reads). */
function listen(): boolean {
  if (S.listening) return true;
  const ev = chrome.storage?.onChanged;
  if (!ev) return false;
  ev.addListener((changes: Changes, area: string) => {
    if (area !== "local") return;
    if (changes[KEY]) {
      const next: Settings = { ...DEFAULTS, ...((changes[KEY].newValue as Settings) ?? {}) };
      S.read = Promise.resolve(next);
      for (const cb of [...S.subs]) { try { cb({ ...next }); } catch { /* one watcher must not stop the others */ } }
    }
    for (const cb of [...S.others]) { try { cb(changes); } catch { /* same */ } }
  });
  return S.listening = true;
}

export function loadSettings(): Promise<Settings> {
  // Kept only in page contexts (content scripts, options page). The background worker has no document, restarts often and reads rarely: it always reads.
  if (typeof document === "undefined" || !listen()) return read(); // document first: listen() in the worker would add a storage.onChanged wake (PF3)
  if (!S.read) {
    const p = S.read = read();
    p.catch(() => { if (S.read === p) S.read = null; }); // a failed read is not kept
  }
  return S.read.then((s) => ({ ...s })); // a copy: a caller may change what it got
}
async function read(): Promise<Settings> {
  const got = await chrome.storage.local.get(KEY);
  return { ...DEFAULTS, ...((got[KEY] as Settings) ?? {}) };
}

// Web Locks are per origin. Run site edits in the worker so they share the extension pages' lock.
export async function saveSiteSettings(patch: Settings | "reset", expected?: Settings): Promise<void> {
  const ok = await chrome.runtime.sendMessage(patch === "reset"
    ? { type: "rx-reset-settings" } : { type: "rx-save-settings", patch, expected });
  if (ok !== true) throw new Error("Could not save settings");
  S.read = null;
}

/** Hold the worker queue across a read and write without sending private data to another context. */
export async function withPanelWrite<T>(write: () => Promise<T>): Promise<T> {
  const port = chrome.runtime.connect({ name: "rx-panel-write" });
  try {
    await new Promise<void>((resolve, reject) => {
      port.onMessage.addListener(() => resolve());
      port.onDisconnect.addListener(() => reject(chrome.runtime.lastError));
    });
    return await write();
  } finally { port.disconnect(); }
}

// Toolbar and keyboard shortcuts have no settings panel to display a save error.
export function siteSaveError(): void {
  alert("Roxtra could not save this change. Reload the page and try again.");
}

// Where Web Locks are missing (Node 22 in unit tests; every supported browser has them) saves still run one at a time,
// queued on a promise chain: that covers this context only, which is all such a host has.
let queue: Promise<unknown> = Promise.resolve();
const locked = <T>(fn: () => Promise<T>): Promise<T> => {
  const locks = (globalThis as { navigator?: { locks?: LockManager } }).navigator?.locks;
  if (locks) return locks.request(KEY, fn) as Promise<T>;
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
};

export function saveSettings(patch: Settings, expected?: Settings): Promise<void> {
  return locked(async () => {
    // merge into what is stored, never into DEFAULTS: otherwise every default gets frozen into storage on the first save
    const got = await chrome.storage.local.get(KEY);
    const stored = (got[KEY] as Settings) ?? {};
    // An Undo or import may have waited behind a newer edit the UI had not seen yet.
    if (expected && Object.entries(expected).some(([id, v]) => (stored[id] ?? DEFAULTS[id]) !== v)) {
      throw new Error("Settings changed before saving");
    }
    await chrome.storage.local.set({ [KEY]: { ...stored, ...patch } });
    S.read = null;
  }).then(() => pingWorker([KEY])); // the worker re-checks its alarms and menus (it no longer watches storage)
}

// Once per key (background worker start): saves made before the fix above froze every default. Drop stored values that equal a
// default we later turned off, so the new default applies. Other user choices stay. Add a key here when a default goes from on to off.
const OLD_RISKY_DEFAULTS: Settings = { "friends.bulkUnfriend": true, "groups.pendingRequests": true }; // pending requests: owner asked for it off (2026-12-17)
// Switches that were merged into another option. A saved `true` on the old id must keep its look: it becomes the new option's value, then the old
// id is deleted (so this is safe to run on every worker start). Add a line when an option is folded into another; cut ids need nothing here.
export const MERGED_INTO: Record<string, [id: string, value: boolean | string | number] | null> = {
  "retro.corners": ["theme.roundness", "square"],   // Retro: square corners -> Corner roundness "Square"
  "retro.font": ["theme.font", "verdana"],          // Retro: Verdana font -> Font "Verdana (classic)"
  "store.psRegen": ["servers.psRegen", true],       // Regenerate invite link moved from Store tools to the server browser's Private servers block (it acts on the account: a saved "on" must stay on)
  "perf.lowPowerThumbs": null, // Skip off-screen images: dropped (the image rule collapsed images sized by their own pixels); nothing carries over
};
/** Rewrite old merged ids inside a saved-settings object (in place). True when it changed anything. */
export function foldMerged(stored: Settings): boolean {
  let changed = false;
  for (const [old, to] of Object.entries(MERGED_INTO)) {
    if (!(old in stored)) continue;
    if (to && stored[old] === true) stored[to[0]] = to[1];
    delete stored[old];
    changed = true;
  }
  return changed;
}
const MIGRATED = "roxtra.settingsMigrated"; // the keys already handled; the first version stored 1 for bulkUnfriend
export function migrateSettings(risky: Settings = OLD_RISKY_DEFAULTS): Promise<void> {
  return locked(async () => {
    const got = await chrome.storage.local.get([KEY, MIGRATED]);
    const done = got[MIGRATED] === 1 ? ["friends.bulkUnfriend"] : ((got[MIGRATED] as string[] | undefined) ?? []);
    const todo = Object.keys(risky).filter((k) => !done.includes(k));
    const stored = { ...((got[KEY] as Settings) ?? {}) };
    const drop = todo.filter((k) => stored[k] === risky[k]);
    for (const k of drop) delete stored[k];
    const folded = foldMerged(stored);
    if (!todo.length && !folded) return;
    await chrome.storage.local.set({ ...(drop.length || folded ? { [KEY]: stored } : {}), ...(todo.length ? { [MIGRATED]: [...done, ...todo] } : {}) });
    S.read = null;
  });
}

export function resetSettings(ids?: string[]): Promise<void> {
  return locked(async () => {
    if (ids) {
      const stored = (await chrome.storage.local.get(KEY))[KEY] as Settings | undefined;
      if (stored) {
        for (const id of ids) delete stored[id];
        await chrome.storage.local.set({ [KEY]: stored });
      }
    } else await chrome.storage.local.remove(KEY);
    S.read = null;
  }).then(() => pingWorker([KEY]));
}

export function watchSettings(cb: (s: Settings) => void): () => void {
  if (!listen()) throw new Error("Storage events unavailable");
  S.subs.add(cb);
  return () => S.subs.delete(cb);
}

/** Any other `storage.local` change (not only the settings): runs on the tab's one shared listener instead of adding another. */
export function onLocalChanged(cb: (changes: Changes) => void): () => void {
  if (!listen()) throw new Error("Storage events unavailable");
  S.others.add(cb);
  return () => S.others.delete(cb);
}
