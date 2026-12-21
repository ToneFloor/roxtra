// Saved data of one account in chrome.storage.local, under "<key>@<user id>". Every change is "read, change, save" as one step over all tabs and
// the worker, so nobody loses anybody's edit. To be replaced by the core's account storage when that lands (area file, "Needs").
import { posId } from "./clean";

export type Values = Record<string, unknown>;
const area = () => chrome.storage.local;
export const keyOf = (key: string, user: number): string => { if (!posId(user)) throw new Error("Sign in to Roblox first."); return `${key}@${user}`; };
/** One at a time. Gives up after 5 s: an error the user sees is better than a lost list. */
export const alone = <T>(run: () => Promise<T>): Promise<T> => navigator.locks.request("rx-store", { signal: AbortSignal.timeout(5000) }, run) as Promise<T>;

/** 0.7 saved these without an account: the first account that signs in gets them, once. Copy and mark first, delete last. */
const OLD: Record<string, readonly string[]> = { fr: ["roxtra.friends.pins", "roxtra.friends.track"], dc: ["roxtra.hiddenGames", "roxtra.playlists"], bm: ["roxtra.gameBookmarks"], nt: ["rx.nt.pres", "rx.nt.lastSeen", "rx.nt.log", "rx.nt.seen", "rx.nt.seen.t", "rx.nt.seen.i", "rx.nt.friends", "rx.nt.trades", "rx.nt.items", "rx.nt.isnap"] };
async function adopt(group: string, user: number): Promise<void> {
  const mark = `rx.us.mig.${group}`, keys = OLD[group]!, have = await area().get([mark, ...keys, ...keys.map((k) => keyOf(k, user))]);
  if (have[mark] !== undefined) return;
  const move = keys.filter((k) => have[k] !== undefined && have[keyOf(k, user)] === undefined);
  await area().set({ ...Object.fromEntries(move.map((k) => [keyOf(k, user), have[k]])), [mark]: { to: user, at: Date.now() } });
  if (move.length) await area().remove(move);
}
const adopted = new Map<string, Promise<unknown>>();
function ready(keys: readonly string[], user: number): Promise<unknown> {
  return Promise.all(Object.keys(OLD).filter((g) => keys.some((k) => OLD[g]!.includes(k))).map((g) => {
    let p = adopted.get(g);
    if (!p) { adopted.set(g, p = area().get(`rx.us.mig.${g}`).then((m) => m[`rx.us.mig.${g}`] === undefined ? alone(() => adopt(g, user)) : undefined)); p.catch(() => adopted.delete(g)); }
    return p;
  }));
}

/** What is stored, by key without the account, all read at the same moment. A missing key is not in the result. */
export async function load(user: number, ...keys: string[]): Promise<Values> {
  await ready(keys, user);
  return pick(user, keys);
}
async function pick(user: number, keys: readonly string[]): Promise<Values> {
  const got = await area().get(keys.map((k) => keyOf(k, user)));
  return Object.fromEntries(keys.flatMap((k) => { const v = got[keyOf(k, user)]; return v === undefined ? [] : [[k, v]]; }));
}
/** `edit` gets what is stored now and returns what to save, by key (undefined removes a key), or null to leave everything as it is. When it throws nothing is saved.
 *  Resolves to what `edit` returned. */
export async function change<R extends Values | null>(user: number, keys: readonly string[], edit: (now: Values) => R): Promise<R> {
  await ready(keys, user);
  return alone(async () => {
    const now = await pick(user, keys), next = edit(now), all = Object.entries(next ?? {});
    const put = all.filter(([k, v]) => v !== undefined && JSON.stringify(v) !== JSON.stringify(now[k])), gone = all.filter(([, v]) => v === undefined).map(([k]) => keyOf(k, user));
    if (put.length) await area().set(Object.fromEntries(put.map(([k, v]) => [keyOf(k, user), v]))); // nothing changed: no write, no tab is woken
    if (gone.length) await area().remove(gone);
    return next;
  });
}
/** `run` with the new value after a change from anywhere. Returns the way to stop. */
export function follow(user: number, key: string, run: (raw: unknown) => void): () => void {
  const at = keyOf(key, user), on = (c: Record<string, chrome.storage.StorageChange>, where: string) => { const x = where === "local" ? c[at] : undefined; if (x) run(x.newValue); };
  chrome.storage.onChanged.addListener(on);
  return () => chrome.storage.onChanged.removeListener(on);
}
