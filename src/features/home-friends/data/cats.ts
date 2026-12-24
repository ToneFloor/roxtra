// Your own categories, the built-in Best friend and the titles: `roxtra.tags.cats@<account>`. Rules only: no storage, no page.
// Best friend is an assignment under the reserved id "best". It is never in `defs`, so it can't be renamed, recoloured or deleted.
import { isIdKey, isObj, list, Unreadable } from "./read";

export const CATS = "roxtra.tags.cats";
export type Category = { id: string; name: string; color: string };
export type CategoryState = { defs: Category[]; assign: Record<string, string[]>; titles?: Record<string, string> };

export const EMPTY_CATS: CategoryState = { defs: [], assign: {} };
/** The Best friend heart, as a 24x24 path. */
export const HEART = "M12 20.5s-7.5-4.6-9.3-9A5.2 5.2 0 0 1 12 6.6a5.2 5.2 0 0 1 9.3 4.9c-1.8 4.4-9.3 9-9.3 9Z";
export const BEST_ID = "best", BEST_LABEL = "Best friend";
export const MAX_CATS = 30, MAX_CAT_NAME = 24, TITLE_MAX = 24, MAX_TITLES = 3000;
export const catsFull = () => `You have ${MAX_CATS} categories, the most ROXTRA keeps. Delete one first.`;
export const DEFAULT_CATEGORY_COLOR = "#59606b";
/** Mid tones that read on both Roblox themes. */
export const CAT_PALETTE = [DEFAULT_CATEGORY_COLOR, "#3d7fd9", "#14908f", "#2e9e4f", "#8a6d1d", "#c46a1b", "#c2410c", "#be3455", "#9b4dca", "#6366f1"] as const;

export const isHexColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
/** Older versions suggested "Best friend" as a category name. That one is the built-in, so it is folded in and refused as a new name. */
export const isBestName = (n: string): boolean => /^best\s*friends?$/i.test(n.trim());
const color = (v: unknown) => (isHexColor(v) ? v.toLowerCase() : DEFAULT_CATEGORY_COLOR);
const nameOf = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, MAX_CAT_NAME) : "");
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const isUser = (n: number) => Number.isSafeInteger(n) && n > 0;

// control characters, zero-width ones and text-direction overrides: they could hide or reorder what stands around a title
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;
/** Plain text, at most 24 characters, never half an emoji. */
export function cleanTitle(v: unknown): string {
  if (typeof v !== "string") return "";
  const flat = v.replace(/\s+/g, " ").replace(INVISIBLE, "").replace(/ {2,}/g, " ").trim();
  return [...flat].slice(0, TITLE_MAX).join("").trim();
}

/** Whatever was stored, made clean: bad rows and assignments to deleted categories go. */
export function normalizeCats(raw: unknown): CategoryState {
  if (!isObj(raw)) return { defs: [], assign: {} };
  const defs: Category[] = [], known = new Map<string, string>([[BEST_ID, BEST_ID]]); // stored id -> id to use
  for (const d of list(raw["defs"])) {
    if (!isObj(d) || typeof d["id"] !== "string" || !/^[\w-]{1,40}$/.test(d["id"]) || known.has(d["id"])) continue;
    const name = nameOf(d["name"]);
    if (!name) continue;
    if (isBestName(name)) known.set(d["id"], BEST_ID);
    else if (defs.length < MAX_CATS) { known.set(d["id"], d["id"]); defs.push({ id: d["id"], name, color: color(d["color"]) }); }
  }
  const out: CategoryState = { defs, assign: {} };
  if (isObj(raw["assign"])) for (const [user, ids] of Object.entries(raw["assign"])) {
    if (!isIdKey(user)) continue;
    const keep = [...new Set(list(ids).map((c) => (typeof c === "string" ? known.get(c) : undefined)).filter((c) => c !== undefined))];
    if (keep.length) out.assign[user] = keep;
  }
  if (isObj(raw["titles"])) {
    const titles = Object.entries(raw["titles"]).filter(([user]) => isIdKey(user)).map(([user, t]) => [user, cleanTitle(t)] as const).filter(([, t]) => t).slice(0, MAX_TITLES);
    if (titles.length) out.titles = Object.fromEntries(titles);
  }
  return out;
}

