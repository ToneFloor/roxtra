// A developer's view of experiences: live numbers, places, passes, products and badges. Reads only.
import type { Fetch } from "../../worker/roblox";
import { clampLimit, isObj, type Obj, pool, posInt } from "../../worker/value";
import { maybeId } from "../args";
import { list as universesOf } from "../cloud/universes";
import { ask, get, idOf, more, num, objectOf, pages, stop, str, wrong } from "../kit";

const GAMES = "https://games.roblox.com/v1/games", APIS = "https://apis.roblox.com", DEVELOP = "https://develop.roblox.com/v1", BADGES = "https://badges.roblox.com/v1";
const ROWS = 200;
const o = (v: unknown): Obj => isObj(v) ? v : {};
const SORTS: Readonly<Record<string, (r: Obj) => number>> = {
  playing: (r) => num(r.playing) ?? -1, visits: (r) => num(r.visits) ?? -1, favorites: (r) => num(r.favorites) ?? -1, updated: (r) => Date.parse(str(r.updated)) || 0, likes: (r) => num(r.upVotes) ?? -1,
};

/** Numbers and votes, 50 experiences a request. What could not be read stays null, with a warning. */
async function stats(ids: number[], f: Fetch) {
  const games = new Map<number, Obj>(), votes = new Map<number, Obj>(), warnings = new Set<string>();
  const parts = Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) => ids.slice(i * 50, i * 50 + 50).join(","));
  await pool(parts.flatMap((x) => [{ url: `${GAMES}?universeIds=${x}`, into: games, what: "stats" }, { url: `${GAMES}/votes?universeIds=${x}`, into: votes, what: "votes" }]), 4, async ({ url, into, what }) => {
    const r = await ask(url, f), rows = objectOf(r).data;
    if (Array.isArray(rows)) for (const g of rows) { const id = isObj(g) ? posInt(g.id) : null; if (id) into.set(id, g as Obj); }
    else { const status = r.ok ? null : objectOf({ ok: true, data: r.details }).status; warnings.add(r.ok ? `Roblox did not return ${what}.` : status ? `Roblox answered ${String(status)} for ${what}.` : r.error); }
  });
  const none = ids.filter((id) => !games.has(id)).length;
  if (none) warnings.add(`Roblox gave no numbers for ${none} of ${ids.length} experiences. They stay null and are in no total.`);
  const row = (id: number, u?: Obj): Obj => {
    const g = o(games.get(id)), v = o(votes.get(id)), up = num(v.upVotes), down = num(v.downVotes), all = (up ?? 0) + (down ?? 0);
    return {
      universeId: id, rootPlaceId: posInt(g.rootPlaceId ?? u?.rootPlaceId), name: str(g.name) || str(u?.name), ...(u ? { privacyType: u.privacyType ?? null, isArchived: u.isArchived === true } : {}),
      playing: num(g.playing), visits: num(g.visits), favorites: num(g.favoritedCount), upVotes: up, downVotes: down, likeRatio: up !== null && down !== null && all ? Math.round(up / all * 1000) / 10 : null,
      maxPlayers: num(g.maxPlayers), genre: str(g.genre) || null, price: num(g.price), created: g.created ?? null, updated: g.updated ?? null,
    };
  };
  return { row, warned: warnings.size ? { warnings: [...warnings] } : {} };
}

async function experiences(p: Obj, f: Fetch) {
  const groupId = maybeId(p, "groupId"), userId = maybeId(p, "userId"), mine = await universesOf({ groupId, userId, includeArchived: p.includeArchived }, f);
  const list = mine.universes, { row, warned } = await stats(list.map((u) => u.id as number), f);
  const sort = typeof p.sort === "string" && Object.hasOwn(SORTS, p.sort) ? p.sort : "playing", by = SORTS[sort]!, limit = clampLimit(p.limit, 50);
  const rows = list.map((u) => row(u.id as number, u)).sort((a, b) => by(b) - by(a)), sum = (k: string) => rows.reduce((n, r) => n + (num(r[k]) ?? 0), 0);
  return {
    creatorType: mine.creatorType, creatorId: mine.creatorId, count: Math.min(rows.length, limit), total: rows.length, sort, totals: { playing: sum("playing"), visits: sum("visits"), favorites: sum("favorites") },
    experiences: rows.slice(0, limit), ...(rows.length > limit || mine.truncated ? { truncated: true } : {}), ...warned,
  };
}
async function games(p: Obj, f: Fetch) {
  const raw = p.universeIds ?? (p.universeId === undefined ? [] : [p.universeId]), ids = Array.isArray(raw) ? raw.map(posInt) : [];
  if (!ids.length || ids.length > 100 || ids.includes(null)) wrong("universeId or universeIds (up to 100) is required.");
  const list = [...new Set(ids as number[])], { row, warned } = await stats(list, f);
  return { count: list.length, experiences: list.map((id) => row(id)), ...warned };
}
async function places(p: Obj, f: Fetch) {
  const universeId = idOf(p, "universeId"), got = await pages(`${DEVELOP}/universes/${universeId}/places?isUniverseCreation=false&limit=100&sortOrder=Asc`, f, p.all === true ? ROWS / 100 : 1, str(p.cursor));
  return { universeId, count: got.rows.length, places: got.rows.map((r) => ({ placeId: r.id, name: r.name })), ...more(got) };
}

