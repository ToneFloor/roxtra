// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. rogold-deob/src/main-1.js (DevForum results ~217631-217830, categories ~159069)
// DevForum search for Power Search (the `?` prefix). Pure helpers shared by the content script (query check, result
// normalising lives in shared/powersearch.ts) and the background route (src/background/devforumRoute.ts), which is the
// only code that talks to devforum.roblox.com: the DevForum answers with `Access-Control-Allow-Origin: *.roblox.com`
// (not a value browsers accept), so a page script cannot read it. The route accepts ONE host and ONE query shape.
// Verified by test/unit/powersearch.test.mjs.
export const DEVFORUM_HOST = "https://devforum.roblox.com";
export const DEVFORUM_MSG = "rx-devforum-search";
export const DEVFORUM_MAX_TOPICS = 12;

/** A query the route will send: 2-100 printable characters, one line. The DevForum's own syntax (`#category`, `order:latest`) is allowed. */
export function devforumQueryOk(q: unknown): q is string {
  return typeof q === "string" && q.trim().length >= 2 && q.length <= 100 && !/[\u0000-\u001f\u007f]/.test(q);
}

/** `GET search.json?q=` on the DevForum (a Discourse forum): relevance order, anonymous (no cookies are sent). */
export const devforumUrl = (q: string): string => `${DEVFORUM_HOST}/search.json?q=${encodeURIComponent(q.trim())}`;

/** Category names (the search answer carries none): fixed URL, no user input. The route fetches it once per worker life. */
export const DEVFORUM_CATEGORIES_URL = `${DEVFORUM_HOST}/categories.json?include_subcategories=true`;

type Row = Record<string, unknown>;
const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((x): x is Row => !!x && typeof x === "object") : []);
const int = (v: unknown): number => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : 0);
const text = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");

/** What the worker hands back: only the fields Power Search shows (the raw answer carries 50 topics, users, tags...). */
export type DevforumReply = {
  topics: { id: number; title: string; slug: string; category_id: number; last_posted_at: string; reply_count: number; has_accepted_answer: boolean }[];
  posts: { topic_id: number; blurb: string }[];
  categories: { id: number; name: string }[];
};

/** `categories.json?include_subcategories=true` -> every category and sub-category as { id, name }. */
export function categoryNames(raw: unknown): { id: number; name: string }[] {
  const out: { id: number; name: string }[] = [];
  const take = (c: Row) => { const id = int(c.id), name = text(c.name, 60); if (id && name) out.push({ id, name }); };
  for (const c of rows(((raw as Row | null)?.category_list as Row | undefined)?.categories)) { take(c); rows(c.subcategory_list).forEach(take); }
  return out;
}

/** `cats` = `categoryNames(...)`, used when the search answer itself carries no category list (it usually does not). */
export function trimDevforum(raw: unknown, cats: { id: number; name: string }[] = []): DevforumReply {
  const r = (raw ?? {}) as Row;
  const topics = rows(r.topics).flatMap((t) => {
    const id = int(t.id), title = text(t.title, 200);
    if (!id || !title) return [];
    return [{ id, title, slug: text(t.slug, 300), category_id: int(t.category_id), last_posted_at: text(t.last_posted_at, 40), reply_count: int(t.reply_count), has_accepted_answer: t.has_accepted_answer === true }];
  }).slice(0, DEVFORUM_MAX_TOPICS);
  const ids = new Set(topics.map((t) => t.id));
  const seen = new Set<number>();
  const posts = rows(r.posts).flatMap((p) => {
    const topic_id = int(p.topic_id);
    if (!ids.has(topic_id) || seen.has(topic_id)) return []; // first (most relevant) post of each topic
    seen.add(topic_id);
    return [{ topic_id, blurb: text(p.blurb, 240) }];
  });
  const wanted = new Set(topics.map((t) => t.category_id));
  const categories = [...rows(r.categories).flatMap((c) => (int(c.id) && text(c.name, 60) ? [{ id: int(c.id), name: text(c.name, 60) }] : [])), ...cats]
    .filter((c, i, all) => wanted.has(c.id) && all.findIndex((x) => x.id === c.id) === i);
  return { topics, posts, categories };
}
