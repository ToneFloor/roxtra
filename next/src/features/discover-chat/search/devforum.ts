// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. rogold-deob/src/main-1.js (DevForum results ~217631-217830, categories ~159069)
// DevForum search: which text may be asked and what is kept of the answer. The DevForum's answer can't be read by a web page, so the worker
// asks (devforumFetch.ts): one host, two fixed paths, no cookies.
import { isObj } from "../lists/clean";

const MAX_TOPICS = 12;
export const CATEGORIES = "https://devforum.roblox.com/categories.json?include_subcategories=true";
export const searchUrl = (q: string): string => `https://devforum.roblox.com/search.json?q=${encodeURIComponent(q.trim())}`;
/** One line. The DevForum's own words (`#category`, `order:latest`) are fine. */
export const queryOk = (q: unknown): q is string => typeof q === "string" && q.trim().length >= 2 && q.length <= 100 && !/[\u0000-\u001f\u007f]/.test(q);

export type Category = { id: number; name: string };
export type DevforumReply = {
  topics: { id: number; title: string; slug: string; category_id: number; last_posted_at: string; reply_count: number; has_accepted_answer: boolean }[];
  posts: { topic_id: number; blurb: string }[];
  categories: Category[];
};
type Row = Record<string, unknown>;
const rows = (v: unknown): Row[] => Array.isArray(v) ? v.filter(isObj) : [];
const int = (v: unknown): number => typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : 0;
const text = (v: unknown, max: number): string => typeof v === "string" ? v.slice(0, max) : "";
const named = (c: Row): Category[] => { const id = int(c["id"]), name = text(c["name"], 60); return id && name ? [{ id, name }] : []; };

/** Every category and sub-category. */
export const categoryNames = (raw: unknown): Category[] => rows(isObj(raw) && isObj(raw["category_list"]) ? raw["category_list"]["categories"] : null).flatMap((c) => [...named(c), ...rows(c["subcategory_list"]).flatMap(named)]);
/** null: this is no search answer (an error, not "nothing found"). The answer itself rarely names the categories: `known` does. */
export function readDevforum(raw: unknown, known: readonly Category[] = []): DevforumReply | null {
  if (!isObj(raw) || !(Array.isArray(raw["topics"]) || Array.isArray(raw["posts"]) || isObj(raw["grouped_search_result"]))) return null; // nothing found has no `topics`
  const topics = rows(raw["topics"]).flatMap((t) => {
    const id = int(t["id"]), title = text(t["title"], 200);
    return id && title ? [{ id, title, slug: text(t["slug"], 300), category_id: int(t["category_id"]), last_posted_at: text(t["last_posted_at"], 40), reply_count: int(t["reply_count"]), has_accepted_answer: t["has_accepted_answer"] === true }] : [];
  }).slice(0, MAX_TOPICS);
  const ids = new Set(topics.map((t) => t.id)), used = new Set(topics.map((t) => t.category_id)), posts = new Map<number, string>(), cats = new Map<number, string>();
  for (const p of rows(raw["posts"])) { const id = int(p["topic_id"]); if (ids.has(id) && !posts.has(id)) posts.set(id, text(p["blurb"], 240)); } // the first is the best match
  for (const c of [...rows(raw["categories"]).flatMap(named), ...known]) if (used.has(c.id) && !cats.has(c.id)) cats.set(c.id, c.name);
  return { topics, posts: [...posts].map(([topic_id, blurb]) => ({ topic_id, blurb })), categories: [...cats].map(([id, name]) => ({ id, name })) };
}