/** Passes and products, 50 a page until there are enough. */
async function shelf(url: string, key: string, token: string, next: string, want: number, f: Fetch, what: string) {
  const rows: Obj[] = [];
  let at = "";
  for (let i = 0; i < 4 && rows.length < want; i++) {
    const d = o(await get(`${url}${at && `&${token}=${encodeURIComponent(at)}`}`, f));
    if (!Array.isArray(d[key])) stop("bad_response", `Roblox did not return ${what}.`);
    rows.push(...(d[key] as unknown[]).filter(isObj)); at = str(d[next]);
    if (!at) break;
  }
  return { rows: rows.slice(0, want), cut: rows.length > want || !!at };
}
async function monetization(p: Obj, f: Fetch) {
  const universeId = idOf(p, "universeId"), limit = clampLimit(p.limit, 100, ROWS), out: Obj = { universeId };
  if (p.kind !== "products") {
    const got = await shelf(`${APIS}/game-passes/v1/universes/${universeId}/game-passes?pageSize=50&passView=Full`, "gamePasses", "pageToken", "nextPageToken", limit, f, "game passes");
    const rows = got.rows.map((g): Obj => ({ id: g.id, productId: g.productId ?? null, name: g.displayName ?? g.name, price: num(g.price), isForSale: g.isForSale === true, created: g.created ?? null, updated: g.updated ?? null }));
    if (p.includeSales === true) {
      await pool(rows.slice(0, 50), 4, async (row) => { const id = posInt(row.id); row.sales = id ? num(objectOf(await ask(`${APIS}/game-passes/v1/game-passes/${id}/product-info`, f)).Sales) : null; });
      if (rows.length > 50) out.salesNote = "Sales fetched for the first 50 passes only.";
    }
    out.gamePasses = rows; if (got.cut) out.gamePassesTruncated = true;
  }
  if (p.kind !== "passes") {
    const got = await shelf(`${APIS}/developer-products/v2/universes/${universeId}/developerproducts?limit=50`, "developerProducts", "cursor", "nextPageCursor", limit, f, "developer products");
    out.developerProducts = got.rows.map((x) => ({ productId: x.ProductId ?? x.productId ?? null, developerProductId: x.DeveloperProductId ?? x.id ?? null, name: x.DisplayName ?? x.Name ?? x.name ?? null, price: num(x.PriceInRobux ?? x.priceInRobux), isForSale: (x.IsForSale ?? x.isForSale) === true }));
    if (got.cut) out.developerProductsTruncated = true;
    out.productSalesNote = "Roblox does not publish per-product sale counts. Use roxtra_group_transactions (or your own experience's transactions page) for product sales.";
  }
  return out;
}

const badge = (r: Obj): Obj => {
  const s = o(r.statistics);
  return { id: r.id, name: r.displayName ?? r.name, enabled: r.enabled === true, awarded: num(s.awardedCount), pastDayAwarded: num(s.pastDayAwardedCount), winRatePercentage: num(s.winRatePercentage), created: r.created ?? null, updated: r.updated ?? null };
};
async function badges(p: Obj, f: Fetch) {
  const badgeId = maybeId(p, "badgeId");
  if (badgeId) { const d = await get(`${BADGES}/badges/${badgeId}`, f); return isObj(d) ? { badge: badge(d) } : stop("bad_response", "Roblox did not return the expected object."); }
  const universeId = maybeId(p, "universeId") ?? wrong("Give universeId or badgeId.");
  const got = await pages(`${BADGES}/universes/${universeId}/badges?limit=100&sortOrder=Asc`, f, p.all === true ? ROWS / 100 : 1, str(p.cursor)), rows = got.rows.map(badge);
  return { universeId, count: rows.length, totalAwarded: rows.reduce((n, r) => n + (num(r.awarded) ?? 0), 0), badges: rows, ...more(got) };
}
export const gameReads = { "dev.experiences": experiences, "dev.games": games, "dev.places": places, "dev.monetization": monetization, "dev.badges": badges };
