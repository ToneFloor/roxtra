// The DevForum search: which texts may be sent, and what is kept of the answer. Pure. A page can't read the forum's answers, so the worker asks.
import { isObj } from "../lists/clean";
import { cut } from "./text";

export const CATEGORIES = "https://devforum.roblox.com/categories.json?include_subcategories=true";
/** Half an emoji can't be encoded: it goes. */
const whole = (q: string): string => q.replace(/\p{Cs}/gu, "").trim();
export const searchUrl = (q: string): string => `https://devforum.roblox.com/search.json?q=${encodeURIComponent(whole(q))}`;
/** The message comes from a page: nothing else gets through. */
export const queryOk = (q: unknown): q is string => typeof q === "string" && q.length <= 100 && ![...q].some((c) => c < " " || c === "\u007f") && whole(q).length >= 2;

export type Category = { id: number; name: string };
type Topic = { id: number; title: string; slug: string; category_id: number; last_posted_at: string; reply_count: number; has_accepted_answer: boolean };
/** What goes to the page. */
export type DevforumReply = { topics: Topic[]; posts: { topic_id: number; blurb: string }[]; categories: Category[] };

/** More than the window shows, less than the forum's page of 50. */
const TOPICS = 20;
/** Longest text of each field. A title and a slug fit whole. */
const LONGEST = { title: 300, slug: 300, last_posted_at: 40, blurb: 300, name: 100 };
type Row = Record<string, unknown>;
/** A whole number above 0, else 0. */
const num = (row: Row, field: string): number => { const v = Number.isSafeInteger(row[field]) ? Number(row[field]) : 0; return Math.max(v, 0); };
const str = (row: Row, field: keyof typeof LONGEST): string => { const v = row[field]; return typeof v === "string" ? cut(v.trim(), LONGEST[field]) : ""; };
const list = (row: Row, field: string): Row[] => { const v = row[field]; return Array.isArray(v) ? v.filter(isObj) : []; };

const named = (row: Row, field: string): Category[] => list(row, field).flatMap((c) => {
  const own: Category = { id: num(c, "id"), name: str(c, "name") }, below = named(c, "subcategory_list");
  return own.id && own.name ? [own, ...below] : below;
});
/** Each category, then its sub-categories. */
export function categoryNames(raw: unknown): Category[] {
  const all = isObj(raw) ? raw["category_list"] : null;
  return isObj(all) ? named(all, "categories") : [];
}

/** null: no search answer. Nothing found is three empty lists. `known`: names the answer itself mostly lacks. */
export function readDevforum(raw: unknown, known: readonly Category[] = []): DevforumReply | null {
  if (!isObj(raw)) return null;
  const isAnswer = isObj(raw["grouped_search_result"]) || ["topics", "posts"].some((field) => Array.isArray(raw[field]));
  if (!isAnswer) return null;
  const topics = list(raw, "topics").map((t): Topic => ({
    id: num(t, "id"), title: str(t, "title"), slug: str(t, "slug"), category_id: num(t, "category_id"),
    last_posted_at: str(t, "last_posted_at"), reply_count: num(t, "reply_count"), has_accepted_answer: t["has_accepted_answer"] === true,
  })).filter((t) => t.id && t.title).slice(0, TOPICS);
  // each topic takes its first snippet and each category is named once: what is taken leaves the set or the map
  const open = new Set(topics.map((t) => t.id));
  const posts = list(raw, "posts").map((p) => ({ topic_id: num(p, "topic_id"), blurb: str(p, "blurb") })).filter((p) => p.blurb && open.delete(p.topic_id));
  const names = new Map([...named(raw, "categories"), ...known].reverse().map((c) => [c.id, c])); // reversed: the first one of an id wins
  const categories = topics.flatMap(({ category_id }) => { const c = names.get(category_id); names.delete(category_id); return c ? [{ id: c.id, name: c.name }] : []; });
  return { topics, posts, categories };
}
