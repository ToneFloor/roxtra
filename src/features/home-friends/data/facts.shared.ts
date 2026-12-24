// Looks up what the tags need and remembers it for a day in `roxtra.tags.cache`. Public Roblox data, reads only. One copy per page.
import { passes } from "../../../core/again";
import { read, sleep, type Life } from "../../../core/net";
import { readKeys, update } from "../../../core/store";
import { chunk, isObj, list, num } from "./read";
import { factsFromEntry, fresh, parseGroupRoles, parseRosterPage, parseUserRow, pruneCache, ROSTER_BREAKEVEN, rosterFresh, stale, STAFF_GROUP_ID, VIDEO_STAR_GROUP_ID, type Cache, type Entry, type Facts, type Roster } from "./tagrules.shared";

const CACHE = "roxtra.tags.cache", ROSTER = "roxtra.tags.roster", FAILED = "roxtra.tags.rosterFail", HOUR = 3_600_000;
let cache: Promise<Cache> | null = null;
const asCache = (v: unknown): Cache => (isObj(v) ? v as Cache : {});
/** What earlier visits found out. */
export const loadCache = (): Promise<Cache> => (cache ??= readKeys([CACHE]).then((v) => asCache(v[CACHE]), () => ({})));
export const factsOf = (c: Cache, user: number): Facts => factsFromEntry(user, c[user], Date.now());

export type Want = {
  /** Staff and Video Star: a request per person, or for many people two whole member lists (up to 120 requests, kept for a day). */
  groups?: boolean;
  /** "one": created and banned, a request per person. "many": created only, signed in, 100 at a time. */
  account?: "one" | "many" | null;
};
/** `failed`: some answers did not come, so those people show fewer tags. */
export type Found = { failed: boolean };

const parsed = <T>(parse: (v: unknown) => T | null) => (v: unknown): T => { const got = parse(v); if (got === null) throw new Error("not an answer"); return got; };

/** People no write has yet. Each write goes to every open tab: the first goes at once, the next ones five seconds apart. */
const unsaved = new Map<number, Entry>();
let saving = false;
async function save(): Promise<void> {
  if (saving) return;
  saving = true;
  while (unsaved.size) {
    const mine = Object.fromEntries(unsaved);
    unsaved.clear();
    // only our own rows: another tab may have found others meanwhile
    await update([CACHE], (have) => ({ [CACHE]: pruneCache({ ...asCache(have[CACHE]), ...mine }, Date.now()) })).catch(() => {}); // a cache: next time it is asked again
    await sleep({ signal: new AbortController().signal }, 5000);
  }
  saving = false;
}

/** Fills the cache for `users`, except what is still fresh. `step` after each part that landed. */
export async function lookUp(life: Life, users: readonly number[], want: Want, step: () => void): Promise<Found> {
  const c = await loadCache(), now = Date.now(), found: Found = { failed: false }, touched = new Set<number>();
  const slot = (user: number): Entry => { touched.add(user); return (c[user] ??= {}); };
  const roles = (user: number, staff: string | null | undefined, star: string | null | undefined) => { const e = slot(user); e.g = now; if (staff) e.s = staff; else delete e.s; if (star) e.t = star; else delete e.t; };
  const lost = () => { found.failed = true; };

  const groups = async () => {
    const need = stale(c, users, "g", now);
    if (!need.length) return;
    if (need.length <= ROSTER_BREAKEVEN) await Promise.all(need.map((user) => read(life, `https://groups.roblox.com/v1/users/${user}/groups/roles?includeLocked=true`, { parse: parsed(parseGroupRoles) }).then((r) => roles(user, r.staff, r.star), lost)));
    else {
      const all = await roster(life, now);
      if (!all) return lost();
      for (const user of need) roles(user, all.staff[user], all.star[user]);
    }
    step();
  };
  // Roblox answers a request it does not like with 200 and an empty list: that is no answer about anybody
  const account = async () => {
    const need = [...new Set([...stale(c, users, "u", now), ...users.filter((user) => c[user]?.[want.account === "one" ? "b" : "c"] === undefined)])]; // "many" does not learn who is banned, and "one" may come without a date
    if (!need.length || !want.account) return;
    if (want.account === "one") await Promise.all(need.map((user) => read(life, `https://users.roblox.com/v1/users/${user}`, { parse: parsed(parseUserRow) }).then((u) => { Object.assign(slot(user), { u: now, b: u.banned ? 1 : 0 }, (u.created ?? 0) > 0 ? { c: u.created } : {}); }, lost)));
    else await Promise.all(chunk(need, 100).map((part) => read(life, "https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights", { body: { userIds: part.map(String), rankingStrategy: "tc_info_boost" }, retry: false, parse: parseCreated })
      .then((got) => { for (const [user, at] of got) Object.assign(slot(user), fresh(c[user]?.u, now) ? { c: at } : { b: undefined, u: now, c: at }); }, lost)));
    step();
  };
  await Promise.all([want.groups ? groups() : null, account()]);
  for (const user of touched) unsaved.set(user, c[user]!);
  void save();
  return found;
}

/** When the account of each person was made. Signed in only. */
export function parseCreated(a: unknown): Map<number, number> {
  if (!isObj(a) || !Array.isArray(a["userInsights"]) || !a["userInsights"].length) throw new Error("not an answer");
  return new Map(a["userInsights"].filter(isObj).flatMap((row) => {
    const user = num(row["targetUser"]), made = list(row["profileInsights"]).filter(isObj).map((i) => i["accountCreationDateInsight"]).find(isObj)?.["accountCreatedDateTime"], at = isObj(made) ? Number(made["seconds"]) * 1000 : 0;
    return user && at > 0 ? [[user, at] as const] : [];
  }));
}

// ── both member lists, once a day: about 38 requests, cheaper than one per person for a long list ──
let running: Promise<Roster | null> | null = null;
const roster = (life: Life, now: number) => (running ??= loadRoster(life, now).catch(() => null).finally(() => { running = null; }));
async function loadRoster(life: Life, now: number): Promise<Roster | null> {
  const saved = (await readKeys([ROSTER]))[ROSTER] as Roster | null;
  if (rosterFresh(saved, now)) return saved;
  // Roblox said no: an hour's pause in this tab. A lost answer throws, so the next look asks again
  if (now - (Number(sessionStorage.getItem(FAILED)) || 0) < HOUR) return null;
  const staff = await members(life, STAFF_GROUP_ID), star = staff && await members(life, VIDEO_STAR_GROUP_ID);
  if (!staff || !star) { sessionStorage.setItem(FAILED, String(now)); return null; } // half a list would hide people for a day
  await chrome.storage.local.set({ [ROSTER]: { t: now, staff, star } });
  return { t: now, staff, star };
}
async function members(life: Life, group: number): Promise<Record<string, string> | null> {
  const out: Record<string, string> = {};
  for (let page = 0, next = ""; page < 60; page++) {
    const ask = () => read(life, `https://groups.roblox.com/v1/groups/${group}/users?limit=100&sortOrder=Asc${next ? `&cursor=${encodeURIComponent(next)}` : ""}`, { parse: parsed(parseRosterPage), maxAge: 0 });
    // once more after a while: one lost page would cost all those before it
    const r = await ask().catch(async (e: unknown) => { if (!passes(e)) throw e; await sleep(life, 15_000); return ask(); }).catch((e: unknown) => { if (passes(e) || life.signal.aborted) throw e; return null; });
    if (!r) return null;
    for (const [user, role] of r.rows) out[user] = role;
    if (!r.next) return out;
    next = r.next;
  }
  return null; // more pages than there should be
}
