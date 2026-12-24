// The rows of all sources as groups in a sensible order, what a key means, and what can be done with a row. Pure.
import type { KeyLike } from "./combo";
import type { GroupId, Result } from "./results";

export type Group = { id: GroupId; label: string; items: Result[] };
/** `max`: rows shown. `tie`: which group comes first when the best rows are equally good: something to play or open before a person. */
const GROUPS: Record<GroupId, { label: string; max: number; tie: number }> = {
  id: { label: "Open by ID", max: 5, tie: 0 },
  users: { label: "People", max: 5, tie: 11 },
  games: { label: "Games", max: 6, tie: 2 },
  items: { label: "Marketplace", max: 5, tie: 5 },
  groups: { label: "Communities", max: 4, tie: 7 },
  pages: { label: "Pages", max: 5, tie: 3 },
  bookmarks: { label: "Bookmarked games", max: 3, tie: 1 },
  viewed: { label: "Recently viewed", max: 3, tie: 4 },
  history: { label: "Recent searches", max: 5, tie: 10 },
  mygames: { label: "My games", max: 8, tie: 6 },
  docs: { label: "Creator Docs", max: 8, tie: 8 },
  devforum: { label: "DevForum", max: 8, tie: 9 },
};
const LOCAL: readonly GroupId[] = ["pages", "bookmarks", "viewed", "history"];
/** Roblox's own order is better than our scores, except for a confirmed row and an exact title. */
const step = (r: Result): number => r.score >= 1000 ? 2 : r.score >= 100 ? 1 : 0;

/** `frozen`: the groups the user is moving through. They keep their order, new ones go below. */
export function buildGroups(results: readonly Result[], frozen: readonly GroupId[] | null = null, caps: Partial<Record<GroupId, number>> = {}): Group[] {
  const rows = new Map<GroupId, Map<string, Result>>();
  for (const r of results) {
    const have = rows.get(r.group) ?? new Map<string, Result>();
    if (!have.has(r.key)) have.set(r.key, r);
    rows.set(r.group, have);
  }
  const place = (id: GroupId) => { const at = frozen?.indexOf(id) ?? -1; return id === "id" ? -1 : at < 0 ? frozen?.length ?? 0 : at; };
  return [...rows].map(([id, have]) => {
    const value = LOCAL.includes(id) ? (r: Result) => r.score : step;
    const items = [...have.values()].sort((a, b) => value(b) - value(a)).slice(0, caps[id] ?? GROUPS[id].max);
    return { id, label: GROUPS[id].label, items, best: Math.max(...items.map((r) => r.score)) };
  }).filter((g) => g.items.length).sort((a, b) => place(a.id) - place(b.id) || b.best - a.best || GROUPS[a.id].tie - GROUPS[b.id].tie).map(({ id, label, items }) => ({ id, label, items }));
}
export const flatten = (groups: readonly Group[]): Result[] => ([] as Result[]).concat(...groups.map((g) => g.items));

const SEE_ALL: Partial<Record<GroupId, string>> = { users: "/search/users?keyword=", games: "/discover?Keyword=", items: "/catalog?Keyword=", groups: "/search/communities?keyword=", devforum: "https://devforum.roblox.com/search?q=" };
export function seeAllHref(g: GroupId, text: string): string | null {
  const to = SEE_ALL[g], q = text.replace(/\p{Cs}/gu, "").trim(); // half an emoji can't be encoded
  return to && q ? to + encodeURIComponent(q) : null;
}

