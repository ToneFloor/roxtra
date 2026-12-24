// Test kit. Two ways to test, see docs/rewrite/CORE.md:
//   load("features/games/ago.ts")           one TypeScript file from src, bundled for Node: parsers, money, rules
//   fakeChrome(), fakePage(), fakeRoblox()   just enough browser to run the core or a small feature in Node, no real layout
//   startWorker(modules)                    the real worker shell with your module, and page.send() to talk to it as a page script would
// For anything that depends on layout, focus or Roblox's real markup use a real browser: test/browser.mjs.
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { SRC, tablesPlugin, workerPlugin } from "../build/plugins.mjs";
import { settingsTables } from "../build/tables.mjs";

let tables;
/** Import a file of src (or `code`, resolved from there). Every call gives a fresh copy with its own state, like another tab. `stub`: files that
 *  get other code, by their path in src: { "ui/window.shared": "export const confirm = ..." }. */
export async function load(file, { code, extra = {}, worker = false, stub } = {}) {
  tables ??= settingsTables().then((s) => ({ "rx:settings": s["rx:settings"], "rx:limits": s["rx:limits"], "rx:features": { BARE: [] }, "rx:worker": { MODULES: [], PARTS: [] } }));
  const r = await esbuild.build({ stdin: { contents: code ?? `export * from ${JSON.stringify("./" + file)};`, resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", target: "es2022", write: false, logLevel: "error", define: { __RX_F__: '"f"', __RX_TEST__: "true" }, plugins: [tablesPlugin({ ...await tables, ...extra }), ...(worker ? [aliasNet] : []), ...(stub ? [stubs(stub)] : [])] });
  return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString("base64")}#${n++}`);
}
let n = 0;
/** Copy src without the areas' own code (only their settings), to try the build on small made-up areas: RX_SRC=<to> node build.mjs. */
export function copyCore(to) {
  fs.cpSync(SRC, to, { recursive: true, filter: (f) => { const m = /^features[\\/]([^\\/]+)(?:[\\/](.+))?$/.exec(path.relative(SRC, f)); return !m || m[1] === "foundation" || !m[2] || m[2] === "settings.ts"; } });
}
const aliasNet = { name: "alias", setup(b) { b.onResolve({ filter: /\/net$/ }, (a) => path.resolve(a.resolveDir, a.path) === path.join(SRC, "core/net") ? { path: path.join(SRC, "core/worker/net.ts") } : undefined); } };
const stubs = (list) => ({ name: "stub", setup(b) {
  b.onResolve({ filter: /^\.\.?\// }, (a) => { const p = path.relative(SRC, path.resolve(a.resolveDir, a.path)).replaceAll("\\", "/"); return p in list ? { path: p, namespace: "stub" } : undefined; });
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: list[a.path], resolveDir: SRC, loader: "ts" }));
} });
export const later = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/** An event like chrome.x.onY, with `fire(...)`. */
export function event() {
  const set = new Set();
  return { addListener: (f) => void set.add(f), removeListener: (f) => void set.delete(f), hasListener: (f) => set.has(f), size: () => set.size, fire: (...a) => [...set].map((f) => f(...a)) };
}
/** chrome.* with working storage. `local`: what is stored. Set `chrome.runtime.sendMessage` yourself to answer messages. */
export function fakeChrome({ local = {}, session = {} } = {}) {
  // like Chrome: a stored object comes back with its keys in alphabetical order, whatever order it was saved in
  const sorted = (v) => Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v;
  const onChanged = event(), copy = (v) => v === undefined ? undefined : sorted(structuredClone(v));
  const area = (data, name) => ({
    data,
    async get(k) { const keys = k == null ? Object.keys(data) : typeof k === "object" && !Array.isArray(k) ? Object.keys(k) : [].concat(k); return Object.fromEntries(keys.filter((x) => x in data).map((x) => [x, copy(data[x])])); },
    async set(o) { const c = {}; for (const [k, v] of Object.entries(o)) { c[k] = { oldValue: copy(data[k]), newValue: copy(v) }; data[k] = copy(v); } onChanged.fire(c, name); },
    async remove(k) { const c = {}; for (const x of [].concat(k)) if (x in data) { c[x] = { oldValue: copy(data[x]) }; delete data[x]; } if (Object.keys(c).length) onChanged.fire(c, name); },
    async getKeys() { return Object.keys(data); },
  });
  const files = new Map();
  globalThis.caches = { files, open: async () => ({ match: async (url) => files.get(url)?.clone(), async put(url, r) { files.set(url, r); } }) };
  return globalThis.chrome = {
    storage: { local: area(local, "local"), session: area(session, "session"), onChanged },
    alarms: { list: new Map(), onAlarm: event(), async create(name, o) { this.list.set(name, { name, ...o }); }, async get(name) { return this.list.get(name); }, async clear(name) { return this.list.delete(name); } },
    contextMenus: { items: [], onClicked: event(), create(o) { this.items.push(o); }, async removeAll() { this.items.length = 0; } },
    tabs: { sent: [], opened: [], async create(o) { this.opened.push(o.url); }, async query() { return []; }, async sendMessage(...a) { this.sent.push(a); return { ok: true }; } },
    runtime: { id: "roxtra-test", getURL: (p) => `chrome-extension://roxtra-test/${p}`, openOptionsPage: async () => { globalThis.chrome.tabs.opened.push("options"); }, reload: () => { globalThis.chrome.runtime.reloads++; }, reloads: 0, onMessage: event(), onConnect: event(), onInstalled: event(), onStartup: event(), sendMessage: async () => undefined, getManifest: () => ({ name: "Roxtra", version: "0.8.0" }) },
  };
}

/** Answers every fetch. `answer(request)` gives { status?, json?, headers? }, "lost" (the connection breaks) or a promise; `asked` lists what was sent. */
export function fakeRoblox(answer) {
  const asked = [];
  globalThis.fetch = (url, o = {}) => new Promise((ok, no) => {
    const q = { url: String(url), method: o.method ?? "GET", body: typeof o.body === "string" ? JSON.parse(o.body) : o.body, headers: o.headers ?? {}, credentials: o.credentials, cache: o.cache, signal: o.signal };
    asked.push(q);
    const stop = () => no(o.signal.reason ?? new DOMException("Stopped", "AbortError"));
    if (o.signal?.aborted) return stop();
    o.signal?.addEventListener("abort", stop, { once: true });
    Promise.resolve(answer(q)).then((a) => a === "lost" ? no(new TypeError("Failed to fetch")) : ok(new Response(a.text ?? JSON.stringify(a.json ?? {}), { status: a.status ?? 200, headers: a.headers })), no);
  });
  return asked;
}

export const ROBLOX_TAB = { id: "roxtra-test", frameId: 0, url: "https://www.roblox.com/home", tab: { id: 7 } };
/** Runs the shell with one area's module (code, resolved from src; it must export `worker`). Call fakeChrome() first. Gives { shell, send(message, data,
 *  sender?) }: the answer a page script gets. Also wires chrome.runtime.sendMessage, so update() and saveSettings() work in the same test. */
export async function startWorker(code = `export { worker } from "./features/foundation/worker";`) {
  const { chrome } = globalThis, page = globalThis.document; // the worker has no document
  const mod = await load(null, { worker: true, code: `${code}\nexport { startShell } from "./core/worker/shell"; export * as api from "./core/worker/index";` });
  const without = async (run) => { const d = globalThis.document; delete globalThis.document; try { return await run(); } finally { if (d && !globalThis.document) globalThis.document = d; } };
  const shell = await without(() => mod.startShell([mod.worker ?? {}]));
  if (page) globalThis.document = page;
  const post = (msg, sender = ROBLOX_TAB) => new Promise((ok) => {
    const left = chrome.runtime.onMessage.fire(msg, sender, ok);
    if (!left.includes(true)) setTimeout(() => ok(undefined)); // nobody will answer
  });
  chrome.runtime.sendMessage = (msg) => post(msg);
  /** Call something of `api` as the worker, which has no document. */
  const as = (run) => { const d = globalThis.document; delete globalThis.document; try { return run(mod.api); } finally { if (d) globalThis.document = d; } };
  return { shell, as, api: mod.api, mod, post, send: (m, data, sender) => post({ type: m.name ?? m, data }, sender) };
}

// ── a page without layout: tree, selectors, events, observers ──
class El extends EventTarget {
  constructor(tag) { super(); this.nodeType = 1; this.localName = tag; this.kids = []; this.parentElement = null; this.attrs = new Map(); this.style = {}; }
  get tagName() { return this.localName.toUpperCase(); }
  get childNodes() { return this.kids; }
  get children() { return this.kids.filter((k) => k.nodeType === 1); }
  get nextElementSibling() { const all = this.parentElement?.children ?? []; return all[all.indexOf(this) + 1] ?? null; }
  get isConnected() { let x = this; while (x.parentElement) x = x.parentElement; return x === globalThis.document; }
  get textContent() { return this.kids.map((k) => k.nodeType === 1 ? k.textContent : k.data).join(""); }
  set textContent(t) { for (const k of [...this.kids]) k.remove?.(); this.kids = t === "" ? [] : [{ nodeType: 3, data: String(t) }]; }
  get id() { return this.getAttribute("id") ?? ""; }
  getAttribute(k) { return this.attrs.get(k) ?? null; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); note({ type: "attributes", target: this, attributeName: k, addedNodes: [], removedNodes: [] }); }
  removeAttribute(k) { this.attrs.delete(k); }
  append(...list) { for (const k of list) this.put(this.kids.length, k); }
  put(i, kid) {
    if (!(kid instanceof El)) { this.kids.splice(i, 0, { nodeType: 3, data: String(kid) }); return; }
    if (kid.parentElement) kid.remove();
    this.kids.splice(Math.min(i, this.kids.length), 0, kid); kid.parentElement = this;
    note({ type: "childList", target: this, addedNodes: [kid], removedNodes: [] });
  }
  insertAdjacentElement(where, el) {
    if (el.parentElement) el.remove();
    const p = this.parentElement;
    if (where === "beforebegin") p.put(p.kids.indexOf(this), el); else if (where === "afterend") p.put(p.kids.indexOf(this) + 1, el);
    else this.put(where === "afterbegin" ? 0 : this.kids.length, el);
    return el;
  }
  remove() { const p = this.parentElement; if (!p) return; p.kids.splice(p.kids.indexOf(this), 1); this.parentElement = null; note({ type: "childList", target: p, addedNodes: [], removedNodes: [this] }); }
  contains(x) { for (; x; x = x.parentElement) if (x === this) return true; return false; }
  matches(sel) { return sel.split(",").some((s) => fits(this, s.trim().split(/\s+(?![^[]*\])/))); }
  closest(sel) { for (let x = this; x instanceof El; x = x.parentElement) if (x !== globalThis.document && x.matches(sel)) return x; return null; }
  querySelectorAll(sel) { const out = []; const go = (e) => { for (const k of e.children) { if (k.matches(sel)) out.push(k); go(k); } }; go(this); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  /** Fires on every ancestor, like the real thing. */
  dispatchEvent(e) { Object.defineProperty(e, "target", { value: this, configurable: true }); for (let x = this; x; x = x.parentElement) EventTarget.prototype.dispatchEvent.call(x, relay(e, this)); return true; }
}
const relay = (e, target) => { const c = new Event(e.type), path = []; for (let x = target; x; x = x.parentElement) path.push(x); return Object.defineProperties(c, { target: { value: target }, composedPath: { value: () => path } }); };
function fits(el, parts) {
  const last = parts.at(-1);
  const ok = last.match(/^[a-z][\w-]*|#[\w-]+|\.[\w-]+|\[[^\]]+\]/gi)?.every((p) => p[0] === "#" ? el.id === p.slice(1) : p[0] === "." ? (el.getAttribute("class") ?? "").split(/\s+/).includes(p.slice(1))
    : p[0] === "[" ? (([, k, op, v]) => { const a = el.getAttribute(k); return a !== null && (!op || (op === "=" ? a === v : op === "*=" ? a.includes(v) : false)); })(/^\[([\w-]+)(?:(\*?=)"?([^"\]]*)"?)?\]$/.exec(p)) : el.localName === p.toLowerCase());
  if (!ok) return false;
  if (parts.length === 1) return true;
  for (let x = el.parentElement; x && x !== globalThis.document; x = x.parentElement) if (fits(x, parts.slice(0, -1))) return true;
  return false;
}
let observers = new Set();
const note = (r) => { for (const o of observers) for (const [target, opt] of o.on) if ((r.target === target || (opt.subtree && target.contains(r.target))) && (r.type === "attributes" ? opt.attributeFilter?.includes(r.attributeName) : opt.childList)) { o.push(r); break; } };

/** Sets document, window, location and friends. Returns helpers; `page.el("div", {class:"x"}, ...kids)` makes elements. */
export function fakePage(address = "https://www.roblox.com/home") {
  observers = new Set();
  const document = new El("#document"), html = new El("html"), head = new El("head"), body = new El("body"), stats = { observers: 0, frames: 0 };
  const location = new URL(address), navigation = new EventTarget(), win = new EventTarget();
  Object.assign(document, { readyState: "complete", hidden: false, hasFocus: () => !document.hidden, documentElement: html, head, body, createElement: (t) => new El(t) });
  const ios = new Set();
  Object.assign(globalThis, {
    document, location, window: globalThis, HTMLVideoElement: El, HTMLElement: El, Element: El, navigation,
    addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win), dispatchEvent: win.dispatchEvent.bind(win),
    requestAnimationFrame: (f) => { stats.frames++; const go = () => document.hidden ? setTimeout(go, 5) : f(performance.now()); return setTimeout(go, 1); },
    requestIdleCallback: (f) => setTimeout(f, 1), cancelIdleCallback: clearTimeout,
    MutationObserver: class { constructor(cb) { this.cb = cb; this.on = new Map(); this.list = []; }
      observe(t, o) { this.on.set(t, o); observers.add(this); stats.observers = observers.size; }
      disconnect() { observers.delete(this); this.on.clear(); this.list = []; stats.observers = observers.size; }
      push(r) { if (this.list.push(r) === 1) queueMicrotask(() => { const l = this.list; this.list = []; if (l.length && observers.has(this)) this.cb(l, this); }); } },
    IntersectionObserver: class { constructor(cb) { this.cb = cb; this.els = new Set(); ios.add(this); } observe(e) { this.els.add(e); } unobserve(e) { this.els.delete(e); } disconnect() { this.els.clear(); } },
  });
  html.append(head, body); document.append(html);
  const el = (tag, attrs = {}, ...kids) => { const e = new El(tag); for (const [k, v] of Object.entries(attrs)) e.attrs.set(k, String(v)); e.append(...kids); return e; };
  return {
    document, body, head, el, stats,
    /** Roblox's in-page navigation: the address changes first, without an event the page sees. */
    go(path) { location.href = new URL(path, location.href).href; navigation.dispatchEvent(new Event("currententrychange")); },
    show(on) { document.hidden = !on; for (const at of [document, win]) at.dispatchEvent(new Event("visibilitychange")); },
    /** To another tab, and back: the browser says each twice. */
    leave() { win.dispatchEvent(new Event("blur")); this.show(false); },
    come() { this.show(true); win.dispatchEvent(new Event("focus")); },
    scrollTo(e) { for (const io of ios) if (io.els.has(e)) io.cb([{ target: e, isIntersecting: true }], io); },
    /** The browser's first look at something that is not on the screen: hidden (no size), or further down. */
    notSeen(e, size = 0) { for (const io of ios) if (io.els.has(e)) io.cb([{ target: e, isIntersecting: false, boundingClientRect: { width: size, height: size } }], io); },
    /** Let observers, frames and idle work run: until nobody asked for another frame (a busy computer can swallow the 25 ms whole). */
    async calm(ms = 25) { await later(ms); for (let n, i = 0; n !== stats.frames && i < 20; i++) { n = stats.frames; await later(5); } },
  };
}
