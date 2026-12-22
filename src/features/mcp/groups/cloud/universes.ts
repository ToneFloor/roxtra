// Experiences of a user or community, private ones included, and which experience a place belongs to.
import type { Fetch } from "../../worker/roblox";
import { clampLimit, isFail, isObj, type Obj, pool, posInt, qs } from "../../worker/value";
import { ids, maybeId } from "../args";
import { ask, get, str, wrong } from "../kit";
import { owner, rowsOf, signedIn } from "./shared";

const APIS = "https://apis.roblox.com/universes/v1", DEVELOP = "https://develop.roblox.com/v1";
type Want = { archived: boolean; privacy: "all" | "public" | "private"; search: string; max: number };
type Part = { rows: Obj[]; cut: boolean };
const status = (e: unknown): unknown => isFail(e) && isObj(e.details) ? e.details.status : undefined;
/** This address is gone for this owner, so the other one is worth a try. Any other refusal is the answer. */
const gone = (e: unknown): boolean => status(e) === 404 || status(e) === 405;

/** What Creator Hub uses. It takes 25 a page; 50 often works. */
async function search(type: "Group" | "User", id: number, w: Want, f: Fetch): Promise<Part> {
  const page = (size: number, index: number) => get(`${APIS}/search${qs({ CreatorType: type, CreatorTargetId: id, IsArchived: w.archived, SortParam: "GameCreated", SortOrder: "Desc", Surface: "CreatorHubOpenCloud",
    PageSize: size, PageIndex: index, IsPublic: w.privacy === "all" ? undefined : w.privacy === "public", Search: w.search })}`, f);
  const rows: Obj[] = [];
  let size = 50, index = 0;
  for (let n = 1; ; n++) {
    let d: unknown;
    try { d = await page(size, index); } catch (e) { if (n > 1 || status(e) !== 400) throw e; d = await page(size = 25, 0); }
    const got = rowsOf(d), at = Number((d as Obj).nextResultIndex) || 0, next = at / size;
    rows.push(...got);
    if (!at) return { rows, cut: false };
    if (!Number.isInteger(next) || next <= index || !got.length || n >= w.max) return { rows, cut: true };
    index = next;
  }
}
async function develop(group: number | undefined, w: Want, f: Fetch): Promise<Part> {
  const rows: Obj[] = [], seen = new Set<string>();
  let cursor = "";
  for (let n = 1; ; n++) {
    const d = await get(`${DEVELOP}/${group ? `groups/${group}` : "user"}/universes${qs({ isArchived: w.archived, limit: 100, sortOrder: "Asc", cursor })}`, f), got = rowsOf(d);
    rows.push(...got.filter((u) => w.privacy === "all" || (u.privacyType === "Public") === (w.privacy === "public")));
    cursor = str((d as Obj).nextPageCursor);
    if (!cursor) return { rows, cut: false };
    if (seen.has(cursor) || !got.length || n >= w.max) return { rows, cut: true };
    seen.add(cursor);
  }
}

export async function list(p: Obj, f: Fetch) {
  const { groupId, userId } = owner(p), text = str(p.search).trim(), want: Omit<Want, "archived"> = { privacy: p.privacy === "public" || p.privacy === "private" ? p.privacy : "all", search: text, max: clampLimit(p.maxPages, 20, 50) };
  /** The living ones, and the archived ones when asked. */
  const both = async (one: (w: Want) => Promise<Part>) => { const all: Part[] = []; for (const archived of p.includeArchived === true ? [false, true] : [false]) all.push(await one({ ...want, archived })); return all; };
  const show = (source: string, creatorId: number | null, parts: Part[]) => {
    const by = new Map<number, Obj>();
    for (const u of parts.flatMap((x) => x.rows)) { const id = posInt(u.id); if (id && !by.has(id)) by.set(id, u); }
    const all = [...by].map(([id, u]) => p.full === true ? u : { id, name: str(u.name), rootPlaceId: posInt(u.rootPlaceId), privacyType: str(u.privacyType) || null, isArchived: u.isArchived === true });
    return { creatorType: groupId ? "Group" : "User", creatorId, source, count: all.length, universes: all, ...(parts.some((x) => x.cut) ? { truncated: true } : {}) };
  };
  if (!groupId && !userId && !text) try { return show("develop", null, await both((w) => develop(undefined, w, f))); } catch (e) { if (!gone(e)) throw e; }
  const id = groupId ?? userId ?? (await signedIn(f)).id;
  try { return show("universes.search", id, await both((w) => search(groupId ? "Group" : "User", id, w, f))); } catch (e) {
    if (userId || text || !gone(e)) throw e; // the other address knows neither another user nor a search
    return show("develop", id, await both((w) => develop(groupId, w, f)));
  }
}

async function fromPlace(p: Obj, f: Fetch) {
  const placeId = maybeId(p, "placeId"), many = p.placeIds === undefined ? [] : ids(p, "placeIds"), of = (d: unknown) => isObj(d) ? posInt(d.universeId) : null;
  if (!placeId && !many.length) wrong("placeId or placeIds is required.");
  if (placeId && !many.length) return { placeId, universeId: of(await get(`${APIS}/places/${placeId}/universe`, f)) };
  const results = await pool([...new Set([...(placeId ? [placeId] : []), ...many])], 6, async (id) => {
    const r = await ask(`${APIS}/places/${id}/universe`, f);
    return r.ok ? { placeId: id, ok: true, universeId: of(r.data) } : status(r) ? { placeId: id, ok: false, status: status(r), universeId: null } : { placeId: id, ...r, universeId: null };
  });
  return { count: results.length, results };
}
export const universes = { "universes.list": list, "universes.fromPlace": fromPlace };
