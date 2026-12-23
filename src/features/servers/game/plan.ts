// Which one list a quick join may still ask Roblox for, and which server it takes. No page, no requests.
import { mergeServers, pickClosest, pickEmptiest, pickFullestWithRoom, pickRandom, type FriendServer, type SortKey, type Srv } from "./model.shared";

/** Asc: fewest players first. Desc: most first. Open: most first, without full servers. */
export type Kind = "Asc" | "Desc" | "Open";
export type Loaded = { servers: readonly Srv[]; cursor: string | null; at: number };
export type Lists = Partial<Record<Kind, Loaded>>;
export type Quick = "random" | "smallest" | "emptiest" | "fullest" | "closest";
export const STALE_MS = 90_000;

/** Several lists as one. A server that is in two of them: the newest answer wins. */
export const merged = (...lists: (Loaded | undefined)[]): Srv[] => lists.filter((l) => !!l).sort((a, b) => a.at - b.at).reduce<Srv[]>((all, l) => mergeServers(all, l.servers), []);
/** Every server known on this page. `at`: when the friends' answer came. Older than a list, its numbers do not count. */
export const everything = (lists: Lists, friends: readonly FriendServer[] = [], at = 0): Srv[] =>
  merged({ servers: friends, cursor: null, at }, lists.Asc, lists.Desc, lists.Open);
/** What the list shows: Roblox's own order, or everything that is loaded until that order is there. The friends' servers alone are not a list.
 *  "Friends only" looks at everything: a friend's server is rarely among the first 100 of one order. */
export function listed(sort: SortKey, known: { lists: Lists; readonly all: Srv[] }, friendsOnly: boolean): Srv[] {
  const { Asc, Desc, Open } = known.lists;
  if (!Asc && !Desc && !Open) return [];
  return friendsOnly ? known.all : sort === "fewest" && Asc ? [...Asc.servers] : sort === "most" && (Desc || Open) ? merged(Desc, Open) : known.all;
}

type Need = { kind: Kind; fresh: boolean };
export type Plan = { pick: Srv | null; need: Need | null };
/** May a server that is not loaded be a better answer? Roblox sorts a list (`sign` 1: fewest first), so what comes after its last server is worse than that one. */
const beyond = (l: Loaded | undefined, pick: Srv | null, sign: 1 | -1): boolean => !l || (!!l.cursor && !(pick && sign * pick.playing <= sign * (l.servers.at(-1)?.playing ?? NaN)));
function first(what: Quick, n: number, lists: Lists, friends: readonly FriendServer[], friendsAt: number): Plan {
  const all = everything(lists, friends, friendsAt), now = new Map(all.map((s) => [s.id, s]));
  const newest = (...of: (Loaded | undefined)[]) => merged(...of).map((s) => now.get(s.id) ?? s); // another list may know since that one is full
  if (what === "random" || what === "closest") {
    const pick = (what === "random" ? pickRandom : pickClosest)(all);
    return { pick, need: pick ? null : { kind: "Open", fresh: true } };
  }
  if (what === "fullest") {
    const pick = pickFullestWithRoom(newest(lists.Desc, lists.Open));
    return { pick, need: !beyond(lists.Open, pick, -1) || (pick && !beyond(lists.Desc, pick, -1)) ? null : { kind: "Open", fresh: true } };
  }
  if (!lists.Asc) return { pick: null, need: { kind: "Asc", fresh: true } };
  const pick = pickEmptiest(newest(lists.Asc), what === "smallest" ? 1 : n); // n: at least this many players
  return { pick, need: beyond(lists.Asc, pick, 1) ? { kind: "Asc", fresh: false } : null };
}
/** One press costs one request at most. An answer from old lists asks again; while Roblox makes us wait, the old answer is better than none. */
export function plan(what: Quick, n: number, lists: Lists, friends: readonly FriendServer[], now: number, canAsk: boolean, friendsAt = 0): Plan {
  const p = first(what, n, lists, friends, friendsAt);
  const old = (k: Kind) => now - (lists[k]?.at ?? -Infinity) >= STALE_MS;
  if (!canAsk) return p.pick ? { pick: p.pick, need: null } : p;
  if (p.need && (p.need.fresh || !p.pick)) return p; // a next page of an old list helps nobody
  const kind: Kind = what === "smallest" || what === "emptiest" ? "Asc" : what === "fullest" && !lists.Open ? "Desc" : "Open";
  const stale = what === "random" || what === "closest" ? (["Asc", "Desc", "Open"] as const).every(old) : old(kind);
  return stale ? { pick: p.pick, need: { kind, fresh: true } } : p;
}
/** `more`: Roblox has a next page of this list, which the next press asks for. */
export const noServer = (what: Quick, n: number, more: boolean): string => what === "emptiest" ? `No loaded server has ${n}+ players with room.${more ? " Press again to look further." : ""}`
  : what === "closest" ? "No server with a ping yet. Try again." : what === "smallest" ? `No server with room found.${more ? " Press again to look further." : ""}` : "Roblox lists no server with room right now.";
