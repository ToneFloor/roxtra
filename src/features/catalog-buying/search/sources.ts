// Asking Roblox for one source. The core keeps answers for 5 minutes, sends equal requests once, spaces them, and stops them with `life`.
import { send } from "../../../core/messages";
import { ApiError, read, viewer, type Life, type ReadOptions } from "../../../core/net";
import { searchDevforum } from "../../discover-chat/public";
import type { Parsed, Source } from "./query";
import { docsBody, myGamesUrl, normalizeDevforum, normalizeDocs, normalizeExact, normalizeGames, normalizeGroups, normalizeItems, normalizeMyGames, normalizeUsers, ownedGroups, type Result } from "./results";

export class Limited extends Error {}
export class NeedLogin extends Error {}
const session = crypto.randomUUID(), cool = new Map<Source, number>(), KEEP = 300_000;
const same = (v: unknown) => v;
/** Roblox sometimes leaves a request without any answer, on several servers at once, and answers the same one at once when it is asked again (seen on
 *  a PC, December 2026). So after 6 s of silence it is dropped and asked once more; that one gets the core's full 15 s. Only for looking things up. */
const SILENT = 6000;
async function patient<T>(life: Life, url: string, o: ReadOptions<T>): Promise<T> {
  try { return await read({ signal: AbortSignal.any([life.signal, AbortSignal.timeout(SILENT + (o.gap ?? 0))]) }, url, o); } // `gap`: it may stand in line that long first
  catch (e) {
    if (life.signal.aborted || (e as Error).name !== "AbortError") throw e; // left, or an answer. A request that failed at once was asked again by the core
    return read(life, url, o);
  }
}

async function myGames(life: Life, text: string): Promise<unknown> {
  const me = viewer();
  if (!me) throw new NeedLogin();
  const get = (url: string, maxAge = KEEP) => patient(life, url, { private: true, retry: false, maxAge, parse: same });
  const owned = await get(`https://groups.roblox.com/v2/users/${me}/groups/roles?includeLocked=false`, 600_000).then((v) => ownedGroups(v), () => []); // without communities the own list still works
  const [mine, ...rest] = await Promise.allSettled([{ type: "User" as const, id: me }, ...owned.map((g) => ({ type: "Group" as const, id: g.id }))].map((c) => get(myGamesUrl(c, text))));
  if (mine?.status !== "fulfilled") throw mine?.reason;
  return [mine.value, ...rest.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []))];
}

async function fetchSource(life: Life, src: Source, p: Parsed): Promise<Result[]> {
  const t = p.text, q = encodeURIComponent(t.slice(0, 60));
  // Roblox allows 4 of these a second, 12 item searches a minute, 300 community searches a minute
  const get = (url: string, gap: number, parse: (v: unknown, q: string) => Result[], body?: unknown) => patient(life, url, { gap, retry: false, maxAge: KEEP, parse: (v) => parse(v, t), ...(body ? { body } : {}) });
  const omni = (type: string) => `https://apis.roblox.com/search-api/omni-search?searchQuery=${q}&sessionId=${session}&verticalType=${type}`;
  switch (src) {
    case "exact": return get("https://users.roblox.com/v1/usernames/users", 0, (v) => normalizeExact(v, p.username ?? ""), { usernames: [p.username], excludeBannedUsers: false });
    case "users": return get(omni("user"), 250, normalizeUsers);
    case "games": return get(omni("game"), 250, normalizeGames);
    case "items": return get(`https://catalog.roblox.com/v1/search/items/details?Keyword=${q}&Limit=10`, 5200, normalizeItems);
    case "groups": return get(`https://groups.roblox.com/v1/groups/search?keyword=${q}&prefix=false&limit=10`, 400, normalizeGroups);
    case "docs": return get("https://apis.roblox.com/creator-resources-search-api/v1/search/docsite", 300, normalizeDocs, docsBody(t));
    case "mygames": return normalizeMyGames(await myGames(life, t), t);
    case "devforum": return normalizeDevforum(await send(searchDevforum, t.slice(0, 100)), t);
  }
}
/** Rejects with Limited while Roblox (or the forum) wants a pause, and with NeedLogin. */
export async function ask(life: Life, src: Source, p: Parsed): Promise<Result[]> {
  if ((cool.get(src) ?? 0) > Date.now()) throw new Limited();
  try { return await fetchSource(life, src, p); } catch (e) {
    const status = e instanceof ApiError ? e.status : 0;
    if (status === 401 && src === "mygames") throw new NeedLogin();
    if (status !== 429 && !(src === "devforum" && e instanceof Error && /slow down/i.test(e.message))) throw e;
    // no time given: half a minute, so typing on doesn't ask again and again
    cool.set(src, Date.now() + Math.min(300, Math.max(2, (e as ApiError).retryAfter ?? 30)) * 1000);
    throw new Limited();
  }
}
