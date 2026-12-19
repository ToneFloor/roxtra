// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:177938-178160 (Quick Previews `ln`: isGroup branch `V` = groups/v1/groups/{id} + games/v2/groups/{id}/games accessFilter 2 limit 100 summed placeVisits + groups/v2/groups created), 178340-178380 (group card fields)
// The community hover card's data (setting peek.groups, under peek.enabled). Public, read-only GETs, each cached 10 minutes by api.ts.
// Pure parts (link matching, the card model) are unit tested in test/unit/peekgroups.test.mjs.
import { rbx } from "./api";

/** A link to a community (/communities/<id>/..., old /groups/<id>/...). Not /communities/configure?id= (no numeric segment). */
export const GROUP_HREF = /\/(?:communities|groups)\/(\d+)(?:[/?#]|$)/;
export const groupIdOf = (href: string | null | undefined): number | null => {
  const m = GROUP_HREF.exec(href ?? "");
  const id = m ? Number(m[1]) : 0;
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

export type GroupCard = {
  id: number; name: string; description: string; members: number | null; verified: boolean; locked: boolean; publicEntry: boolean | null;
  owner: { id: number; name: string; displayName: string; verified: boolean } | null;
  shout: { body: string; poster: string; updated: string } | null;
  visits: number | null; created: string | null;
};

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" ? (v as Obj) : null);

/** groups/v1/groups/{id} (+ the games list for visits, + groups/v2 for the creation date) -> the card. null when the main answer is unusable. */
export function groupModel(id: number, info: unknown, games?: unknown, v2?: unknown): GroupCard | null {
  const g = obj(info);
  if (!g || !str(g.name)) return null;
  const o = obj(g.owner);
  const sh = obj(g.shout);
  const poster = obj(sh?.poster);
  const list = obj(games)?.data;
  const visits = Array.isArray(list) ? list.reduce<number>((n, x) => n + (num(obj(x)?.placeVisits) ?? 0), 0) : null;
  const row = obj(v2)?.data;
  const created = Array.isArray(row) ? str(obj(row.find((r) => obj(r)?.id === id) ?? row[0])?.created) || null : null;
  return {
    id, name: str(g.name), description: str(g.description).trim(), members: num(g.memberCount), verified: g.hasVerifiedBadge === true,
    locked: g.isLocked === true, publicEntry: typeof g.publicEntryAllowed === "boolean" ? g.publicEntryAllowed : null,
    owner: o && num(o.userId) ? { id: num(o.userId)!, name: str(o.username), displayName: str(o.displayName) || str(o.username), verified: o.hasVerifiedBadge === true } : null,
    shout: sh && str(sh.body).trim() ? { body: str(sh.body).trim(), poster: str(poster?.displayName) || str(poster?.username), updated: str(sh.updated) } : null,
    visits, created,
  };
}

/** Compact count: 1234 -> 1.2K, 2500000 -> 2.5M. */
export function shortNum(n: number): string {
  const a = Math.abs(n);
  const f = (v: number, s: string) => `${(Math.floor(v * 10) / 10).toString()}${s}`;
  return a >= 1e9 ? f(n / 1e9, "B") : a >= 1e6 ? f(n / 1e6, "M") : a >= 1e3 ? f(n / 1e3, "K") : String(n);
}

const TTL = 600_000;
/** Three public GETs in parallel; visits and created are optional (their failure leaves them null). */
export async function loadGroup(id: number): Promise<GroupCard | null> {
  const [info, games, v2] = await Promise.all([
    rbx<unknown>(`https://groups.roblox.com/v1/groups/${id}`, { ttl: TTL }),
    rbx<unknown>(`https://games.roblox.com/v2/groups/${id}/games?accessFilter=2&limit=100&sortOrder=Desc`, { ttl: TTL }).catch(() => undefined),
    rbx<unknown>(`https://groups.roblox.com/v2/groups?groupIds=${id}`, { ttl: TTL }).catch(() => undefined),
  ]);
  return groupModel(id, info, games, v2);
}

/** The community emblem (thumbnails v1 groups/icons; api.ts's thumb() has no groups kind, and adding one would grow every bundle). */
export async function groupIcon(id: number): Promise<string | null> {
  const r = await rbx<{ data?: { state?: string; imageUrl?: string }[] }>(
    `https://thumbnails.roblox.com/v1/groups/icons?groupIds=${id}&size=150x150&format=Webp&isCircular=false`, { ttl: TTL }).catch(() => null);
  const d = r?.data?.[0];
  return d?.state === "Completed" && d.imageUrl ? d.imageUrl : null;
}