export type ActionId = "open" | "newtab" | "copyId" | "copyLink" | "inventory" | "trade" | "manage";
export type Intent = "down" | "up" | "nextGroup" | "prevGroup" | "close" | Exclude<ActionId, "manage">;
type Held = { ctrl: boolean; alt: boolean; shift: boolean };
const arrow = (way: Intent) => (h: Held): Intent | null => h.ctrl || h.alt ? null : way;
const KEYS = new Map<string, (h: Held) => Intent | null>([
  ["ArrowDown", arrow("down")], ["ArrowUp", arrow("up")], ["Escape", () => "close"],
  ["Tab", (h) => arrow(h.shift ? "prevGroup" : "nextGroup")(h)],
  ["Enter", (h) => h.alt ? null : h.ctrl ? "newtab" : "open"],
]);
const ALT = new Map<string, Intent>([["c", "copyId"], ["l", "copyLink"], ["i", "inventory"], ["t", "trade"]]);
/** null: typing, or nothing of ours. */
export function keyIntent(e: KeyLike): Intent | null {
  const held: Held = { ctrl: !!e.ctrlKey || !!e.metaKey, alt: !!e.altKey, shift: !!e.shiftKey }, means = KEYS.get(e.key);
  if (means && !e.isComposing) return means(held);
  if (e.isComposing || !held.alt || held.ctrl || held.shift) return null;
  // Alt and a letter types a symbol on a Mac: then the physical key counts
  const letter = /^[a-z]$/i.test(e.key) ? e.key : /^Key([A-Z])$/.exec(e.code ?? "")?.[1] ?? "";
  return ALT.get(letter.toLowerCase()) ?? null;
}

/** Up and down go round. -1: nothing is selected. */
export function moveIndex(len: number, at: number, dir: 1 | -1): number {
  if (len < 1) return -1;
  const last = len - 1;
  if (dir === 1) return at < last ? at + 1 : 0;
  return at > 0 && at <= last ? at - 1 : last;
}
export function groupJump(groups: readonly Group[], at: number, dir: 1 | -1): number {
  const firsts: number[] = [];
  let rows = 0;
  for (const g of groups) { firsts.push(rows); rows += g.items.length; }
  const next = firsts.find((n) => n > at) ?? 0, before = firsts.filter((n) => n < at).at(-1) ?? firsts.at(-1) ?? 0;
  return !firsts.length ? -1 : dir === 1 || at < 0 ? next : before; // nothing selected (-1): next is the first row
}

/** `key`: shown as a hint. */
export type Action = { id: ActionId; label: string; key?: string };
const isPerson = (r: Result): boolean => r.kind === "user" && !!r.id;
/** The actions of a row that is a place, in this order, each with the rows that have it. */
const ACTIONS: readonly (readonly [Action, has: (r: Result) => boolean])[] = [
  [{ id: "open", label: "Open", key: "Enter" }, () => true],
  [{ id: "newtab", label: "New tab", key: "Ctrl+Enter" }, () => true],
  [{ id: "copyId", label: "Copy ID", key: "Alt+C" }, (r) => !!r.id && r.group !== "id"],
  [{ id: "copyLink", label: "Copy link", key: "Alt+L" }, (r) => !!r.href],
  [{ id: "manage", label: "Creator Hub" }, (r) => !!r.manage],
  [{ id: "inventory", label: "Inventory", key: "Alt+I" }, isPerson],
  [{ id: "trade", label: "Trade", key: "Alt+T" }, isPerson],
];
/** Only open and copy: nothing here changes an account. */
export function actionsFor(r: Result): Action[] {
  const only = r.fill ? "Search" : r.run === "clearHistory" ? "Run" : r.run ? "Open" : ""; // a search or a command is no place
  return only ? [{ id: "open", label: only, key: "Enter" }] : ACTIONS.filter(([, has]) => has(r)).map(([action]) => action);
}
export function actionHref(r: Result, a: ActionId): string | null {
  switch (a) {
    case "manage": return r.manage ?? null;
    case "inventory": case "trade": return isPerson(r) ? `/users/${r.id}/${a}` : null;
    default: return r.href ?? null;
  }
}
export const absoluteUrl = (href: string): string => /^https?:\/\//i.test(href) ? href : `https://www.roblox.com${href}`;
