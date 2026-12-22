// Reading settings, everywhere. Stored under one key as {id: value} with only what the user changed: a missing id means its default.
import { ON, VALUES } from "rx:settings";
import { codeOf } from "./code";
import { readKeys, watchKeys } from "./keys";
import { wait } from "../loader";
import type { SettingId, SettingValue } from "./registry";

export const KEY = "roxtra.settings";
export type Stored = Record<string, unknown>;
export type Patch = { [K in SettingId]?: SettingValue<K> };
export interface Snapshot { get<K extends SettingId>(id: K): SettingValue<K> }

/** "a:x,y b:z" to ["a.x", "a.y", "b.z"]. */
export const unpack = (list: string): string[] => list.split(" ").flatMap((g) => { const [p, names = ""] = g.split(":"); return names.split(",").map((n) => `${p}.${n}`); });
const on = new Set(unpack(ON));
export const defaultOf = (id: string): boolean | string | number => Object.hasOwn(VALUES, id) ? VALUES[id]! : on.has(id);
/** The stored value when it has the right type, else the default. */
export function valueIn(stored: Stored, id: string): boolean | string | number {
  const d = defaultOf(id), v = Object.hasOwn(stored, id) ? stored[id] : d;
  return typeof v === typeof d ? v as typeof d : d;
}
const asStored = (v: unknown): Stored => v && typeof v === "object" && !Array.isArray(v) ? v as Stored : {};
export const readStored = async (): Promise<Stored> => asStored((await readKeys([KEY]))[KEY]);

/** A fixed picture of one stored value. */
export const snapshot = (stored: Stored): Snapshot => ({ get: (id) => valueIn(stored, id) as never });
/** What is stored right now. The worker uses this: it never listens to storage, which would wake it for every write of any tab. */
export const readSettings = async (): Promise<Snapshot> => snapshot(await readStored());

// ── live copy, for page scripts and extension pages ──
let now: Stored | null = null;
let first: Promise<void> | undefined;
const watchers = new Set<(changed: (id: string) => boolean) => void>();

/** Resolves once settings are read. After that `setting()` is always up to date, without another read. */
export function settingsReady(): Promise<void> {
  return first ??= (() => {
    let newer = false;
    watchKeys([KEY], (c) => {
      newer = true;
      const old = now ?? {};
      const next = now = asStored(c[KEY]);
      for (const w of [...watchers]) w((id) => valueIn(old, id) !== valueIn(next, id));
    });
    // a busy browser can refuse a read, and without the settings nothing of ours starts on this page
    return readStored().catch(() => wait(900).then(readStored)).then((s) => { if (!newer) now = s; });
  })();
}
/** Throws before settingsReady(), and in the worker: guessing the default here could show something the user hides. */
export function setting<K extends SettingId>(id: K): SettingValue<K> {
  if (!now) throw new Error("Settings are not read yet: await settingsReady() first. In the worker use readSettings()");
  return valueIn(now, id) as SettingValue<K>;
}
/** Does a setting with one of these codes ("a1 b2") have another value than its default? */
export const isChanged = (codes: string): boolean => Object.keys(now ?? {}).some((id) => valueIn(now!, id) !== defaultOf(id) && codes.includes(codeOf(id)));
/** `run` after every save; ask `changed(id)` what moved. Returns the way to stop. */
export function watchSettings(run: (changed: (id: string) => boolean) => void): () => void {
  watchers.add(run);
  return () => { watchers.delete(run); };
}
