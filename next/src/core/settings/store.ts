// Reading settings, everywhere. Stored under one key as {id: value} with only what the user changed: a missing id means its default.
import { ON, VALUES } from "rx:settings";
import type { SettingId, SettingValue } from "./registry";

export const KEY = "roxtra.settings";
export type Stored = Record<string, unknown>;
export type Patch = { [K in SettingId]?: SettingValue<K> };
export interface Snapshot { get<K extends SettingId>(id: K): SettingValue<K> }

const on = new Set(ON.split(" ").flatMap((g) => { const [p, names = ""] = g.split(":"); return names.split(",").map((n) => `${p}.${n}`); }));
export const defaultOf = (id: string): boolean | string | number => Object.hasOwn(VALUES, id) ? VALUES[id]! : on.has(id);
/** The stored value when it has the right type, else the default. */
export function valueIn(stored: Stored, id: string): boolean | string | number {
  const d = defaultOf(id), v = Object.hasOwn(stored, id) ? stored[id] : d;
  return typeof v === typeof d ? v as typeof d : d;
}
const asStored = (v: unknown): Stored => v && typeof v === "object" && !Array.isArray(v) ? v as Stored : {};
export const readStored = async (): Promise<Stored> => asStored((await chrome.storage.local.get(KEY))[KEY]);

/** What is stored right now. The worker uses this: it never listens to storage, which would wake it for every write of any tab. */
export async function readSettings(): Promise<Snapshot> {
  const stored = await readStored();
  return { get: (id) => valueIn(stored, id) as never };
}

// ── live copy, for page scripts and extension pages ──
let now: Stored = {};
let first: Promise<void> | undefined;
const watchers = new Set<(changed: (id: string) => boolean) => void>();

/** Resolves once settings are read. After that `setting()` is always up to date, without another read. */
export function settingsReady(): Promise<void> {
  return first ??= (() => {
    let newer = false;
    chrome.storage.onChanged.addListener((c, area) => {
      if (area !== "local" || !c[KEY]) return;
      newer = true;
      const old = now;
      now = asStored(c[KEY].newValue);
      for (const w of [...watchers]) w((id) => valueIn(old, id) !== valueIn(now, id));
    });
    return readStored().then((s) => { if (!newer) now = s; });
  })();
}
export const setting = <K extends SettingId>(id: K): SettingValue<K> => valueIn(now, id) as SettingValue<K>;
/** `run` after every save; ask `changed(id)` what moved. Returns the way to stop. */
export function watchSettings(run: (changed: (id: string) => boolean) => void): () => void {
  watchers.add(run);
  return () => { watchers.delete(run); };
}
