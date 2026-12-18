// Pure logic for the banned profile's Wearing, Friends and Groups rows (content/bannedPanel.ts draws them).
// No DOM, no network: each row hands in its own loader, so the unit tests can drive paging, late answers and failures.

// ── Row width ───────────────────────────────────────────────────────────────
const MIN_CARD = 128, GAP = 12;
/** Friends' minimum card width: 8 portraits (92px circles) fit the 882px row of a full-width profile card. */
export const FRIEND_CARD = 96;
/** Cards per page for a row this wide: as many `min`px+ cards as fit (Friends: FRIEND_CARD), 2 to 8. */
export const perPage = (width: number, min = MIN_CARD) => Math.max(2, Math.min(8, Math.floor((width + GAP) / (min + GAP)) || 2));
/** The letter shown when a friend or group has no picture: first character of the known name, "" while only the id is known. */
export const initialOf = (name: string) => ([...name.trim()][0] ?? "").toUpperCase();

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

// ── Why a list is missing ───────────────────────────────────────────────────
export type Blocked = "unavailable" | "denied" | "busy" | "error";
/** 400/404: Roblox does not serve this for the account. 401/403: not for this viewer. */
export function blockedKind(e: unknown): Blocked {
  const s = (e as { status?: unknown } | null)?.status;
  return s === 400 || s === 404 ? "unavailable" : s === 401 || s === 403 ? "denied" : s === 429 ? "busy" : "error";
}
const MSG: Record<Blocked, string> = {
  unavailable: "Roblox doesn't share this for this account.",
  denied: "Roblox didn't share this with you.",
  busy: "Roblox is limiting requests. Reload the page in a minute.",
  error: "Couldn't load this. Reload the page to try again.",
};


// ── Friends and groups ──────────────────────────────────────────────────────
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const isId = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;

