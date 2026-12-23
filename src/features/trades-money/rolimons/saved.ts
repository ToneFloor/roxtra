// The saved price table. A file in the worker's cache and no storage key: Chrome hands a changed key to every open Roblox tab, and one this big
// costs each of them 11 ms at every download, 0.15 s on a slow PC (measured 2026-12-23).
import { TABLE_URL } from "./policy";

const file = async (): Promise<Cache> => caches.open("rolimons"), OLD = "rx.rol.items"; // where 1.0.1 kept it
/** The raw rows of the last good download, for the worker only. null: there are none. */
export async function savedTable(): Promise<Record<string, unknown> | null> {
  const saved = await file().then((f) => f.match(TABLE_URL)).then((r): unknown => r?.json()).catch(() => null), got = saved ?? (await chrome.storage.local.get(OLD))[OLD];
  return got !== null && typeof got === "object" ? got as Record<string, unknown> : null;
}
export async function saveTable(rows: Record<string, unknown>): Promise<void> {
  await (await file()).put(TABLE_URL, new Response(JSON.stringify(rows)));
  await chrome.storage.local.remove(OLD);
}
