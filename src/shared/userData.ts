// Content-script access to the per-account stores (see userStores.ts / userScope.ts). The user id is the one shared/session.ts
// answers for the tab (meta tag, else one cached call). While it is unknown (logged out, lookup failed) nothing per-user is read
// and nothing per-user is written: reads give undefined, writes return false.
// The one-time migration of the old unscoped keys runs lazily, once per family per page, before the first read or write.
import { viewerId } from "./session";
import { scopedKey, readScoped, writeScoped, removeScoped, type Area } from "./userScope";
import { groupOf, migrateGroup, type Group } from "./userStores";

const migrations = new Map<string, Promise<unknown>>();
const area = (): Area => chrome.storage.local as unknown as Area;

/** The signed-in account for this tab, or null. */
export const me = (): Promise<number | null> => viewerId();

/** Runs the family's migration for `uid` once per page. Errors never block the feature (the scoped read just finds nothing). */
export function ensureMigrated(g: Group, uid: number | null): Promise<unknown> {
  if (uid === null) return Promise.resolve();
  const k = `${g.name}@${uid}`;
  let p = migrations.get(k);
  if (!p) { p = migrateGroup(area(), g, uid).catch(() => false); migrations.set(k, p); }
  return p;
}

/** The scoped storage key of `base` for the signed-in account (for storage.onChanged listeners); null when unknown. */
export async function myKey(base: string): Promise<string | null> { return scopedKey(base, await me()); }

/** The signed-in account's value of `base`; undefined when logged out or nothing is stored. */
export async function readMine<T = unknown>(base: string): Promise<T | undefined> {
  const uid = await me();
  const g = groupOf(base);
  if (g) await ensureMigrated(g, uid);
  return (await readScoped(area(), uid, [base]))?.[base] as T | undefined;
}

/** Several bases of one family in one read. */
export async function readMineMany(g: Group, bases: readonly string[]): Promise<Record<string, unknown>> {
  const uid = await me();
  await ensureMigrated(g, uid);
  return (await readScoped(area(), uid, [...bases])) ?? {};
}

/** Writes under the signed-in account's key. Returns false (and writes nothing) when logged out. */
export async function writeMine(base: string, value: unknown): Promise<boolean> {
  const uid = await me();
  const g = groupOf(base);
  if (g) await ensureMigrated(g, uid);
  return writeScoped(area(), uid, { [base]: value });
}

/** Removes the signed-in account's value of `base`. False (and nothing removed) when logged out. */
export async function removeMine(base: string): Promise<boolean> {
  return removeScoped(area(), await me(), [base]);
}
