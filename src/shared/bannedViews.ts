// Pure logic for the banned profile's Wearing / Outfits / Inventory / Friends row (content/bannedPanel.ts draws it).
// No DOM, no network: each tab hands in its own loader, so the unit tests can drive paging, late answers and failures.

// ── Row width ───────────────────────────────────────────────────────────────
const MIN_CARD = 128, GAP = 12;
/** Cards per page for a row this wide: as many 128px+ cards as fit, 2 to 8. */
export const perPage = (width: number) => Math.max(2, Math.min(8, Math.floor((width + GAP) / (MIN_CARD + GAP)) || 2));

// ── A list that loads page by page ──────────────────────────────────────────
export type Chunk<T> = { rows: T[]; next: string | null };
export class Feed<T> {
  rows: T[] = [];
  /** "" before the first load, the cursor for the next load, null once the source has no more. */
  next: string | null = "";
  private busy: Promise<void> | null = null;
  constructor(private load: (cursor: string) => Promise<Chunk<T>>) {}
  static of<T>(rows: T[]): Feed<T> { const f = new Feed<T>(async () => ({ rows: [], next: null })); f.rows = rows; f.next = null; return f; }
  get done() { return this.next === null; }
  /** Loads until `need` rows exist or the source ends. A failure keeps the rows already loaded. */
  async fill(need: number): Promise<void> {
    while (this.rows.length < need && this.next !== null) {
      const cursor = this.next;
      this.busy ??= this.load(cursor).then((c) => {
        this.rows.push(...c.rows);
        this.next = c.next && c.next !== cursor ? c.next : null; // a repeated cursor would loop forever
      }).finally(() => { this.busy = null; });
      await this.busy;
    }
  }
}

// ── Paging ──────────────────────────────────────────────────────────────────
export type PageInfo = { label: string; prev: boolean; next: boolean };
export function pageState(first: number, n: number, loaded: number, done: boolean): PageInfo {
  const to = Math.min(first + n, loaded);
  return { label: loaded ? `${first + 1}–${to} of ${loaded}${done ? "" : "+"}` : "", prev: first > 0, next: to < loaded || (!done && loaded > 0) };
}

/** Tab-list keys (WAI-ARIA tabs): the index to move to, or -1 for keys we leave alone. */
export function tabKey(key: string, i: number, n: number): number {
  if (key === "ArrowRight") return (i + 1) % n;
  if (key === "ArrowLeft") return (i - 1 + n) % n;
  if (key === "Home") return 0;
  if (key === "End") return n - 1;
  return -1;
}

// ── Why a list is missing ───────────────────────────────────────────────────
export type Blocked = "unavailable" | "denied" | "private" | "busy" | "error";
/** 400/404: Roblox does not serve this for the account. 401/403: not for this viewer. `kind` is our own throw (inventory gate). */
export function blockedKind(e: unknown): Blocked {
  const x = e as { status?: unknown; kind?: unknown } | null;
  if (x?.kind === "private") return "private";
  const s = x?.status;
  return s === 400 || s === 404 ? "unavailable" : s === 401 || s === 403 ? "denied" : s === 429 ? "busy" : "error";
}
const MSG: Record<Blocked, string> = {
  unavailable: "Roblox doesn't share this for this account.",
  denied: "Roblox didn't share this with you.",
  private: "This is private.",
  busy: "Roblox is limiting requests. Open this tab again in a minute.",
  error: "Couldn't load this. Open this tab again to retry.",
};

// ── Friends ─────────────────────────────────────────────────────────────────
export type Friend = { id: number; name: string; displayName: string };
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
/** Friend ids in Roblox's order. Names are often blank here (filled later by id). */
export function friendRows(data: unknown): Friend[] {
  const seen = new Set<number>(); const out: Friend[] = [];
  for (const r of Array.isArray(data) ? data : []) {
    const id = (r as { id?: unknown })?.id;
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: str(r.name), displayName: str(r.displayName) });
  }
  return out;
}
/** Fill names by id (the answer may come in any order or miss ids). Returns how many rows changed. */
export function mergeNames(rows: Friend[], data: unknown): number {
  const by = new Map<number, Friend>(friendRows(data).map((u) => [u.id, u]));
  let n = 0;
  for (const r of rows) {
    const u = by.get(r.id);
    if (u?.name) { r.name = u.name; r.displayName = u.displayName || r.displayName; n++; }
  }
  return n;
}

/** Friends tab `decorate`: names by id for the blocks holding the visible page, each id asked once (a failed lookup keeps the id label).
 *  Every view waits on the lookups that hold its own nameless rows, even ones an older view started, so it repaints. */
