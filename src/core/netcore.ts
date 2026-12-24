// Every request ROXTRA makes. One implementation for pages (net.ts) and the worker (worker/net.ts); they differ only in `Env`.
//   read():  changes nothing. Shared, cached, retried, cancelled with its view.
//   write(): changes the account. Sent once, for one account, and always ends as done, refused or unknown.
export type Env = {
  /** The signed-in user the page shows; null when it does not say. */
  shown(): number | null;
  token: { get(): Promise<string> | string; set(t: string): void };
  /** Resolves when the tab is visible. */
  awake(signal: AbortSignal): Promise<void>;
  /** What it sends goes through another one of these (the worker's), which asks again after a silence by itself. */
  relayed?: true;
  /** Answers that survive to the next page of this tab. */
  kept?: { get(key: string): { at: number; value: unknown } | null; set(key: string, at: number, value: unknown): void };
};
/** Anything that can end: a feature's ctx, or { signal }. */
export type Life = { readonly signal: AbortSignal };

export class ApiError extends Error {
  /** `status` 0: no answer. `retryAfter`: seconds Roblox asked for, or null when it did not say. */
  constructor(readonly status: number, message: string, readonly retryAfter: number | null = null, readonly body?: unknown) { super(message); this.name = "ApiError"; }
}

export type ReadOptions<T> = {
  /** Check and shape the answer. Throw when it makes no sense. */
  parse(answer: unknown): T;
  /** Accept an answer up to this old, ms. Default 2 minutes. 0: ask again, but share a request that is already running. */
  maxAge?: number;
  /** Share nothing, cache nothing, and past the browser's own cache: for a price or a balance you are about to act on. */
  fresh?: boolean;
  /** A lookup by POST. Never for something that changes data: use write(). */
  body?: unknown;
  headers?: Readonly<Record<string, string>>;
  /** About the viewer: cached for this account and this page only. In the worker, which has no page: your own key for the login, or no cache. */
  private?: boolean | string;
  /** Public answer, also kept for the next page of this tab. Roblox's scripts can edit that copy: never decide money on it. */
  keep?: boolean;
  /** false: fail at once on 429 instead of waiting, and ask only one more time when Roblox gives no answer. */
  retry?: boolean;
  /** Leave at least this many ms between two requests to this endpoint, whoever asks. */
  gap?: number;
  /** Also in a hidden tab. Only for something the user started and can see running. */
  hidden?: boolean;
};
export type WriteOptions<T> = {
  /** The account the user saw when they confirmed. */
  as: number;
  method?: "POST" | "PATCH" | "PUT" | "DELETE";
  /** Sent as JSON; FormData, Blob and URLSearchParams as they are. */
  body?: unknown;
  headers?: Readonly<Record<string, string>>;
  gap?: number;
  /** ms, default 15 s. An upload needs more. */
  timeout?: number;
  /** Not sent once the clock (Date.now()) is past this. A timer may still sleep when a tab that stood still wakes up. */
  until?: number;
  /** Reads the answer. Throwing means the answer can't be trusted: the outcome is unknown. */
  parse?(answer: unknown): T;
};
/** done: Roblox said yes. refused: nothing happened, so trying again is safe. unknown: it may have happened. Look before you offer it again.
 *  why: cancelled (the view closed first), account (someone else is signed in), unchecked (could not ask who is), rate, challenge (Roblox wants a
 *  security check), answer (Roblox said no; see status and body). */
export type Outcome<T> =
  | { readonly state: "done"; readonly value: T }
  | { readonly state: "refused"; readonly why: "cancelled" | "account" | "unchecked" | "rate" | "challenge" | "answer"; readonly status: number; readonly retryAfter: number | null; readonly body?: unknown }
  | { readonly state: "unknown"; readonly status: number; readonly body?: unknown };