export type Friend = { id: number; name: string; displayName: string };
/** Friend ids in Roblox's order. Names are often blank here (filled later by id). */
export function friendRows(data: unknown): Friend[] {
  const seen = new Set<number>(); const out: Friend[] = [];
  for (const r of Array.isArray(data) ? data : []) {
    const id = (r as { id?: unknown })?.id;
    if (!isId(id) || seen.has(id)) continue;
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

/** `icon` undefined = not asked yet, "" = none (placeholder). */
export type Group = { id: number; name: string; role: string; icon?: string };
/** groups/roles `data`, in Roblox's order: valid ids only, each once; a missing role stays "" (no role line). */
export function groupRows(data: unknown): Group[] {
  const seen = new Set<number>(); const out: Group[] = [];
  for (const m of Array.isArray(data) ? data : []) {
    const g = (m as { group?: { id?: unknown; name?: unknown } } | null)?.group, id = g?.id;
    if (!isId(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: str(g!.name) || `Group ${id}`, role: str((m as { role?: { name?: unknown } }).role?.name) });
  }
  return out;
}
/** Icon URLs by group id from a thumbnails answer (any order); only Roblox CDN https images. */
export function iconMap(resp: unknown): Map<number, string> {
  const data = (resp as { data?: unknown } | null)?.data;
  const out = new Map<number, string>();
  for (const d of Array.isArray(data) ? data : []) {
    if (isId(d?.targetId) && d.state === "Completed" && typeof d.imageUrl === "string" && /^https:\/\/[\w.-]+\.rbxcdn\.com\//.test(d.imageUrl)) out.set(d.targetId, d.imageUrl);
  }
  return out;
}

/** A row's `decorate`: fills rows by id in fixed blocks of 100 around the visible page, each id asked once (a failed lookup keeps
 *  the fallback). Every view waits on the lookups holding its own unfilled rows, even ones an older view started, so it repaints. */
export function filler<T extends { id: number }>(missing: (r: T) => boolean, lookup: (ids: number[], rows: T[]) => Promise<unknown>) {
  const pending = new Map<number, Promise<unknown>>();
  return async (rows: unknown[], first: number, n: number): Promise<boolean> => {
    const list = rows as T[];
    for (let b = Math.floor(first / 100) * 100; b < Math.min(first + n, list.length); b += 100) {
      const ids = list.slice(b, b + 100).filter((r) => missing(r) && !pending.has(r.id)).map((r) => r.id);
      if (!ids.length) continue;
      const p = lookup(ids, list);
      for (const id of ids) pending.set(id, p);
    }
    const waits = new Set(list.slice(first, first + n).filter(missing).map((r) => pending.get(r.id)));
    waits.delete(undefined);
    if (!waits.size) return false;
    await Promise.allSettled(waits);
    return true;
  };
}
/** Friends: names by id (152 friends = at most 2 lookups, however the user pages). */
export const nameFiller = (lookup: (ids: number[]) => Promise<unknown>) =>
  filler<Friend>((f) => !f.name, (ids, list) => lookup(ids).then((data) => mergeNames(list, data)));
/** Groups: icons by id; ids Roblox didn't answer get "" so they are never asked again. */
export const iconFiller = (lookup: (ids: number[]) => Promise<unknown>) =>
  filler<Group>((g) => g.icon === undefined, async (ids, list) => {
    const got = iconMap(await lookup(ids).catch(() => null)), asked = new Set(ids);
    for (const g of list) if (asked.has(g.id)) g.icon = got.get(g.id) ?? "";
  });

export const LOADING = "Loading…";

// ── One row: paging, filters, lazy load ─────────────────────────────────────
export type Filter = { id: string; label: string; count?: number };
export type RowDef = {
  filters?: Filter[];
  /** Called once per filter, on its first view. */
  open: (filter: string) => Feed<unknown>;
  empty: string;
  msgs?: Partial<Record<Blocked, string>>;
  /** A better message for a blocked list (friends: the public count). null keeps the default. */
  explain?: (kind: Blocked) => Promise<string | null>;
  /** Extra data for the visible rows (names, prices, icons). Resolves true when a redraw is needed. */
  decorate?: (rows: unknown[], first: number, n: number, filter: string) => Promise<boolean>;
};
/** `count`: the whole list's size once fully loaded and not empty (never a guessed zero). */
export type View = PageInfo & { filter: string; items: unknown[]; msg: string | null; count: number | null };

export function createRow(def: RowDef, render: (v: View) => void) {
  const feeds = new Map<string, Feed<unknown>>();
  const fails = new Map<string, string>();
  let filter = def.filters?.[0]?.id ?? "", first = 0, n = 6, seq = 0;

  const draw = (feed: Feed<unknown> | null, msg: string | null) => render({
    filter, msg, items: feed && !msg ? feed.rows.slice(first, first + n) : [],
    count: feed && !msg && feed.done ? feed.rows.length : null,
    ...(feed && !msg ? pageState(first, n, feed.rows.length, feed.done) : { label: "", prev: false, next: false }),
  });

  async function show(): Promise<void> {
    const my = ++seq, now = () => my === seq, key = filter;
    const failed = fails.get(key);
    if (failed) return draw(null, failed);
    let feed = feeds.get(key);
    if (!feed) feeds.set(key, (feed = def.open(filter)));
    if (feed.rows.length < first + n && !feed.done) draw(feed.rows.length > first ? feed : null, feed.rows.length > first ? null : LOADING);
    try {
      await feed.fill(first + n + 1); // one extra row tells "next" whether more exists
    } catch (e) {
      if (feed.rows.length > first) feed.next = null; // a later page failed: keep what loaded, stop paging
      else {
        const kind = blockedKind(e);
        const text = (await def.explain?.(kind).catch(() => null)) ?? def.msgs?.[kind] ?? MSG[kind];
        fails.set(key, text); // never retried on its own: the page says to reload
        if (now()) draw(null, text);
        return;
      }
    }
    if (!now()) return; // the user moved on while this loaded
    if (first >= feed.rows.length && feed.rows.length) first = Math.floor((feed.rows.length - 1) / n) * n;
    draw(feed, feed.rows.length ? null : def.empty);
    if (def.decorate && feed.rows.length && (await def.decorate(feed.rows, first, n, filter).catch(() => false)) && now()) draw(feed, null);
  }

  return {
    get first() { return first; },
    show,
    filter(id: string) { if (id === filter) return Promise.resolve(); filter = id; first = 0; return show(); },
    page(dir: -1 | 1) {
      const feed = feeds.get(filter);
      if (!feed || !pageState(first, n, feed.rows.length, feed.done)[dir < 0 ? "prev" : "next"]) return Promise.resolve();
      first = Math.max(0, first + dir * n);
      return show();
    },
    /** New row width: keep the first visible card on screen. Before the first show() it only sets the size (no load). */
    resize(perRow: number) { if (perRow === n) return Promise.resolve(); n = perRow; first = Math.floor(first / n) * n; return seq ? show() : Promise.resolve(); },
  };
}