export function nameFiller(lookup: (ids: number[]) => Promise<unknown>) {
  const pending = new Map<number, Promise<unknown>>();
  return async (rows: unknown[], first: number, n: number): Promise<boolean> => {
    const list = rows as Friend[];
    // fixed blocks of 100 (the lookup's limit): 152 friends = at most 2 lookups, however the user pages
    for (let b = Math.floor(first / 100) * 100; b < Math.min(first + n, list.length); b += 100) {
      const ids = list.slice(b, b + 100).filter((f) => !f.name && !pending.has(f.id)).map((f) => f.id);
      if (!ids.length) continue;
      const p = lookup(ids).then((data) => mergeNames(list, data)); // merged by id, so blocks may finish in any order
      for (const id of ids) pending.set(id, p);
    }
    const waits = new Set(list.slice(first, first + n).filter((f) => !f.name).map((f) => pending.get(f.id)));
    waits.delete(undefined);
    if (!waits.size) return false;
    await Promise.allSettled(waits);
    return true;
  };
}

export const LOADING = "Loading…";

// ── The tab controller ──────────────────────────────────────────────────────
export type Filter = { id: string; label: string; count?: number; group?: string };
export type TabDef = {
  id: string; label: string;
  filters?: Filter[]; select?: boolean;
  /** Called once per filter, on first view (lazy). */
  open: (filter: string) => Feed<unknown>;
  empty: string;
  msgs?: Partial<Record<Blocked, string>>;
  /** A better message for a blocked list (friends: the public count). null keeps the default. */
  explain?: (kind: Blocked) => Promise<string | null>;
  /** Extra data for the visible rows (names, prices). Resolves true when a redraw is needed. */
  decorate?: (rows: unknown[], first: number, n: number, filter: string) => Promise<boolean>;
};
export type View = PageInfo & { tab: string; filter: string; items: unknown[]; msg: string | null };

export function createPanel(tabs: TabDef[], render: (v: View) => void) {
  const feeds = new Map<string, Feed<unknown>>();
  const fails = new Map<string, string>();
  let tab = tabs[0], filter = tab.filters?.[0]?.id ?? "", first = 0, n = 6, seq = 0;

  const draw = (feed: Feed<unknown> | null, msg: string | null) => render({
    tab: tab.id, filter, msg, items: feed && !msg ? feed.rows.slice(first, first + n) : [],
    ...(feed && !msg ? pageState(first, n, feed.rows.length, feed.done) : { label: "", prev: false, next: false }),
  });

  async function show(): Promise<void> {
    const my = ++seq, now = () => my === seq, key = tab.id + "\n" + filter, t = tab;
    const failed = fails.get(key);
    if (failed) return draw(null, failed);
    let feed = feeds.get(key);
    if (!feed) feeds.set(key, (feed = t.open(filter)));
    if (feed.rows.length < first + n && !feed.done) draw(feed.rows.length > first ? feed : null, feed.rows.length > first ? null : LOADING);
    try {
      await feed.fill(first + n + 1); // one extra row tells "next" whether more exists
    } catch (e) {
      if (feed.rows.length > first) feed.next = null; // a later page failed: keep what loaded, stop paging
      else {
        const kind = blockedKind(e);
        const text = (await t.explain?.(kind).catch(() => null)) ?? t.msgs?.[kind] ?? MSG[kind];
        if (kind === "busy" || kind === "error") feeds.delete(key); // reopening the tab retries; nothing retries on its own
        else fails.set(key, text);
        if (now()) draw(null, text);
        return;
      }
    }
    if (!now()) return; // the user moved on while this loaded
    if (first >= feed.rows.length && feed.rows.length) first = Math.floor((feed.rows.length - 1) / n) * n;
    draw(feed, feed.rows.length ? null : t.empty);
    if (t.decorate && feed.rows.length && (await t.decorate(feed.rows, first, n, filter).catch(() => false)) && now()) draw(feed, null);
  }

  return {
    get tab() { return tab.id; },
    get first() { return first; },
    show,
    select(id: string) {
      const next = tabs.find((x) => x.id === id);
      if (!next || next === tab) return Promise.resolve();
      tab = next; filter = tab.filters?.[0]?.id ?? ""; first = 0;
      return show();
    },
    filter(id: string) { if (id === filter) return Promise.resolve(); filter = id; first = 0; return show(); },
    page(dir: -1 | 1) {
      const feed = feeds.get(tab.id + "\n" + filter);
      if (!feed || !pageState(first, n, feed.rows.length, feed.done)[dir < 0 ? "prev" : "next"]) return Promise.resolve();
      first = Math.max(0, first + dir * n);
      return show();
    },
    /** New row width: keep the first visible card on screen. */
    resize(perRow: number) { if (perRow === n) return Promise.resolve(); n = perRow; first = Math.floor(first / n) * n; return show(); },
  };
}