const MAX_AT_ONCE = 4, TIMEOUT = 15_000, SILENT = 6000, CACHE = 500, LONGEST_WAIT = 120_000, AGAIN = [600, 2500]; // ms before a read without a usable answer is sent again
const aborted = () => new DOMException("Stopped", "AbortError");
export const isRoblox = (url: string): boolean => { try { const u = new URL(url); return u.protocol === "https:" && !u.username && !u.password && (u.hostname === "roblox.com" || u.hostname.endsWith(".roblox.com")); } catch { return false; } };
/** Same limits, same wait: the path with its ids taken out. */
const endpoint = (url: string): string => { const u = new URL(url); return u.host + u.pathname.replace(/\/[^/]*\d[^/]*/g, (s) => /^\/v\d+$/.test(s) ? s : "/#"); };

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((ok, no) => {
    if (signal.aborted) return no(aborted());
    const stop = () => { clearTimeout(t); no(aborted()); }, t = setTimeout(() => { signal.removeEventListener("abort", stop); ok(); }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}
/** `p`, unless `signal` ends first. */
function until<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((ok, no) => {
    if (signal.aborted) return no(aborted());
    const stop = () => no(aborted());
    signal.addEventListener("abort", stop, { once: true });
    p.then(ok, no).finally(() => signal.removeEventListener("abort", stop));
  });
}

type Sent = { method: string; headers: Readonly<Record<string, string>> } & { [K in "gap" | "timeout" | "until"]?: number | undefined } & { body?: BodyInit | undefined; fresh?: boolean | undefined };
type Answer = { status: number; ok: boolean; text: string; headers: Headers; retryAfter: number | null; newToken: boolean; challenge: boolean };
const isRaw = (b: unknown): b is BodyInit => b instanceof FormData || b instanceof Blob || b instanceof URLSearchParams;
/** The JSON in an answer; {} when it is empty. A good answer that is not JSON throws. */
function json(a: Answer): unknown { try { return a.text.trim() ? JSON.parse(a.text) : {}; } catch { if (a.ok) throw new ApiError(0, "Roblox's answer is not readable"); return undefined; } }

type Refused = Extract<Outcome<never>, { state: "refused" }>;

/** `awake` of a page: when the tab is on the screen. */
export const onScreen = (signal: AbortSignal): Promise<void> => new Promise((ok, no) => {
  if (signal.aborted) return no(new DOMException("Stopped", "AbortError"));
  if (!document.hidden) return ok();
  const done = new AbortController();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { done.abort(); ok(); } }, { signal: done.signal });
  signal.addEventListener("abort", () => { done.abort(); no(new DOMException("Stopped", "AbortError")); }, { signal: done.signal });
});

