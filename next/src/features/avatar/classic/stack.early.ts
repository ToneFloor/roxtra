// Equip multiple accessories, the part in Roblox's own world (/my/avatar). It decides nothing: it holds the editor's save until our side
// (stack.feature.ts) says what to send, for one second at most, and passes on what the editor reads about the avatar. Our side silent or off:
// everything goes as Roblox made it. It never sends a request of its own.
import type { Early } from "../../../core/types";
export const early: Early = { pages: ["avatar"], world: "MAIN" };
type Go = (body: unknown, ours: boolean) => void;
/** 0 not ours, 1 an answer to pass on, 2 a save to hold. */
type Kind = 0 | 1 | 2;
export function run(): void {
  const E = "rx-gm-5c1e83", doc = document, X = XMLHttpRequest.prototype, open = X.open, send = X.send, real = window.fetch;
  const waiting = new Map<number, (b?: unknown) => void>(), early: string[] = [], calls = new WeakMap<XMLHttpRequest, { k: Kind; u: string; n: number; x: boolean }>();
  let on = false, n = 0;
  const out = (detail: string) => doc.dispatchEvent(new CustomEvent(E + "-p", { detail }));
  const tell = (m: unknown) => { const s = JSON.stringify(m); if (on) out(s); else if (early.push(s) > 30) early.shift(); };
  const path = (u: unknown) => { try { const [a, b] = new URL(u as string, location.href).href.split("https://avatar.roblox.com/"); return a ? "" : b!; } catch { return ""; } };
  const kind = (m: string, u: string): Kind => { // the method and the path, without the query
    const s = m.toUpperCase() + u.replace(/\?.*/, "");
    return /^(GETv(1\/avatar(-rules|-inventory)?|2\/avatar\/avatar|4\/avatar)|POSTv\d\/(avatar\/assets|outfits)\/\d+\/(wear|remove))$/.test(s) ? 1 : /^(PATCHv4\/avatar|POSTv\d\/avatar\/set-wearing-assets)$/.test(s) ? 2 : 0;
  };
  const ask = (id: number, u: string, b: unknown, go: Go) => {
    if (!on || typeof b !== "string") return go(b, false);
    const end = (x?: unknown) => { if (waiting.delete(id)) go(x ?? b, x != null); };
    setTimeout(end, 1000);
    waiting.set(id, end);
    tell({ n: id, u, b });
  };
  const done = (k: Kind, n: number, u: string, s: number, t: string, x: boolean) => tell({ k, n, u, s, t, x });
  doc.addEventListener(E + "-x", (e) => {
    const d = String((e as CustomEvent).detail);
    if (d === "on") { on = true; early.splice(0).forEach(out); }
    else if (d === "off") { on = false; waiting.forEach((end) => end()); }
    else try { const a = JSON.parse(d); waiting.get(a.n)?.(a.b); } catch { /* not ours */ }
  });
  window.fetch = function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
    const r = input instanceof Request ? input : null, u = path(r ? r.url : input), k = kind(init?.method ?? r?.method ?? "GET", u), id = ++n;
    if (!k) return real(input, init);
    return (async () => {
      let b: unknown = init?.body, x = false;
      if (k > 1) {
        if (b === undefined && r) b = await r.clone().text();
        await new Promise<void>((go) => ask(id, u, b, (body, ours) => { b = body; x = ours; go(); }));
      }
      const body = b as string;
      let res: Response;
      try { res = await real(x && r ? new Request(r, { body }) : input, x ? { ...init, body } : init); } catch (e) { done(k, id, u, 0, "", x); throw e; }
      if (res.status === 403) done(k, id, u, 403, "", x); // before the editor sees it: it tries again at once
      else res.clone().text().catch(() => "").then((t) => done(k, id, u, res.status, t, x));
      return res;
    })();
  };
  X.open = function (this: XMLHttpRequest, m: string, url: string | URL, ...rest: unknown[]) {
    const u = path(url), k = kind(m, u), was = calls.has(this);
    if (k || was) calls.set(this, { k, u, n: ++n, x: false });
    if (k && !was) this.addEventListener("readystatechange", () => {
      const c = calls.get(this)!;
      if (this.readyState < 4 || !c.k) return;
      const t: unknown = this.response;
      done(c.k, c.n, c.u, this.status, typeof t === "string" ? t : JSON.stringify(t), c.x);
    });
    return (open as (...a: unknown[]) => void).call(this, m, url, ...rest);
  } as typeof X.open;
  X.send = function (this: XMLHttpRequest, b?: unknown) {
    const c = calls.get(this), go: Go = (body, x) => { if (c) c.x = x; send.call(this, body as XMLHttpRequestBodyInit); };
    if (c?.k! > 1) ask(c!.n, c!.u, b, go); else go(b, false);
  };
}
