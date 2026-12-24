// Requests from a page: roblox.com or one of our own. See netcore.ts for read, write, batch, pages and download.
import { ApiError, createNet, type Life } from "./netcore";
export { ApiError, type Life, type Outcome, type ReadOptions, type WriteOptions } from "./netcore";

const positive = (v: unknown): number | null => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : null; };
const meta = (name: string): DOMStringMap | undefined => document.querySelector<HTMLElement>(`meta[name="${name}"]`)?.dataset;
/** The signed-in user this page was made for; null when signed out or not known yet. Read it when you need it: it is only there once the head is. */
export const viewer = (): number | null => { const tag = meta("user-data"); return positive(tag ? tag["userid"] : document.documentElement?.getAttribute("data-user")); }; // Roblox's newer pages (/my/avatar, /my/messages) say it on <html>

// ── answers kept for the next page of this tab: sessionStorage, which Roblox's scripts can read and change. Public answers only. ──
const P = "rx.c.", MAX_KEPT = 200, MAX_CHARS = 1_000_000, MAX_ONE = 100_000;
const reloaded = (performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "reload";
/** F5 asks for new answers: something kept in this tab from before it no longer counts. `at`: when it was kept. */
export const outdated = (at: number): boolean => reloaded && at < performance.timeOrigin;
const quiet = <T>(run: () => T): T | null => { try { return run(); } catch { return null; } }; // storage blocked, full, or edited by the page
const index = (): [string, number][] => {
  const v = quiet(() => JSON.parse(sessionStorage.getItem(P + "idx") ?? "[]"));
  return Array.isArray(v) ? v.filter((x) => Array.isArray(x) && typeof x[0] === "string" && x[0].startsWith(P) && x[0] !== P + "idx" && x[1] > 0 && x[1] <= MAX_ONE) : [];
};
const kept = {
  get(key: string) {
    const e = quiet(() => JSON.parse(sessionStorage.getItem(`${P}${viewer() ?? 0}.${key}`) ?? "null"));
    return e && typeof e.at === "number" && !outdated(e.at) ? { at: e.at as number, value: e.v as unknown } : null;
  },
  set(key: string, at: number, v: unknown) {
    const k = `${P}${viewer() ?? 0}.${key}`, text = JSON.stringify({ at, v }), size = k.length + text.length;
    if (size > MAX_ONE) return;
    quiet(() => {
      const list = index().filter(([x]) => x !== k);
      let total = size + list.reduce((n, [, s]) => n + s, 0);
      while (list.length && (list.length >= MAX_KEPT || total > MAX_CHARS)) { const [old, s] = list.shift()!; total -= s; sessionStorage.removeItem(old); }
      sessionStorage.setItem(k, text); list.push([k, size]);
      sessionStorage.setItem(P + "idx", JSON.stringify(list));
    });
  },
};

let token = "";
const net = createNet({
  shown: viewer,
  token: { get: () => token || (token = meta("csrf-token")?.["token"] ?? ""), set: (t) => { token = t; } }, // Roblox's page carries its own token: no first refusal needed
  awake: (signal) => new Promise((ok, no) => {
    if (signal.aborted) return no(new DOMException("Stopped", "AbortError"));
    if (!document.hidden) return ok();
    const done = new AbortController();
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { done.abort(); ok(); } }, { signal: done.signal });
    signal.addEventListener("abort", () => { done.abort(); no(new DOMException("Stopped", "AbortError")); }, { signal: done.signal });
  }),
  kept,
});
export const { read, write, batch, pages, download, freshViewer, sleep } = net;

/** The signed-in user, also on pages that don't say: then Roblox is asked once. null: signed out. Rejects when Roblox gave no answer: a feature that starts with this is started again later. */
let asked: Promise<number | null> | undefined;
export function whoIs(life: Life): Promise<number | null> {
  const id = viewer();
  if (id || life.signal.aborted || meta("user-data") || document.querySelector("#wrap.logged-out, body.logged-out")) return Promise.resolve(id);
  asked ??= freshViewer({ signal: new AbortController().signal }, true).then((v) => {
    if (!v) setTimeout(() => { asked = undefined; }, v === null ? 10_000 : 0);
    if (v === undefined) throw new ApiError(0, "Couldn't check who is logged in");
    return v;
  });
  return asked.then((v) => viewer() ?? v, (e) => viewer() ?? Promise.reject(e));
}