export function createNet(env: Env) {
  const cache = new Map<string, { at: number; value: unknown }>();
  const running = new Map<string, { answer: Promise<unknown>; stop: AbortController; users: number }>();
  const next = new Map<string, { at: number; limited: boolean; said: boolean }>(); // endpoint -> not before `at`; `limited`: after a 429; `said`: Roblox named that time
  let active = 0, handshake: Promise<void> | null = null;
  const line: (() => void)[] = [];

  async function slot(signal: AbortSignal): Promise<() => void> {
    while (active >= MAX_AT_ONCE) {
      let mine!: () => void;
      const turn = new Promise<void>((r) => { line.push(mine = r); });
      try { await until(turn, signal); } catch (e) { const i = line.indexOf(mine); if (i >= 0) line.splice(i, 1); else line.shift()?.(); throw e; }
    }
    active++;
    return () => { active--; line.shift()?.(); };
  }

  /** One request on the wire. Rejects only when there was no usable answer. */
  async function once(url: string, s: Sent, signal: AbortSignal): Promise<Answer> {
    const ours = isRoblox(url), headers: Record<string, string> = { ...s.headers };
    if (typeof s.body === "string") headers["content-type"] ??= "application/json";
    const token = ours && s.method !== "GET" ? await env.token.get() : "";
    if (token) headers["x-csrf-token"] = token;
    // cookies and the token only ever go to Roblox
    let res: Response, text: string;
    try {
      res = await fetch(url, { method: s.method, headers, credentials: ours ? "include" : "omit", cache: s.fresh ? "no-store" : "default", signal: AbortSignal.any([signal, AbortSignal.timeout(s.timeout ?? TIMEOUT)]), body: s.body ?? null });
      text = await res.text();
    } catch (e) { throw signal.aborted ? aborted() : new ApiError(0, `No answer from ${endpoint(url)}`, null, (e as Error).name); }
    const given = ours ? res.headers.get("x-csrf-token") : null, challenge = res.headers.has("rblx-challenge-id"), wait = Number(res.headers.get("retry-after") ?? res.headers.get("x-ratelimit-reset") ?? NaN);
    if (given) env.token.set(given);
    // Roblox refused the old token before it looked at the request, and gave a new one. A security check (challenge) is not that.
    return { status: res.status, ok: res.ok, text, headers: res.headers, retryAfter: wait > 0 ? wait : null, newToken: res.status === 403 && !!given && given !== token && !challenge, challenge };
  }

  /** The same for a read. Roblox sometimes leaves a request without any answer, on several servers at once, and answers the same one at once when it is
   *  asked again (seen on a PC, December 2026). So after 6 s of silence it goes out a second time, and whichever answer comes first counts. */
  async function patient(url: string, s: Sent, signal: AbortSignal): Promise<Answer> {
    if (env.relayed) return once(url, s, signal);
    const end = new AbortController(), both = AbortSignal.any([signal, end.signal]);
    try { return await Promise.race([once(url, s, both), sleep(SILENT, both).then(() => once(url, s, both))]); } finally { end.abort(); }
  }

  /** Send when the endpoint may be asked and a slot is free. Both are looked at again right before the send: a limit may have come while this
   *  one stood in line. `signal` ends the waiting, `wire` the request itself. `check` runs last, in the slot: it throws to stop the send. */
  async function turn(send: typeof once, url: string, s: Sent, signal: AbortSignal, retry: boolean, wire = signal, check?: () => Promise<void>, sending?: () => void): Promise<Answer> {
    const place = endpoint(url), early = () => (next.get(place)?.at ?? 0) - Date.now();
    // the first request without a token fetches one for everybody
    const needs = isRoblox(url) && s.method !== "GET" && !await env.token.get();
    if (needs && handshake) await until(handshake, signal);
    let shake: (() => void) | undefined;
    if (needs && !handshake) handshake = new Promise((r) => { shake = () => { handshake = null; r(); }; });
    try {
      for (;;) {
        for (let ms = early(); ms > 0; ms = early()) {
          const n = next.get(place)!;
          if (n.limited && !retry || ms > LONGEST_WAIT) throw new ApiError(429, `Rate limited: ${place}`, n.said ? Math.ceil(ms / 1000) : null);
          await sleep(ms, signal);
        }
        const free = await slot(signal);
        try {
          if (early() > 0) continue;
          if (check) { await check(); if (early() > 0) continue; }
          if (signal.aborted) throw aborted();
          if (s.gap) next.set(place, { at: Date.now() + s.gap, limited: false, said: false });
          sending?.();
          const a = await send(url, s, wire), at = Date.now() + (a.retryAfter !== null ? a.retryAfter * 1000 : 2000);
          if (a.status === 429 && at > (next.get(place)?.at ?? 0)) next.set(place, { at, limited: true, said: a.retryAfter !== null });
          return a;
        } finally { free(); }
      }
    } finally { shake?.(); }
  }

  async function ask(url: string, s: Sent, o: ReadOptions<unknown>, signal: AbortSignal): Promise<unknown> {
    for (let i = 0, lost = 0, renewed = false; ; i++) {
      if (!o.hidden) await env.awake(signal);
      const a = await turn(patient, url, s, signal, o.retry !== false).catch((e) => { if (e instanceof ApiError && !e.status && e.body !== "TimeoutError") return e; throw e; }); // 15 s of silence: long enough for the person who waits
      // No answer, or a fault on Roblox's side: mostly gone a moment later. Features ask once, so without this their part is missing until a reload.
      if (!a.status || a.status >= 500) { const ms = AGAIN[lost++]; if (ms && (o.retry !== false || lost === 1)) { await sleep(ms, signal); continue; } }
      if (a instanceof ApiError) throw a;
      if (a.ok) return json(a);
      if (!renewed && a.newToken) { renewed = true; continue; }
      if (a.status === 429 && o.retry !== false && i < 3) { if (a.retryAfter === null) await sleep(1000 * 2 ** i, signal); continue; }
      throw new ApiError(a.status, `${a.status} from ${endpoint(url)}`, a.retryAfter, json(a));
    }
  }

  async function read<T>(life: Life, url: string, o: ReadOptions<T>): Promise<T> {
    const { signal } = life, body = o.body === undefined ? undefined : JSON.stringify(o.body);
    if (!isRoblox(url) && body !== undefined) throw new ApiError(0, "Only Roblox gets a request with a body");
    const s: Sent = { method: body === undefined ? "GET" : "POST", headers: o.headers ?? {}, body, gap: o.gap, fresh: o.fresh };
    if (signal.aborted) throw aborted();
    const me = env.shown(), owner = typeof o.private === "string" ? o.private : o.private ? me : "";
    if (o.fresh || owner === null) return o.parse(await ask(url, s, o as ReadOptions<unknown>, signal));
    const key = `${owner} ${s.method} ${url} ${body ?? ""} ${o.headers ? JSON.stringify(o.headers) : ""}`, maxAge = o.maxAge ?? 120_000, now = Date.now();
    const keep = o.keep && !o.private && env.kept;
    const old = cache.get(key) ?? (keep ? keep.get(key) : null);
    /** An answer in the wrong shape is not kept: "Try again" asks Roblox again. */
    const shaped = (v: unknown): T => { try { return o.parse(v); } catch (e) { cache.delete(key); if (keep) keep.set(key, 0, null); throw e; } };
    if (old && old.at <= now && now - old.at < maxAge) return shaped(old.value);
    let r = running.get(key);
    if (!r) {
      const stop = new AbortController();
      const mine = r = { stop, users: 0, answer: ask(url, s, o as ReadOptions<unknown>, stop.signal).then((value) => {
        if (o.private === true && env.shown() !== me) throw new ApiError(401, "Account changed");
        const at = Date.now();
        cache.delete(key); cache.set(key, { at, value });
        if (cache.size > CACHE) cache.delete(cache.keys().next().value!);
        if (keep) keep.set(key, at, value);
        return value;
      }).finally(() => { if (running.get(key) === mine) running.delete(key); }) };
      r.answer.catch(() => {}); // everyone may have left
      running.set(key, r);
    }
    const mine = r;
    mine.users++;
    try { return shaped(await until(mine.answer, signal)); } finally {
      if (--mine.users === 0) { mine.stop.abort(); if (running.get(key) === mine) running.delete(key); } // nobody waits any more; harmless when it is done
    }
  }

  const WHO = "https://users.roblox.com/v1/users/authenticated";
  const id = (v: unknown): number => { const n = (v as { id?: unknown } | null)?.id; if (typeof n !== "number" || !Number.isSafeInteger(n) || n <= 0) throw new ApiError(0, "No user id"); return n; };
  /** Who Roblox says is signed in right now. null: nobody. undefined: it could not be checked, so say that and not "you switched accounts". */
  const freshViewer = (life: Life, retry = false): Promise<number | null | undefined> => read(life, WHO, { parse: id, fresh: true, retry, hidden: true }).catch((e) => { if ((e as Error).name === "AbortError") throw e; return (e as ApiError).status === 401 ? null : undefined; });

  async function write<T = unknown>(life: Life, url: string, o: WriteOptions<T>): Promise<Outcome<T>> {
    const a = await guarded(life, url, { method: o.method ?? "POST", headers: o.headers ?? {}, body: o.body === undefined || isRaw(o.body) ? o.body : JSON.stringify(o.body), gap: o.gap, timeout: o.timeout, until: o.until }, o.as);
    if ("state" in a) return a;
    let body: unknown;
    try { body = json(a); if (a.ok) return { state: "done", value: o.parse ? o.parse(body) : body as T }; } catch { return { state: "unknown", status: a.status }; }
    if (a.challenge) return refused("challenge", a.status, null, body);
    if (a.status === 429) return refused("rate", 429, a.retryAfter, body);
    return a.status === 408 || a.status >= 500 ? { state: "unknown", status: a.status, body } : refused("answer", a.status, null, body);
  }
  const refused = (why: Refused["why"], status = 0, retryAfter: number | null = null, body?: unknown): Refused => ({ state: "refused", why, status, retryAfter, body });
  /** Everything a write has in common: the right account, sent once, one more time only when Roblox refused the token. */
  async function guarded(life: Life, url: string, s: Sent, as: number): Promise<Answer | Refused | { state: "unknown"; status: number }> {
    const { signal } = life;
    if (!isRoblox(url)) throw new ApiError(0, "Account changes only go to Roblox");
    for (let renewed = false; ; renewed = true) {
      let sent = false, no: Refused | null = null;
      // Asked in the write's own slot, as the last thing before it goes: after a wait someone else may be signed in. (If the login changes in the
      // moment between this answer and the send, the token of the old login no longer fits: Roblox refuses it, and we are back here.)
      const check = async () => {
        const stop = (why: Refused["why"]) => { no = refused(why); throw aborted(); }, shown = env.shown();
        if (shown !== null && shown !== as) stop("account");
        let live: number | null = null;
        try { const a = await patient(WHO, { method: "GET", headers: {}, fresh: true }, signal); if (a.status === 401) stop("account"); if (a.ok) live = id(json(a)); } catch (e) { if (no || signal.aborted) throw e; }
        if (live !== as) stop(live === null ? "unchecked" : "account");
        if (s.until && Date.now() > s.until) stop("cancelled");
      };
      try {
        // Leaving the page stops the waiting. Once sent, nothing stops it: that would not undo it.
        const a = await turn(once, url, s, signal, false, new AbortController().signal, check, () => { sent = true; });
        if (!renewed && a.newToken) continue;
        return a;
      } catch (e) {
        if (no) return no;
        if (sent) return { state: "unknown", status: 0 };
        if (e instanceof ApiError && e.status === 429) return refused("rate", 429, e.retryAfter);
        return refused("cancelled");
      }
    }
  }

  /** Many single lookups, few requests. `load` gets up to `max` ids and returns what it found; an id it leaves out gives null and is asked again
   *  next time. `wait`: ms the first id waits for others, or how to find out. */
  function batch<K extends string | number, V>(b: { max: number; wait?: number | (() => number); maxAge?: number; load(life: Life, ids: K[]): Promise<ReadonlyMap<K, V>> }): (life: Life, id: K) => Promise<V | null> {
    type Asker = { signal: AbortSignal; ok(v: V | null): void; no(e: unknown): void };
    const known = new Map<K, { at: number; value: V }>(), sent = new Map<K, { list: Asker[]; join(a: Asker): void }>();
    let waiting = new Map<K, Asker[]>(), timer = 0 as unknown as ReturnType<typeof setTimeout>;
    const flush = () => {
      const all = [...waiting].map(([k, l]) => [k, l.filter((a) => !a.signal.aborted)] as const).filter(([, l]) => l.length);
      waiting = new Map();
      for (let i = 0; i < all.length; i += b.max) {
        const part = all.slice(i, i + b.max), stop = new AbortController(), over = new AbortController(), left = new Set<Asker>();
        const join = (a: Asker) => { left.add(a); a.signal.addEventListener("abort", () => { left.delete(a); if (!left.size) stop.abort(); }, { signal: over.signal }); };
        for (const [k, list] of part) { list.forEach(join); sent.set(k, { list, join }); }
        // nobody waits any more: a later asker starts a new request
        const forget = () => { for (const [k, list] of part) if (sent.get(k)?.list === list) sent.delete(k); };
        stop.signal.addEventListener("abort", forget);
        b.load({ signal: stop.signal }, part.map(([k]) => k)).then((found) => {
          forget();
          for (const [k, l] of part) {
            const v = found.get(k);
            if (v !== undefined) { known.delete(k); known.set(k, { at: Date.now(), value: v }); if (known.size > CACHE) known.delete(known.keys().next().value!); }
            for (const a of l) a.ok(v ?? null);
          }
        }).catch((e) => { forget(); for (const [, l] of part) for (const a of l) a.no(e); }).finally(() => over.abort());
      }
    };
    return (life, k) => {
      const old = known.get(k);
      if (old && Date.now() - old.at < (b.maxAge ?? 300_000)) return life.signal.aborted ? Promise.reject(aborted()) : Promise.resolve(old.value);
      return until(new Promise<V | null>((ok, no) => {
        const me = { signal: life.signal, ok, no }, flying = sent.get(k);
        if (flying) { flying.list.push(me); flying.join(me); return; }
        if (!waiting.size) timer = setTimeout(flush, typeof b.wait === "function" ? b.wait() : b.wait ?? 20);
        const l = waiting.get(k) ?? [];
        l.push(me); waiting.set(k, l);
        if (waiting.size >= b.max) { clearTimeout(timer); flush(); }
      }), life.signal);
    };
  }

  /** Follow a cursor. Stops at `max` pages, at a cursor it has seen, or at a failure; `complete` is true only when Roblox said there is no more. */
  async function pages<T>(life: Life, url: (cursor: string) => string, o: Omit<ReadOptions<never>, "parse"> & { max: number; parse(answer: unknown): { items: readonly T[]; next: string | null }; onPage?(items: readonly T[]): void }): Promise<{ items: T[]; complete: boolean; error: ApiError | null }> {
    const items: T[] = [], seen = new Set<string>();
    let cursor: string | null = "";
    for (let i = 0; i < o.max; i++) {
      seen.add(cursor);
      try {
        const page: { items: readonly T[]; next: string | null } = await read(life, url(cursor), { ...o, parse: o.parse });
        items.push(...page.items); o.onPage?.(page.items);
        cursor = page.next || null;
      } catch (e) {
        if ((e as Error).name === "AbortError") throw e;
        return { items, complete: false, error: e instanceof ApiError ? e : new ApiError(0, String((e as Error).message ?? e)) };
      }
      if (cursor === null) return { items, complete: true, error: null };
      if (seen.has(cursor)) break;
    }
    return { items, complete: false, error: null };
  }

  /** A file from Roblox's file servers, without cookies. Stops at `max` bytes with status 413; 0 is "no answer". */
  async function download(life: Life, url: string, max: number): Promise<Uint8Array> {
    const u = new URL(url);
    if (u.protocol !== "https:" || !/^(([a-z0-9-]+\.)*rbxcdn\.com|contentdelivery\.roblox\.com)$/.test(u.hostname)) throw new ApiError(0, "Not a Roblox file address");
    const res = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.any([life.signal, AbortSignal.timeout(60_000)]) });
    if (!res.ok || !res.body) throw new ApiError(res.status, `${res.status} from ${u.hostname}`);
    const parts: Uint8Array[] = [], from = res.body.getReader();
    let size = 0;
    for (;;) {
      const { done, value } = await from.read();
      if (done) break;
      if ((size += value.length) > max) { void from.cancel(); throw new ApiError(413, `The file is larger than ${Math.round(max / 1e6)} MB`); }
      parts.push(value);
    }
    const all = new Uint8Array(size);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    return all;
  }

  return { read, write, batch, pages, download, freshViewer, sleep: (life: Life, ms: number) => sleep(ms, life.signal), inside: [guarded, (url: string, s: Sent, signal: AbortSignal) => turn(patient, url, s, signal, false)] as const };
}

/** One request with its answer untouched, for a tool that needs status, headers and text. `as`: it changes the account, with
 *  the same checks as write(), and is never repeated. Without it: only for what changes nothing. A missing answer rejects, or with `as` is an Outcome.
 *  Out here: only the worker has it, so no page loads it. */
export const rawOf = ({ inside: [guarded, ask] }: ReturnType<typeof createNet>) => async (life: Life, url: string, o: { method?: string; body?: BodyInit; headers?: Readonly<Record<string, string>>; as?: number; timeout?: number } = {}): Promise<Answer | Refused | { state: "unknown"; status: number }> => {
  const { as, method = "GET", headers = {}, ...rest } = o, s: Sent = { method, headers, ...rest };
  if (as !== undefined) return guarded(life, url, s, as);
  const a = await ask(url, s, life.signal);
  return a.newToken ? ask(url, s, life.signal) : a;
};
