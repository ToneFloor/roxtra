// Page-load cache for rbx(): successful GETs with a long ttl are mirrored into sessionStorage, so a reload or the next page of the
// same tab reads them back instead of asking Roblox again. Every entry is keyed by the SIGNED-IN VIEWER ID (`rx.c.<viewerId>.<url>`):
// after an account switch in the same tab the other account's answers are never read. The CSRF token is kept the same way.
// Capped at MAX_ENTRIES entries / MAX_BYTES characters, oldest out. A tiny index (`rx.c.idx`) tracks order and size, so no scan is needed.

// 5 minutes: shorter-lived answers (friends 60 s, requests, trades, transactions) are things the owner changes and expects to see on the next page.
export const MIN_TTL = 300_000;
export const MAX_ENTRIES = 200;
export const MAX_BYTES = 1_000_000;
const MAX_ONE = 100_000; // one answer bigger than this is not worth mirroring
const P = "rx.c.";
const IDX = P + "idx";
const CSRF = "rx.csrf.";

type Idx = [key: string, bytes: number][]; // oldest first

/** The signed-in user's id from the page's own `<meta name="user-data">`; null when logged out, or when there is no page (worker, tests). */
export function metaUid(): number | null {
  try {
    const n = Number((globalThis.document?.querySelector('meta[name="user-data"]') as HTMLElement | null)?.dataset.userid);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  } catch { return null; }
}

const store = (): Storage | null => { try { return globalThis.sessionStorage ?? null; } catch { return null; } };
const readIdx = (s: Storage): Idx => {
  try {
    const v = JSON.parse(s.getItem(IDX) ?? "[]");
    // The site can write sessionStorage too. Only evict our own response keys.
    return Array.isArray(v) ? v.filter(x => Array.isArray(x) && typeof x[0] === "string" &&
      /^rx\.c\.\d+\./.test(x[0]) && Number.isSafeInteger(x[1]) && x[1] > 0 && x[1] <= MAX_ONE) : [];
  } catch { return []; }
};

/** True when this page was loaded by a reload (F5): the owner expects fresh answers then, so the mirror is not read (it is still written). */
export function isReload(): boolean {
  try { return (globalThis.performance?.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "reload"; } catch { return false; }
}

export const cacheKey = (viewer: number, url: string) => `${P}${viewer}.${url}`;

/** A stored answer for this viewer and URL that has not expired; undefined otherwise. */
export function persistGet(viewer: number, url: string): { exp: number; val: unknown } | undefined {
  const s = store(); if (!s || isReload()) return undefined;
  const k = cacheKey(viewer, url);
  try {
    const raw = s.getItem(k); if (raw === null) return undefined;
    const e = JSON.parse(raw) as { e: number; v: unknown };
    if (typeof e.e === "number" && e.e > Date.now()) return { exp: e.e, val: e.v };
    s.removeItem(k); // expired or corrupt
    s.setItem(IDX, JSON.stringify(readIdx(s).filter((x) => x[0] !== k)));
  } catch { /* storage blocked or corrupt entry */ }
  return undefined;
}

/** Store an answer, then drop the oldest entries until both caps hold. */
export function persistSet(viewer: number, url: string, exp: number, val: unknown): void {
  const s = store(); if (!s) return;
  const k = cacheKey(viewer, url);
  try {
    const raw = JSON.stringify({ e: exp, v: val });
    const bytes = k.length + raw.length;
    if (bytes > MAX_ONE) return;
    const idx = readIdx(s).filter((x) => x[0] !== k);
    let total = bytes; for (const x of idx) total += x[1];
    while (idx.length && (idx.length + 1 > MAX_ENTRIES || total > MAX_BYTES)) { const [ok, ob] = idx.shift()!; total -= ob; s.removeItem(ok); }
    idx.push([k, bytes]);
    s.setItem(k, raw);
    s.setItem(IDX, JSON.stringify(idx));
  } catch { // quota: drop everything of ours and move on, the cache is only a shortcut
    try { for (const [ok] of readIdx(s)) s.removeItem(ok); s.removeItem(IDX); } catch { /* storage blocked */ }
  }
}

export function csrfLoad(viewer: number): string {
  try { return store()?.getItem(CSRF + viewer) ?? ""; } catch { return ""; }
}
export function csrfSave(viewer: number, token: string): void {
  try { store()?.setItem(CSRF + viewer, token); } catch { /* storage blocked */ }
}
