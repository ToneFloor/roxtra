// Data about one account: stored under "<key>@<user id>". 0.7 kept these lists without an id; the first signed-in account gets them, once.
// You pass the account: the one your screen was drawn for, so a switch in another tab never mixes two people's data.

/** Families of keys that move together. Name = the marker "rx.us.mig.<name>". Names and keys are on people's computers: never change them. */
export const FAMILIES = {
  fr: ["roxtra.friends.pins", "roxtra.friends.track"],
  bm: ["roxtra.gameBookmarks"],
  dc: ["roxtra.hiddenGames", "roxtra.playlists"],
  ev: ["roxtra.eventReminders"],
  ps: ["roxtra.searchHistory"],
  pn: ["roxtra.profile.notes"],
  tg: ["roxtra.tags.cats"],
  sv: ["roxtra.servers.recent", "roxtra.servers.private"],
  td: ["roxtra.tradeDates"],
  tr: ["roxtra.tradeRules"],
  of: ["roxtra.outfitRotator", "roxtra.gameOutfits"],
} as const satisfies Record<string, readonly string[]>;
export type Family = keyof typeof FAMILIES;
/** A key that belongs to an account, without its "@<id>". The picture cache is newer than the families: it never had an old key. */
export type UserKey = (typeof FAMILIES)[Family][number] | "roxtra.reveal.img";

const familyOf = (key: string): Family | undefined => (Object.keys(FAMILIES) as Family[]).find((f) => (FAMILIES[f] as readonly string[]).includes(key));

/** A real user id, also from text. */
export function userId(v: unknown): number | null {
  const n = typeof v === "string" && /^\d{1,15}$/.test(v) ? Number(v) : v;
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : null;
}
/** The key in chrome.storage.local, for a storage.onChanged listener. null without a real id: there is no "nobody" data. */
export const storageKey = (uid: unknown, key: UserKey): string | null => { const id = userId(uid); return id === null ? null : `${key}@${id}`; };

const area = () => chrome.storage.local;
let tail: Promise<unknown> = Promise.resolve();
/** One change at a time, over all open Roblox tabs. Gives up after 5 s: an error the user sees is better than a lost list. */
function alone<T>(run: () => Promise<T>): Promise<T> {
  const next = tail.then(() => navigator.locks ? navigator.locks.request("rx-store", { signal: AbortSignal.timeout(5000) }, run) as Promise<T> : run());
  tail = next.catch(() => {});
  return next;
}

/** Moves a family's old keys to their owner. Copy and marker first, delete last: a crash in between leaves a copy too many, never one too few. */
export async function moveOld(uid: unknown, family: Family, now = Date.now()): Promise<boolean> {
  const mark = `rx.us.mig.${family}`, keys: readonly UserKey[] = FAMILIES[family];
  if (!userId(uid)) return false;
  const have = await area().get([mark, ...keys]);
  if (have[mark] !== undefined) return false;
  // outfits belong to the account that started the rotator, not to whoever opens a page first
  const to = (family === "of" ? userId((have["roxtra.outfitRotator"] as { userId?: unknown } | null | undefined)?.userId) : null) ?? userId(uid)!;
  const old = keys.filter((k) => have[k] !== undefined), taken = await area().get(old.map((k) => `${k}@${to}`));
  const move = old.filter((k) => taken[`${k}@${to}`] === undefined);
  await area().set({ ...Object.fromEntries(move.map((k) => [`${k}@${to}`, have[k]])), [mark]: { to, at: now } });
  if (move.length) await area().remove(move);
  return true;
}
const moved = new Map<Family, Promise<unknown>>();
function ready(uid: number, key: string): Promise<unknown> {
  const f = familyOf(key);
  if (!f) return Promise.resolve();
  let p = moved.get(f);
  if (!p) { moved.set(f, p = alone(() => moveOld(uid, f))); p.catch(() => moved.delete(f)); }
  return p;
}

/** What is stored. undefined: nothing, or no account. Rejects when it can't be read: show that, and never save over it. */
export async function readMine(uid: number | null, key: UserKey): Promise<unknown> {
  const at = storageKey(uid, key);
  if (!at) return undefined;
  await ready(uid!, key);
  return (await area().get(at))[at];
}
/** Read, change and save as one step, so two tabs never lose each other's edit. `change` gets what is stored now and returns the new value;
 *  undefined removes it. Return a new object, don't keep one from before. false: no account, nothing saved. Rejects when it can't read or save. */
export async function changeMine(uid: number | null, key: UserKey, change: (now: unknown) => unknown): Promise<boolean> {
  const at = storageKey(uid, key);
  if (!at) return false;
  await ready(uid!, key);
  await alone(async () => {
    const next = change((await area().get(at))[at]);
    await (next === undefined ? area().remove(at) : area().set({ [at]: next }));
  });
  return true;
}
