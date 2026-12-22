// Friend data in the settings export: `roxtra.friendData` = { v: 1, accounts: { id: { pins, cats } } }. An import only adds.
import { BEST_ID, CATS, MAX_CATS, MAX_TITLES, normalizeCats, openCats, type CategoryState } from "./cats";
import { cleanPins, mergePins, openPins, PINS } from "./pins";
import { isIdKey, isObj } from "./read";

export const FRIEND_DATA_KEY = "roxtra.friendData";
export const FRIEND_BASES = [PINS, CATS] as const;
export const MAX_EXPORT_ACCOUNTS = 50;
export type FriendExport = { v: 1; accounts: Record<string, { pins?: number[]; cats?: CategoryState }> };

/** "roxtra.friends.pins@42" -> its base and account, for the two stores exported here. */
function split(key: string): { base: (typeof FRIEND_BASES)[number]; user: string } | null {
  const base = FRIEND_BASES.find((b) => key.startsWith(b + "@")), user = key.slice((base?.length ?? 0) + 1);
  return base && isIdKey(user) ? { base, user } : null;
}
export const isFriendDataKey = (key: string): boolean => split(key) !== null;

/** Every account's pins and categories. Old data without an account moves to its owner on first use and is not exported. Null: nothing to export. */
export function collectFriendData(all: Record<string, unknown>): FriendExport | null {
  const accounts: FriendExport["accounts"] = {};
  for (const [key, v] of Object.entries(all)) {
    const at = split(key);
    if (!at) continue;
    if (at.base === PINS) { const pins = cleanPins(v); if (pins.length) (accounts[at.user] ??= {}).pins = pins; continue; }
    const cats = normalizeCats(v);
    if (cats.defs.length || Object.keys(cats.assign).length || cats.titles) (accounts[at.user] ??= {}).cats = cats;
  }
  const kept = Object.entries(accounts).slice(0, MAX_EXPORT_ACCOUNTS);
  return kept.length ? { v: 1, accounts: Object.fromEntries(kept) } : null;
}

/** Categories match by name; on a clash what is here wins. `left`: what did not fit. */
function merge(hereRaw: CategoryState, moreRaw: unknown): { state: CategoryState; left: string[] } {
  const here = normalizeCats(hereRaw), more = normalizeCats(moreRaw), defs = [...here.defs], to = new Map([[BEST_ID, BEST_ID]]), left: string[] = [];
  for (const d of more.defs) {
    const twin = defs.find((x) => x.name.toLowerCase() === d.name.toLowerCase());
    if (twin) { to.set(d.id, twin.id); continue; }
    if (defs.length >= MAX_CATS) { left.push(`category "${d.name}"`); continue; }
    let id = d.id;
    for (let i = 2; defs.some((x) => x.id === id); i++) id = `${d.id}-${i}`;
    defs.push({ ...d, id }); to.set(d.id, id);
  }
  const assign = { ...here.assign };
  for (const [user, ids] of Object.entries(more.assign)) {
    const next = [...new Set([...(assign[user] ?? []), ...ids.map((c) => to.get(c)).filter((c) => c !== undefined)])];
    if (next.length) assign[user] = next;
  }
  const mine = here.titles ?? {}, add = Object.entries(more.titles ?? {}).filter(([user]) => !mine[user]), room = MAX_TITLES - Object.keys(mine).length;
  if (add.length > room) left.push(`${add.length - room} titles`);
  return { state: normalizeCats({ defs, assign, titles: { ...mine, ...Object.fromEntries(add.slice(0, room)) } }), left };
}
export const mergeCats = (here: CategoryState, more: CategoryState): CategoryState => merge(here, more).state;

export type FriendMerge = { set: Record<string, unknown>; accounts: number; /** What the import could not take, in words. Only there when something was left out. */ left?: string[] };
/** What to write so the file's friend data is added to this device. `have`: the current values, read inside the same locked update.
 *  Nothing is written for an account the file does not name. Saved data we can't read is left alone and reported. */
export function mergeFriendData(have: Record<string, unknown>, file: unknown): FriendMerge {
  const set: Record<string, unknown> = {}, left: string[] = [];
  let accounts = 0;
  if (!isObj(file) || file["v"] !== 1 || !isObj(file["accounts"])) return { set, accounts };
  const all = Object.entries(file["accounts"]);
  if (all.length > MAX_EXPORT_ACCOUNTS) left.push(`${all.length - MAX_EXPORT_ACCOUNTS} accounts`);
  for (const [user, entry] of all.slice(0, MAX_EXPORT_ACCOUNTS)) {
    if (!isIdKey(user) || !isObj(entry)) continue;
    const pinsKey = `${PINS}@${user}`, catsKey = `${CATS}@${user}`, before = Object.keys(set).length;
    try {
      const mine = openPins(have[pinsKey]), next = mergePins(mine, cleanPins(entry["pins"]));
      if (next.length !== mine.length) set[pinsKey] = next;
    } catch { left.push("pins of one account: what is saved here can't be read"); }
    if (isObj(entry["cats"])) try {
      const mine = openCats(have[catsKey]), next = merge(mine, entry["cats"]);
      if (JSON.stringify(next.state) !== JSON.stringify(mine)) set[catsKey] = next.state;
      left.push(...next.left);
    } catch { left.push("categories of one account: what is saved here can't be read"); }
    if (Object.keys(set).length > before) accounts++;
  }
  return left.length ? { set, accounts, left } : { set, accounts };
}
