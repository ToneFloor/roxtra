// Which one list a quick join may still ask Roblox for, and which server it takes. No page, no requests.
import { mergeServers, pickClosest, pickEmptiest, pickFullestWithRoom, pickRandom, type FriendServer, type Srv } from "./model.shared";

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

type Need = { kind: Kind; fresh: boolean };
export type Plan = { pick: Srv | null; need: Need | null };
/** `n`: at least this many players, for "emptiest". */
function first(what: Quick, n: number, lists: Lists, friends: readonly FriendServer[], friendsAt: number): Plan {
  if (what === "random" || what === "closest") {
    const pick = (what === "random" ? pickRandom : pickClosest)(everything(lists, friends, friendsAt));
    return { pick, need: pick ? null : { kind: "Open", fresh: true } };
  }
  if (what === "fullest") {
    // Desc is sorted by players, so with one open server in it the answer is exact
    const exact = !!lists.Open || !!lists.Desc?.servers.some((s) => s.playing < s.max);
    return exact ? { pick: pickFullestWithRoom(merged(lists.Desc, lists.Open)), need: null } : { pick: null, need: { kind: "Open", fresh: true } };
  }
  // Asc starts at the emptiest server, so a hit in the loaded pages is exact
  if (!lists.Asc) return { pick: null, need: { kind: "Asc", fresh: true } };
  const pick = pickEmptiest(lists.Asc.servers, what === "smallest" ? 1 : n);
  return { pick, need: pick || !lists.Asc.cursor ? null : { kind: "Asc", fresh: false } };
}
/** One press costs one request at most. An answer from old lists asks again; while Roblox makes us wait, the old answer is better than none. */
export function plan(what: Quick, n: number, lists: Lists, friends: readonly FriendServer[], now: number, canAsk: boolean, friendsAt = 0): Plan {
  const p = first(what, n, lists, friends, friendsAt);
  const old = (k: Kind) => now - (lists[k]?.at ?? -Infinity) >= STALE_MS;
  if (!canAsk || p.need) return p;
  const kind: Kind = what === "smallest" || what === "emptiest" ? "Asc" : what === "fullest" && !lists.Open ? "Desc" : "Open";
  const stale = what === "random" || what === "closest" ? (["Asc", "Desc", "Open"] as const).every(old) : old(kind);
  return stale ? { pick: p.pick, need: { kind, fresh: true } } : p;
}
/** `more`: Roblox has a next page of this list, which the next press asks for. */
export const noServer = (what: Quick, n: number, more: boolean): string => what === "emptiest" ? `No loaded server has ${n}+ players with room.${more ? " Press again to look further." : ""}`
  : what === "closest" ? "No server with a ping yet. Try again." : what === "smallest" ? `No server with room found.${more ? " Press again to look further." : ""}` : "Roblox lists no server with room right now.";
