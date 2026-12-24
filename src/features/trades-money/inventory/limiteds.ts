// Everything a person's Limiteds list needs: the copies (100 a page, 1,000 at most), whether Roblox gave them all, and the 10 minute copy in
// this tab. Reads only. A list that stopped because of an error is never kept, and never called complete.
import { statusOf, isAbort, read, viewer, type Life } from "../net";
import { outdated, pages } from "../../../core/net";
import { canViewUrl, collectiblesUrl } from "./categories";
import { parseCollectibles, slim, unslim, type Collectible, type SlimRow } from "./values";

/** private: Roblox does not share this inventory. complete: Roblox said there are no more. */
export type Limiteds = { rows: Collectible[]; complete: boolean; private: boolean; at: number };
export const MOST = 10;
const TTL = 600_000, KEY = "rx.lim.", USERS = 5;

// `by`: who was looking. Somebody else may not be allowed to see it. Roblox's scripts can edit this copy: it is only ever shown, and a row that isn't one throws the copy away.
const okRow = (r: unknown): r is SlimRow => Array.isArray(r) && Number.isSafeInteger(r[0]) && r[0] > 0 && typeof r[4] === "string" && [1, 2, 3, 5].every((i) => r[i] === null || (typeof r[i] === "number" && r[i] >= 0));
type Kept = { by: number | null; at: number; rows: SlimRow[]; complete: boolean; private: boolean };
function kept(key: string): Kept | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(key) ?? "null") as Kept | null, age = Date.now() - (v?.at ?? 0);
    return v && v.by === viewer() && age >= 0 && age < TTL && Array.isArray(v.rows) && v.rows.length <= MOST * 100 && v.rows.every(okRow) ? v : null;
  } catch { return null; }
}
function keep(uid: number, l: Limiteds): void {
  try {
    const old = Object.keys(sessionStorage).filter((k) => k.startsWith(KEY) && k !== KEY + uid).map((k) => [kept(k)?.at ?? 0, k] as const).sort((a, b) => b[0] - a[0]);
    old.forEach(([at, k], i) => { if (!at || i >= USERS - 1) sessionStorage.removeItem(k); });
    sessionStorage.setItem(KEY + uid, JSON.stringify({ by: viewer(), at: l.at, rows: l.rows.map(slim), complete: l.complete, private: l.private }));
  } catch { /* storage full or blocked: read again next time */ }
}

/** `ask`: first ask whether the inventory is private (about one call a minute). `onPage`: how many so far. Rejects when Roblox gave nothing at all. */
export async function limiteds(life: Life, uid: number, o: { ask?: boolean; onPage?(count: number): void } = {}): Promise<Limiteds> {
  const old = kept(KEY + uid);
  if (old && !outdated(old.at)) return { rows: old.rows.map(unslim), complete: old.complete, private: old.private, at: old.at };
  const hidden = (): Limiteds => { const l = { rows: [], complete: true, private: true, at: Date.now() }; keep(uid, l); return l; };
  if (o.ask && await canView(life, uid) === false) return hidden();
  let n = 0;
  const r = await pages<Collectible>(life, (c) => collectiblesUrl(uid, c || null), { max: MOST, maxAge: 60_000, private: true, onPage: (p) => o.onPage?.(n += p.length),
    parse: (v) => { const p = parseCollectibles(v); if (!p) throw new Error("Not a list of Limiteds"); return { items: p.rows, next: p.next }; } });
  if (r.error && statusOf(r.error) === 403) return hidden();
  if (r.error && !r.items.length) throw r.error;
  const l = { rows: r.items, complete: r.complete, private: false, at: Date.now() };
  if (!r.error) keep(uid, l);
  return l;
}
/** null: Roblox did not say. Not `private`: then a signed-out visitor shares nothing, and the profile asks the same twice. The copy lives as long as the page. */
export const canView = (life: Life, uid: number): Promise<boolean | null> => read(life, canViewUrl(uid), { maxAge: 300_000, retry: false,
  parse: (v) => { const c = (v as { canView?: unknown } | null)?.canView; return typeof c === "boolean" ? c : null; } }).catch((e: unknown) => { if (isAbort(e)) throw e; return null; });
