// Reads one player's badges, then each game's own badge list. Only on a press, at most three at a time, and it stops at once. A run that
// missed anything says so, and is never saved: for a week it would look like the truth.
import { readKeys, update } from "../../../core/store";
import { isAbort, read, sleep, statusOf, type Life } from "../net";
import { CACHE_USERS, evict, groupGames, MAX_OWNED, MAX_UNIVERSE_PAGES, parseOwnedPage, parsePlaceDetails, parseUniversePage, progress, readCache, RETRY_DELAY, RETRY_ROUNDS, withTotals, type Badge, type Cached, type Game, type OwnedBadge, type Place } from "./scan";

const BADGES = "https://badges.roblox.com/v1/", TEN = 600_000;
const paged = <T>(parse: (v: unknown) => T) => (v: unknown): T => { if (!Array.isArray((v as { data?: unknown } | null)?.data)) throw new Error("Not a list of badges"); return parse(v); };
const more = (cursor: string | null) => (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "");

/** Every badge of a game, or null when there are more than 1,000. Kept for this page: opening a game needs the list again. */
const lists = new Map<number, Badge[] | null>();
export async function gameBadges(life: Life, universeId: number): Promise<Badge[] | null> {
  const have = lists.get(universeId);
  if (have !== undefined) return have;
  const all: Badge[] = [], seen = new Set<string>();
  let cursor: string | null = null, out: Badge[] | null = all;
  for (let n = 0; ; n++) {
    if (n === MAX_UNIVERSE_PAGES || (cursor && seen.has(cursor))) { out = null; break; }
    if (cursor) seen.add(cursor);
    const p: { rows: Badge[]; next: string | null } = await read(life, `${BADGES}universes/${universeId}/badges?limit=100&sortOrder=Asc${more(cursor)}`, { maxAge: 0, parse: paged(parseUniversePage) });
    all.push(...p.rows);
    if (!(cursor = p.next)) break;
  }
  lists.set(universeId, out);
  return out;
}
/** When each of these badges was earned. One that Roblox does not say is missing. */
export async function earned(life: Life, uid: number, ids: readonly number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  for (let i = 0; i < ids.length; i += 100) {
    const rows = await read(life, `${BADGES}users/${uid}/badges/awarded-dates?badgeIds=${ids.slice(i, i + 100).join(",")}`, { maxAge: TEN, gap: 100, parse: paged((v) => (v as { data: ({ badgeId?: unknown; awardedDate?: unknown } | null)[] }).data) }).catch((e: unknown) => { if (isAbort(e)) throw e; return []; });
    for (const r of rows) if (typeof r?.badgeId === "number" && typeof r.awardedDate === "string") out.set(r.badgeId, r.awardedDate);
  }
  return out;
}

async function pool<T>(items: readonly T[], run: (x: T) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all([0, 1, 2].map(async () => { while (i < items.length) await run(items[i++]!); }));
}
/** Which game each place belongs to. `missed`: a request failed, so some may be missing. */
async function gamesOf(life: Life, ids: readonly number[]): Promise<{ places: Map<number, Place>; missed: boolean }> {
  const places = new Map<number, Place>(), bare: number[] = [];
  let missed = false;
  const soft = (e: unknown): null => { if (isAbort(e)) throw e; missed = true; return null; };
  for (let i = 0; i < ids.length; i += 50) {
    const got = await read(life, `https://games.roblox.com/v1/games/multiget-place-details?${ids.slice(i, i + 50).map((n) => `placeIds=${n}`).join("&")}`, { maxAge: TEN, private: true, parse: (v) => { if (!Array.isArray(v)) throw new Error("Not a list of places"); return parsePlaceDetails(v); } })
      .catch((e: unknown) => { if (isAbort(e)) throw e; return null; });
    if (!got) break; // signed out: Roblox refuses this one, and the public lookups below do the rest
    for (const [k, v] of got) places.set(k, v);
  }
  await pool(ids.filter((n) => !places.has(n)), async (n) => {
    const universeId = await read(life, `https://apis.roblox.com/universes/v1/places/${n}/universe`, { maxAge: TEN, parse: (v) => { const u = (v as { universeId?: unknown } | null)?.universeId; if (u !== null && typeof u !== "number") throw new Error("Not a game"); return u; } }).catch((e: unknown) => (statusOf(e) === 404 ? null : soft(e)));
    if (typeof universeId === "number" && Number.isSafeInteger(universeId) && universeId > 0) { places.set(n, { universeId, name: "" }); bare.push(n); }
  });
  for (let i = 0; i < bare.length; i += 50) {
    const part = bare.slice(i, i + 50), names = await read(life, `https://games.roblox.com/v1/games?universeIds=${part.map((n) => places.get(n)!.universeId).join(",")}`, { maxAge: TEN, parse: paged((v) => new Map((v as { data: ({ id?: unknown; name?: unknown } | null)[] }).data.map((g) => [g?.id, typeof g?.name === "string" ? g.name : ""] as const))) })
      .catch((e: unknown) => { soft(e); return new Map<unknown, string>(); });
    for (const n of part) { const p = places.get(n)!; p.name = names.get(p.universeId) ?? ""; }
  }
  return { places, missed };
}