/** For an edit: refuses what it can't read, so the edit can't wipe it. */
export function openCats(raw: unknown): CategoryState {
  if (raw === undefined) return { defs: [], assign: {} };
  const ok = isObj(raw) && (raw["defs"] === undefined || Array.isArray(raw["defs"])) && (raw["assign"] === undefined || isObj(raw["assign"])) && (raw["titles"] === undefined || isObj(raw["titles"]));
  if (!ok) throw new Unreadable("categories");
  return normalizeCats(raw);
}

export const isBest = (s: CategoryState, user: number): boolean => !!s.assign[user]?.includes(BEST_ID);
export const titleOf = (s: CategoryState, user: number): string => s.titles?.[user] ?? "";
export const categoriesOf = (s: CategoryState, user: number): Category[] => { const mine = s.assign[user] ?? []; return s.defs.filter((d) => mine.includes(d.id)); };
/** Why this name can't be used, or null. */
export function nameProblem(s: CategoryState, name: string, except?: string): string | null {
  const n = nameOf(name);
  if (!n) return "Type a name first.";
  if (isBestName(n)) return "Best friend is built in, so that name is reserved. Pick another one.";
  if (s.defs.some((d) => d.id !== except && same(d.name, n))) return "You already have a category with that name.";
  return except === undefined && s.defs.length >= MAX_CATS ? catsFull() : null;
}

// ── edits: each returns a new state and changes one thing ──
export function addCategory(s: CategoryState, name: string, hex: string, newId: string): { state: CategoryState; id: string | null } {
  if (newId === BEST_ID || nameProblem(s, name)) return { state: s, id: null };
  return { state: { ...s, defs: [...s.defs, { id: newId, name: nameOf(name), color: color(hex) }] }, id: newId };
}
export function editCategory(s: CategoryState, cat: string, patch: { name?: string; color?: string }): CategoryState {
  return { ...s, defs: s.defs.map((d) => d.id !== cat ? d : {
    id: cat, name: patch.name === undefined || nameProblem(s, patch.name, cat) ? d.name : nameOf(patch.name), color: patch.color === undefined ? d.color : color(patch.color),
  }) };
}
export function deleteCategory(s: CategoryState, cat: string): CategoryState {
  if (cat === BEST_ID) return s;
  const assign = Object.fromEntries(Object.entries(s.assign).map(([user, ids]) => [user, ids.filter((c) => c !== cat)] as const).filter(([, ids]) => ids.length));
  return { ...s, defs: s.defs.filter((d) => d.id !== cat), assign };
}
/** Undo of a delete. `was`: how things stood right before it. What changed since then stays. */
export function restoreCategory(s: CategoryState, was: CategoryState, cat: string): CategoryState {
  const at = was.defs.findIndex((d) => d.id === cat);
  if (at < 0 || s.defs.some((d) => d.id === cat)) return s;
  const assign = { ...s.assign };
  for (const [user, ids] of Object.entries(was.assign)) if (ids.includes(cat)) assign[user] = [...(assign[user] ?? []), cat];
  return { ...s, defs: [...s.defs.slice(0, at), was.defs[at]!, ...s.defs.slice(at)], assign };
}
/** Set or clear one category (or Best friend) on one person. */
export function assign(s: CategoryState, user: number, cat: string, on: boolean): CategoryState {
  if (!isUser(user) || (cat !== BEST_ID && !s.defs.some((d) => d.id === cat)) || !!s.assign[user]?.includes(cat) === on) return s;
  const next = on ? [...(s.assign[user] ?? []), cat] : s.assign[user]!.filter((c) => c !== cat), all = { ...s.assign };
  if (next.length) all[user] = next; else delete all[user];
  return { ...s, assign: all };
}
export const toggleAssign = (s: CategoryState, user: number, cat: string): CategoryState => assign(s, user, cat, !s.assign[user]?.includes(cat));
/** True when one more title would not fit. Titles are never dropped to make room (plan, decision 21). */
export const titlesFull = (s: CategoryState, user: number): boolean => !s.titles?.[user] && Object.keys(s.titles ?? {}).length >= MAX_TITLES;
/** A blank title takes it away. */
export function setTitle(s: CategoryState, user: number, title: unknown): CategoryState {
  const t = cleanTitle(title);
  if (!isUser(user) || (t && titlesFull(s, user))) return s;
  const { titles: old, ...rest } = s, titles = { ...old };
  if (t) titles[user] = t; else delete titles[user];
  return Object.keys(titles).length ? { ...rest, titles } : rest;
}
