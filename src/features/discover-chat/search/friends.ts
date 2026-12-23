// The viewer's friends for the suggestions: asked once per tab and half hour, not per key press.
import { person } from "../../../core/lookups";
import { read, viewer, type Life } from "../../../core/net";
import { must } from "../net";
import { rowsOf } from "../notify/model";
import { namelessFriends, parseFriends, withNames, type Friend } from "./people";

const KEY = "rx.nsd.friends.v2", KEEP = 30 * 60_000;
const kept = (me: number): Friend[] | null => {
  try { const s = JSON.parse(sessionStorage.getItem(KEY) ?? "null"); return s?.u === me && Date.now() - s.t < KEEP && Array.isArray(s.f) && s.f.length ? parseFriends({ data: s.f }) : null; } catch { return null; } // blocked, or edited by the page
};
/** `part`: some names did not come. */
export async function loadFriends(life: Life): Promise<{ list: Friend[]; part: boolean }> {
  const me = viewer(), had = me && kept(me);
  if (!me || had) return { list: had || [], part: false };
  const all = await read(life, `https://friends.roblox.com/v1/users/${me}/friends`, { private: true, maxAge: 600_000, retry: false, parse: (v) => { must(rowsOf(v), "friends"); return parseFriends(v); } });
  let part = false; // then the list is used now, not kept
  const names = await Promise.all(namelessFriends(all).map((id) => person(life, id).catch(() => { part = true; return null; }))), named = withNames(all, [{ data: names.filter(Boolean) }]);
  if (!part && named.length) try { sessionStorage.setItem(KEY, JSON.stringify({ u: me, t: Date.now(), f: named })); } catch { /* full or blocked */ }
  return { list: named, part };
}