/** missed: some of it could not be read. Such a scan is shown, and said to be incomplete. */
export type Scan = { data: Cached; missed: boolean };
/** null: this player has no badges. Rejects when Roblox gave nothing at all, or when `life` ended. `part`: 0 to 1. */
export async function scan(life: Life, uid: number, report: (part: number, text: string) => void): Promise<Scan | null> {
  const owned: OwnedBadge[] = [], seen = new Set<string>(), say = (n: number, text: string) => report(n / 100, text);
  let cursor: string | null = null, missed = false;
  do {
    try {
      const p: { rows: OwnedBadge[]; next: string | null } = await read(life, `${BADGES}users/${uid}/badges?limit=100&sortOrder=Desc${more(cursor)}`, { maxAge: 0, parse: paged((v) => parseOwnedPage(v, owned.length)) });
      owned.push(...p.rows);
      cursor = p.next;
      if (cursor && seen.has(cursor)) { missed = true; break; }
      if (cursor) seen.add(cursor);
    } catch (e) { if (isAbort(e) || !owned.length) throw e; missed = true; break; }
    say(progress("badges", owned.length), `Reading badges: ${owned.length.toLocaleString("en-US")} so far`);
  } while (cursor && owned.length < MAX_OWNED);
  if (!owned.length) return null;
  const ids = [...new Set(owned.map((b) => b.placeId))];
  say(progress("places"), `Finding ${ids.length.toLocaleString("en-US")} ${ids.length === 1 ? "game" : "games"}`);
  const found = await gamesOf(life, ids), games = new Map(groupGames(owned, found.places).map((g) => [g.placeId, g] as const));
  missed ||= found.missed;
  let todo: Game[] = [...games.values()].filter((g) => g.universeId !== null), done = 0;
  const of = todo.length;
  for (let round = 0; round <= RETRY_ROUNDS && todo.length; round++) {
    if (round) await sleep(life, RETRY_DELAY * round);
    const failed: Game[] = [];
    await pool(todo, async (g) => {
      try { games.set(g.placeId, withTotals(g, await gameBadges(life, g.universeId!))); say(progress("totals", ++done, of), `Counting badges per game: ${done.toLocaleString("en-US")} of ${of.toLocaleString("en-US")}`); }
      catch (e) { if (isAbort(e)) throw e; failed.push(g); }
    });
    todo = failed;
  }
  return { data: { t: Date.now(), uid, badges: owned.length, games: [...games.values()] }, missed: missed || todo.length > 0 };
}

// ── the last ten complete scans, for a week ──
const PRE = "roxtra.completion.", INDEX = `${PRE}index`;
export const loadScan = async (uid: number): Promise<Cached | null> => readCache((await readKeys([PRE + uid]))[PRE + uid], uid, Date.now());
/** Only for a scan that missed nothing. */
export async function saveScan(c: Cached): Promise<void> {
  const key = PRE + c.uid;
  let old: string[] = [];
  await update([key, INDEX], (have) => {
    // only names that are ours: what the list says is about to be removed
    const index = { ...Object.fromEntries(Object.entries((have[INDEX] ?? {}) as Record<string, unknown>).filter((e): e is [string, number] => /^roxtra\.completion\.\d+$/.test(e[0]) && typeof e[1] === "number")), [key]: c.t };
    old = evict(index, CACHE_USERS).filter((k) => k !== key);
    for (const k of old) delete index[k];
    return { [key]: c, [INDEX]: index };
  });
  if (old.length) await update(old, () => Object.fromEntries(old.map((k) => [k, null])));
}
