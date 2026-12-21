// The list Power Search shows: groups, their order, the keyboard, and what can be done with a row. Pure.
import type { KeyLike } from "./combo";
import type { GroupId, Result } from "./results";

export type Group = { id: GroupId; label: string; items: Result[] };
/** Label and most rows. The order decides between equally good groups. */
const GROUPS: Record<GroupId, readonly [string, number]> = {
  id: ["Open by ID", 5], users: ["Users", 6], games: ["Experiences", 6], items: ["Marketplace", 6], groups: ["Communities", 4], pages: ["Pages", 5], bookmarks: ["Bookmarked experiences", 3],
  viewed: ["Recently viewed", 3], history: ["Recent searches", 8], mygames: ["My experiences", 6], docs: ["Creator Docs", 6], devforum: ["DevForum", 6],
};
const ORDER = Object.keys(GROUPS) as GroupId[], LOCAL: ReadonlySet<GroupId> = new Set<GroupId>(["pages", "bookmarks", "viewed", "history"]);
/** A small lead for what plain words usually mean, so equal matches don't put users first. */
const LEAD: Partial<Record<GroupId, number>> = { bookmarks: 6, games: 4, pages: 3, items: 2, groups: 1 };
const tier = (s: number) => (s >= 1000 ? 2 : s >= 100 ? 1 : 0);

/** An exact title comes first in its group, the rest stays in Roblox's order; local groups go by score. `frozen`: keep this order of groups, the user is moving in it. */
export function buildGroups(results: readonly Result[], frozen: readonly GroupId[] | null = null, caps: Partial<Record<GroupId, number>> = {}): Group[] {
  const by = new Map<GroupId, Map<string, Result>>();
  for (const r of results) { let g = by.get(r.group); if (!g) by.set(r.group, g = new Map()); if (!g.has(r.key)) g.set(r.key, r); }
  const groups = [...by].map(([id, list]) => ({ id, label: GROUPS[id][0], items: [...list.values()].sort((a, b) => LOCAL.has(id) ? b.score - a.score : tier(b.score) - tier(a.score)).slice(0, caps[id] ?? GROUPS[id][1]) }));
  const place = (g: Group) => { const i = frozen?.indexOf(g.id) ?? -1; return i < 0 ? 1000 + ORDER.indexOf(g.id) : i; };
  const best = (g: Group) => g.id === "id" ? Infinity : Math.max(...g.items.map((r) => r.score)) + (LEAD[g.id] ?? 0);
  return groups.sort((a, b) => frozen?.length ? place(a) - place(b) : (best(a) === best(b) ? 0 : best(b) - best(a)) || ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
}
export const flatten = (groups: readonly Group[]): Result[] => groups.flatMap((g) => g.items);
/** Roblox's own page with all results, null when there is none. */
export function seeAllHref(g: GroupId, text: string): string | null {
  const q = encodeURIComponent(text.trim()), to: Partial<Record<GroupId, string>> = { users: "/search/users?keyword=", games: "/discover?Keyword=", items: "/catalog?Keyword=", groups: "/search/communities?keyword=", devforum: "https://devforum.roblox.com/search?q=" };
  return q && to[g] ? to[g] + q : null;
}

export type ActionId = "open" | "newtab" | "copyId" | "copyLink" | "inventory" | "trade" | "manage";
export type Intent = "down" | "up" | "nextGroup" | "prevGroup" | "close" | Exclude<ActionId, "manage">;
const ALT: Record<string, Intent> = { c: "copyId", l: "copyLink", i: "inventory", t: "trade" };
export function keyIntent(e: KeyLike): Intent | null {
  if (e.isComposing) return null;
  const mod = !!(e.ctrlKey || e.metaKey);
  switch (e.key) {
    case "ArrowDown": case "ArrowUp": return mod || e.altKey ? null : e.key === "ArrowUp" ? "up" : "down";
    case "Tab": return e.shiftKey ? "prevGroup" : "nextGroup";
    case "Enter": return e.altKey ? null : mod ? "newtab" : "open";
    case "Escape": return "close";
  }
  return e.altKey && !mod && !e.shiftKey ? ALT[e.key.toLowerCase()] ?? null : null;
}
/** Up and down go round. -1: nothing to select. */
export const moveIndex = (len: number, at: number, dir: 1 | -1): number => len <= 0 ? -1 : at < 0 ? (dir === 1 ? 0 : len - 1) : (at + dir + len) % len;
/** Tab: the first row of the next group. Shift+Tab: the start of this one, then the one before. */
export function groupJump(groups: readonly Group[], at: number, dir: 1 | -1): number {
  const starts: number[] = [];
  let n = 0, cur = 0;
  for (const g of groups) { if (at >= n) cur = starts.length; starts.push(n); n += g.items.length; }
  const here = starts[cur] ?? -1;
  return at > here && at >= 0 && dir === -1 ? here : starts[(cur + (at < 0 ? 0 : dir) + groups.length) % groups.length] ?? -1;
}

export type Action = { id: ActionId; label: string; key?: string };
/** Open, copy, and pages of a user. Nothing here changes an account. */
export function actionsFor(r: Result): Action[] {
  if (r.fill) return [{ id: "open", label: "Search" }];
  if (r.run) return [{ id: "open", label: r.run === "clearHistory" ? "Run" : "Open" }];
  return [{ id: "open", label: "Open", key: "Enter" }, { id: "newtab", label: "New tab", key: "Ctrl+Enter" }, ...(r.id && r.group !== "id" ? [{ id: "copyId", label: "Copy id", key: "Alt+C" } as const] : []),
    ...(r.href ? [{ id: "copyLink", label: "Copy link", key: "Alt+L" } as const] : []), ...(r.manage ? [{ id: "manage", label: "Creator Hub" } as const] : []),
    ...(r.kind === "user" && r.id ? [{ id: "inventory", label: "Inventory", key: "Alt+I" }, { id: "trade", label: "Trade", key: "Alt+T" }] as const : [])];
}
export const actionHref = (r: Result, a: ActionId): string | null => a === "manage" ? r.manage ?? null : a === "inventory" || a === "trade" ? (r.kind === "user" && r.id ? `/users/${r.id}/${a}` : null) : r.href ?? null;
export const absoluteUrl = (href: string, origin = "https://www.roblox.com"): string => (/^https?:\/\//.test(href) ? href : origin + href);
