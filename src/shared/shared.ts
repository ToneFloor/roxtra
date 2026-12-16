// Tab-wide state shared by every Roxtra content bundle on the page.
// All content scripts of one extension in one frame run in the SAME isolated world, so they share `globalThis`.
// Each bundle is its own IIFE with its own copy of module state; anything that must be deduped across bundles
// (API cache, in-flight requests, CSRF token, concurrency slots, session facts, the DOM waiter) lives here instead.
// Page scripts cannot see this object (different world). Whichever bundle runs first creates it; a bundle from a
// different build (VERSION mismatch, e.g. mid-reload) gets its own private copy instead of sharing a foreign shape.

export const SHARED_VERSION = 2; // 2: + thumbCache, thumbQueue, settings

export type Shared = {
  v: number;
  // api.ts
  cache: Map<string, { exp: number; val: unknown }>;
  inflight: Map<string, Promise<unknown>>;
  csrf: { token: string; wait: Promise<void> | null };
  slots: { active: number; waiters: Array<() => void> };
  thumbCache: Map<string, Promise<string | null>>; // api.ts thumb(): by kind, id and size, capped
  thumbQueue: Map<string, Map<number, (u: string | null) => void>>; // api.ts thumb(): pending batches by kind and size
  // settingsCore.ts: one storage read per page, and the one storage.onChanged listener of the tab with its subscribers
  settings: {
    read: Promise<Record<string, boolean | string | number>> | null;
    subs: Set<(s: Record<string, boolean | string | number>) => void>;
    others: Set<(changes: Record<string, { oldValue?: unknown; newValue?: unknown }>) => void>; // other storage.local listeners (onLocalChanged)
    listening: boolean;
  };
  // session.ts: promise-memoised facts about the viewer
  facts: Map<string, Promise<unknown>>;
  // dom.ts waitFor: one observer for all waiters
  waits: { obs: MutationObserver | null; list: Set<{ sel: string; done: (el: Element | null) => void }> };
};

let local: Shared | undefined;

const fresh = (): Shared => ({
  v: SHARED_VERSION, cache: new Map(), inflight: new Map(), csrf: { token: "", wait: null }, slots: { active: 0, waiters: [] },
  thumbCache: new Map(), thumbQueue: new Map(), settings: { read: null, subs: new Set(), others: new Set(), listening: false },
  facts: new Map(), waits: { obs: null, list: new Set() },
});

export function shared(): Shared {
  if (local) return local;
  const g = globalThis as unknown as { __roxtraShared?: Shared };
  const cur = g.__roxtraShared;
  if (cur && cur.v === SHARED_VERSION) return (local = cur);
  if (cur) return (local = fresh()); // foreign version: do not touch it, keep a private copy
  return (local = g.__roxtraShared = fresh());
}
