// Power Search: a keyboard-first search window for Roblox (Ctrl+K or the top-bar button).
// Cost until opened: one keydown listener and one small button. Everything else (styles, dialog, storage reads,
// requests) happens only after the user opens it. Read-only: it navigates and copies, it never changes an account.
// Per search: at most one request per source, 200 ms debounce, stale requests aborted, per-source cache, 429 respected.
import { loadSettings, watchSettings, type Settings } from "../shared/settings";
import { h, injectStyle } from "../shared/dom";
import { rbx } from "../shared/api";
import * as P from "../shared/powersearch";

type Cfg = { on: boolean; shortcut: string; combo: P.Combo | null; button: boolean; sources: Record<"users" | "games" | "items" | "groups", boolean>; local: boolean; history: boolean };
const cfgOf = (s: Settings): Cfg => ({
  on: s["search.enabled"] !== false, shortcut: String(s["search.shortcut"] ?? "ctrl+k"), combo: P.parseCombo(String(s["search.shortcut"] ?? "ctrl+k")), button: s["search.button"] !== false,
  sources: { users: s["search.users"] !== false, games: s["search.games"] !== false, items: s["search.items"] !== false, groups: s["search.groups"] !== false },
  local: s["search.local"] !== false, history: s["search.history"] !== false,
});
let cfg: Cfg = cfgOf({});

const BTN_CSS = `
.rx-ps-btn{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;margin:0 4px;padding:0;border:0;border-radius:50%;background:transparent;color:inherit;cursor:pointer;vertical-align:middle;float:left}
.rx-ps-btn:hover{background:var(--color-surface-300,rgba(128,128,128,.2))}
.rx-ps-btn:focus-visible{outline:2px solid var(--color-selection-start,#335fff);outline-offset:1px}
.rx-ps-btn svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}`;

const CSS = `
.rx-ps-ov{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.45);display:flex;align-items:flex-start;justify-content:center;padding:9vh 12px 0;font:14px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif}
.rx-ps-ov[hidden]{display:none}
.rx-ps-box{width:min(700px,100%);max-height:80vh;display:flex;flex-direction:column;background:var(--color-surface-100,#f7f7f8);color:var(--color-content-default,#494d5a);border-radius:var(--rx-radius,14px);box-shadow:0 18px 60px rgba(0,0,0,.4);overflow:hidden}
@media (prefers-reduced-motion:no-preference){.rx-ps-box{animation:rx-ps-in .12s ease-out}@keyframes rx-ps-in{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}}
.rx-ps-top{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid var(--color-common-divider,rgba(128,128,128,.25))}
.rx-ps-top svg{width:20px;height:20px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;opacity:.7}
.rx-ps-in{flex:1;min-width:0;font:inherit;font-size:16px;color:var(--color-content-emphasis,inherit);background:transparent;border:0;outline:0;padding:4px 0}
.rx-ps-in::placeholder{color:inherit;opacity:.5}
.rx-ps-mode{flex:none;font-size:12px;font-weight:700;padding:2px 8px;border-radius:99px;background:var(--color-selection-start,#335fff);color:#fff}
.rx-ps-mode:empty{display:none}
.rx-ps-esc{flex:none;font-size:11px;opacity:.6;border:1px solid var(--color-common-divider,rgba(128,128,128,.4));border-radius:5px;padding:1px 6px}
.rx-ps-list{overflow:auto;flex:1;padding:4px 0 6px;overscroll-behavior:contain}
.rx-ps-hd{display:flex;align-items:center;justify-content:space-between;padding:8px 14px 3px;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;opacity:.7}
.rx-ps-hd a{font-size:11px;text-transform:none;letter-spacing:0;color:var(--color-content-link,#1446ff);text-decoration:none;font-weight:600}
.rx-ps-row{display:flex;align-items:center;gap:10px;padding:6px 14px;cursor:pointer;min-height:48px;box-sizing:border-box}
.rx-ps-row:hover{background:var(--color-surface-200,rgba(128,128,128,.1))}
.rx-ps-row[aria-selected=true]{background:var(--color-surface-300,rgba(128,128,128,.2));box-shadow:inset 3px 0 0 var(--color-selection-start,#335fff)}
.rx-ps-th{width:36px;height:36px;border-radius:8px;flex:none;object-fit:cover;background:var(--color-surface-300,rgba(128,128,128,.25));display:flex;align-items:center;justify-content:center;font-size:16px;overflow:hidden}
.rx-ps-th.rx-ps-round{border-radius:50%}
.rx-ps-th img{width:100%;height:100%;object-fit:cover;display:block}
.rx-ps-txt{flex:1;min-width:0}
.rx-ps-t{font-weight:600;color:var(--color-content-emphasis,inherit);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-ps-t a{color:inherit;text-decoration:none}
.rx-ps-vf{margin-left:5px;color:var(--color-selection-start,#335fff);font-size:12px}
.rx-ps-s{font-size:12px;opacity:.7;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-ps-acts{display:none;gap:4px;flex:none}
.rx-ps-row[aria-selected=true] .rx-ps-acts,.rx-ps-row:hover .rx-ps-acts{display:flex}
.rx-ps-acts button{font:600 11px system-ui,sans-serif;padding:3px 8px;border-radius:6px;border:1px solid var(--color-common-divider,rgba(128,128,128,.4));background:var(--color-surface-0,#fff);color:inherit;cursor:pointer}
.rx-ps-acts button:hover{border-color:var(--color-selection-start,#335fff)}
.rx-ps-msg{padding:14px;opacity:.75;font-size:13px}
.rx-ps-chips{display:flex;flex-wrap:wrap;gap:6px;padding:10px 14px 4px}
.rx-ps-chips button{font:inherit;font-size:12px;padding:3px 10px;border-radius:99px;border:1px solid var(--color-common-divider,rgba(128,128,128,.4));background:var(--color-surface-0,#fff);color:inherit;cursor:pointer}
.rx-ps-chips b{color:var(--color-selection-start,#335fff);margin-right:4px}
.rx-ps-foot{display:flex;flex-wrap:wrap;gap:4px 14px;align-items:center;padding:7px 14px;border-top:1px solid var(--color-common-divider,rgba(128,128,128,.25));font-size:11px;opacity:.8}
.rx-ps-status{margin-left:auto;font-size:12px}
.rx-ps-status.rx-warn{font-weight:700;opacity:1}
.rx-ps-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
`;

const NS = "http://www.w3.org/2000/svg";
function magnifier(): SVGElement {
  const s = document.createElementNS(NS, "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
  const c = document.createElementNS(NS, "circle"); c.setAttribute("cx", "11"); c.setAttribute("cy", "11"); c.setAttribute("r", "7");
  const l = document.createElementNS(NS, "path"); l.setAttribute("d", "M20 20l-4-4");
  s.append(c, l);
  return s;
}

// ── state ─────────────────────────────────────────────────────────────────────
let root: HTMLDivElement | null = null;
let input: HTMLInputElement, listEl: HTMLDivElement, statusEl: HTMLDivElement, modeEl: HTMLSpanElement, srEl: HTMLDivElement;
let isOpen = false;
let prevFocus: Element | null = null;
let parsed: P.Parsed = P.parseQuery("");
let seq = 0;
let ctl: AbortController | null = null;
let timers: number[] = [];
let sessionId = "";
let csrf = "";
let flat: P.Result[] = [];
let groups: P.Group[] = [];
let activeKey = "";
let navigated = false;   // the user pressed an arrow/Tab: keep group order steady from then on
let order: P.GroupId[] = [];
const pool = new Map<P.Source, P.Result[]>();
const srcState = new Map<P.Source, "wait" | "load" | "done" | "error">();
let limitedNote = false;
let local = { bookmarks: undefined as unknown, viewed: undefined as unknown, history: [] as P.HistoryEntry[] };

const SOURCES: P.Source[] = ["exact", "users", "games", "items", "groups"];
const caches = Object.fromEntries(SOURCES.map((s) => [s, new P.TtlCache<P.Result[]>(5 * 60_000, 60)])) as Record<P.Source, P.TtlCache<P.Result[]>>;
// Roblox allows 4 omni searches a second, 12 item searches a minute, 300 community searches a minute.
const pacer = new P.Pacer({ exact: 0, users: 250, games: 250, items: 5200, groups: 400 });

const viewerId = (): number | null => {
  const n = Number(document.querySelector('meta[name="user-data"]')?.getAttribute("data-userid"));
  return n > 0 ? n : null;
};

// ── Roblox requests ───────────────────────────────────────────────────────────
class Limited extends Error { constructor(public retry: number) { super("429"); } }

async function call(url: string, signal: AbortSignal, body?: unknown): Promise<unknown> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(url, {
      method: body ? "POST" : "GET", credentials: "include", signal,
      headers: body ? { "content-type": "application/json", ...(csrf ? { "x-csrf-token": csrf } : {}) } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const token = res.headers.get("x-csrf-token");
    if (res.status === 403 && body && token && attempt === 0) { csrf = token; continue; } // Roblox's token handshake
    if (res.status === 429) throw new Limited(Number(res.headers.get("retry-after")) || 30);
    if (!res.ok) throw new Error(String(res.status));
    return res.json();
  }
  throw new Error("csrf");
}

type Req = { url: string; body?: unknown; norm: (raw: unknown) => P.Result[] };
function request(src: P.Source, p: P.Parsed): Req {
  const q = encodeURIComponent(p.text.slice(0, 60));
  const omni = (v: string) => `https://apis.roblox.com/search-api/omni-search?searchQuery=${q}&sessionId=${sessionId}&verticalType=${v}`;
  switch (src) {
    case "exact": return { url: "https://users.roblox.com/v1/usernames/users", body: { usernames: [p.username], excludeBannedUsers: false }, norm: (r) => P.normalizeExact(r, p.username!) };
    case "users": return { url: omni("user"), norm: (r) => P.normalizeUsers(r, p.text) };
    case "games": return { url: omni("game"), norm: (r) => P.normalizeGames(r, p.text) };
    case "items": return { url: `https://catalog.roblox.com/v1/search/items/details?Keyword=${q}&Limit=10`, norm: (r) => P.normalizeItems(r, p.text) };
    case "groups": return { url: `https://groups.roblox.com/v1/groups/search?keyword=${q}&prefix=false&limit=10`, norm: (r) => P.normalizeGroups(r, p.text) };
  }
}

function cancelNetwork() {
  ctl?.abort(); ctl = null;
  timers.forEach((t) => clearTimeout(t)); timers = [];
}

function runNetwork(my: number) {
  const srcs = P.enabledSources(parsed, cfg.sources);
  const p = parsed;
  const ac = (ctl = new AbortController());
  for (const src of srcs) {
    const key = P.fold(p.text);
    const hit = caches[src].get(key);
    if (hit) { pool.set(src, hit); srcState.set(src, "done"); continue; }
    if (pacer.blocked(src) > 0) { limitedNote = true; srcState.set(src, "error"); continue; }
    srcState.set(src, "wait");
    const fire = () => {
      if (my !== seq || ac.signal.aborted) return;
      const wait = pacer.wait(src);
      if (wait > 0) { timers.push(window.setTimeout(fire, wait)); return; }
      pacer.started(src);
      srcState.set(src, "load");
      const req = request(src, p);
      call(req.url, ac.signal, req.body).then((raw) => {
        if (my !== seq) return;
        const list = req.norm(raw);
        caches[src].set(key, list);
        pool.set(src, list); srcState.set(src, "done");
      }, (e: unknown) => {
        if (my !== seq || (e as Error)?.name === "AbortError") return;
        if (e instanceof Limited) { pacer.limited(src, e.retry); limitedNote = true; }
        srcState.set(src, "error");
      }).finally(() => { if (my === seq) render(); });
    };
    fire();
  }
}

// ── thumbnails (one batched request per kind, after results arrive) ───────────
const thumbUrl = new Map<string, string>();
const thumbAsked = new Set<string>();
const THUMB: Record<P.Thumb["type"], (ids: string) => string> = {
  headshot: (ids) => `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${ids}&size=48x48&format=Webp&isCircular=false`,
  game: (ids) => `https://thumbnails.roblox.com/v1/games/icons?universeIds=${ids}&returnPolicy=PlaceHolder&size=50x50&format=Webp&isCircular=false`,
  asset: (ids) => `https://thumbnails.roblox.com/v1/assets?assetIds=${ids}&returnPolicy=PlaceHolder&size=75x75&format=Webp&isCircular=false`,
  bundle: (ids) => `https://thumbnails.roblox.com/v1/bundles/thumbnails?bundleIds=${ids}&size=150x150&format=Webp`,
  group: (ids) => `https://thumbnails.roblox.com/v1/groups/icons?groupIds=${ids}&size=150x150&format=Webp&isCircular=false`,
};
function loadThumbs() {
  const want = new Map<P.Thumb["type"], number[]>();
  for (const r of flat) {
    if (!r.thumb) continue;
    const k = `${r.thumb.type}:${r.thumb.id}`;
    if (thumbUrl.has(k) || thumbAsked.has(k)) continue;
    thumbAsked.add(k);
    (want.get(r.thumb.type) ?? want.set(r.thumb.type, []).get(r.thumb.type)!).push(r.thumb.id);
  }
  for (const [type, ids] of want) {
    rbx<{ data?: { targetId: number; state: string; imageUrl: string | null }[] }>(THUMB[type](ids.join(",")), { ttl: 600_000, retry429: false }).then((res) => {
      for (const d of res.data ?? []) {
        if (d.state !== "Completed" || !d.imageUrl || !/^https:\/\/[\w.-]+\.rbxcdn\.com\//.test(d.imageUrl)) continue;
        const k = `${type}:${d.targetId}`;
        thumbUrl.set(k, d.imageUrl);
        if (isOpen) listEl.querySelectorAll<HTMLElement>(`[data-th="${k}"]`).forEach((el) => paintThumb(el, d.imageUrl!));
      }
    }, () => { /* no picture: the placeholder stays */ });
  }
}
function paintThumb(el: HTMLElement, url: string) {
  if (!el.querySelector("img")) el.replaceChildren(h("img", { src: url, alt: "", loading: "lazy" }));
}

// ── storage (read when the window opens) ──────────────────────────────────────
async function loadLocal() {
  try {
    const got = await chrome.storage.local.get([P.BOOKMARKS_KEY, P.RECENT_ITEMS_KEY, P.HISTORY_KEY]);
    local.bookmarks = got[P.BOOKMARKS_KEY];
    local.viewed = (got[P.RECENT_ITEMS_KEY] as Record<string, unknown> | undefined)?.[String(viewerId() ?? "anon")];
    local.history = P.sanitizeHistory(got[P.HISTORY_KEY]);
  } catch { /* storage unavailable: network results still work */ }
}
const saveHistory = () => chrome.storage.local.set({ [P.HISTORY_KEY]: local.history }).catch(() => {});
function remember(q: string) {
  if (!cfg.history) return;
  local.history = P.pushHistory(local.history, q);
  saveHistory();
}

// ── results ───────────────────────────────────────────────────────────────────
function compose(): P.Result[] {
  const out: P.Result[] = [];
  if (parsed.id) out.push(...P.idChoices(parsed.id));
  for (const s of SOURCES) out.push(...(pool.get(s) ?? []));
  const t = parsed.text;
  if (cfg.local) {
    if (parsed.local.pages) out.push(...P.matchPages(t, viewerId(), parsed.prefix === ">" && !t));
    if (parsed.local.bookmarks) out.push(...P.matchBookmarks(local.bookmarks, t));
    if (parsed.local.viewed) out.push(...P.matchViewed(local.viewed, t));
  }
  if (cfg.history && parsed.local.history) out.push(...P.historyResults(local.history, t));
  return out;
}

const PREFIX_GROUP: Record<string, P.GroupId> = { "@": "users", "#": "games", "$": "items", "&": "groups" };
const MODE_LABEL: Record<string, string> = { "@": "Users", "#": "Experiences", "$": "Items", "&": "Communities", ">": "Pages" };
const HINT: Record<string, string> = {
  "@": "Type a username or display name", "#": "Type an experience name", "$": "Type an item or bundle name",
  "&": "Type a community name", ">": "",
};

function render() {
  if (!isOpen) return;
  const prevKey = flat[activeIndex()]?.key;
  const caps: Partial<Record<P.GroupId, number>> = parsed.prefix === ">" ? { pages: 30 } : parsed.prefix ? { [PREFIX_GROUP[parsed.prefix]]: 12 } : {};
  groups = P.buildGroups(compose(), navigated ? order : null, caps);
  order = groups.map((g) => g.id);
  flat = P.flatten(groups);
  // keep the user's choice if it is still there; otherwise the first row
  let idx = navigated ? flat.findIndex((r) => r.key === (activeKey || prevKey)) : 0;
  if (idx < 0) idx = flat.length ? 0 : -1;
  activeKey = flat[idx]?.key ?? "";
  draw(idx);
  loadThumbs();
}
const activeIndex = () => flat.findIndex((r) => r.key === activeKey);

function draw(idx: number) {
  const nodes: Node[] = [];
  let n = 0;
  const busy = [...srcState.values()].some((s) => s === "wait" || s === "load");
  for (const g of groups) {
    const gid = `rx-ps-g-${g.id}`;
    const all = P.seeAllHref(g.id, parsed.text);
    const head = h("div", { class: "rx-ps-hd", role: "presentation" }, h("span", { id: gid }, g.label),
      all ? h("a", { href: all, tabindex: "-1" }, "See all") : null);
    const rows = g.items.map((r) => row(r, n++, idx));
    nodes.push(h("div", { role: "group", "aria-labelledby": gid }, head, ...rows));
  }
  if (!flat.length) {
    if (!parsed.raw || (parsed.prefix && !parsed.text)) nodes.push(emptyHelp());
    else if (busy) nodes.push(h("div", { class: "rx-ps-msg" }, "Searching…"));
    else nodes.push(h("div", { class: "rx-ps-msg" }, parsed.text.length < P.NETWORK_MIN_LEN ? "Keep typing…" : "Nothing found. Press Enter to try Roblox's own search."));
  } else if (!parsed.raw) nodes.push(emptyHelp(true));
  listEl.replaceChildren(...nodes);
  if (idx >= 0) input.setAttribute("aria-activedescendant", `rx-ps-o-${idx}`); else input.removeAttribute("aria-activedescendant");
  listEl.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  modeEl.textContent = parsed.prefix ? MODE_LABEL[parsed.prefix] : "";
  const warn = limitedNote;
  statusEl.className = `rx-ps-status${warn ? " rx-warn" : ""}`;
  statusEl.textContent = warn ? `⚠ ${P.SLOW_DOWN}` : busy ? "Searching…" : [...srcState.values()].includes("error") ? "Some results did not load." : "";
  srEl.textContent = flat.length ? `${flat.length} result${flat.length === 1 ? "" : "s"}. ${flat[idx]?.title ?? ""}` : "";
}

function emptyHelp(after = false): HTMLElement {
  const chip = (p: string, label: string) => h("button", { type: "button", tabindex: "-1", onmousedown: (e: Event) => e.preventDefault(), onclick: () => { input.value = p; input.focus(); onInput(); } }, h("b", null, p), label);
  const chips = h("div", { class: "rx-ps-chips" }, chip("@", "users"), chip("#", "experiences"), chip("$", "items"), chip("&", "communities"), chip(">", "pages"));
  if (after) return chips;
  const hint = HINT[parsed.prefix ?? ""] || "";
  return h("div", null, hint ? h("div", { class: "rx-ps-msg" }, hint) : null, chips);
}

function row(r: P.Result, i: number, active: number): HTMLElement {
  const round = r.thumb?.type === "headshot";
  const key = r.thumb ? `${r.thumb.type}:${r.thumb.id}` : "";
  const th = h("div", { class: `rx-ps-th${round ? " rx-ps-round" : ""}`, "data-th": key || null, "aria-hidden": "true" }, r.thumb ? "" : glyph(r));
  const url = key ? thumbUrl.get(key) : undefined;
  if (url) paintThumb(th, url);
  const acts = P.actionsFor(r).filter((a) => a.id !== "open");
  const title = h("div", { class: "rx-ps-t" }, r.href && !r.run ? h("a", { href: r.href, tabindex: "-1" }, r.title) : r.title,
    r.badge ? h("span", { class: "rx-ps-vf", title: r.badge, "aria-label": r.badge }, "✔") : null);
  const el = h("div", { class: "rx-ps-row", role: "option", id: `rx-ps-o-${i}`, "aria-selected": String(i === active) },
    th, h("div", { class: "rx-ps-txt" }, title, r.sub ? h("div", { class: "rx-ps-s" }, r.sub) : null),
    r.kind === "history" ? h("div", { class: "rx-ps-acts" }, h("button", { type: "button", tabindex: "-1", title: "Remove from recent searches", "aria-label": `Remove ${r.title} from recent searches`, onmousedown: (e: Event) => e.preventDefault(), onclick: (e: Event) => { e.stopPropagation(); forget(r.title); } }, "Remove"))
      : acts.length ? h("div", { class: "rx-ps-acts" }, acts.map((a) => h("button", { type: "button", tabindex: "-1", title: a.key ? `${a.label} (${a.key})` : a.label, onmousedown: (e: Event) => e.preventDefault(), onclick: (e: Event) => { e.stopPropagation(); doAction(a.id, r); } }, a.label))) : null);
  el.addEventListener("mousemove", () => { if (activeKey !== r.key) { activeKey = r.key; navigated = true; el.parentElement?.parentElement?.querySelectorAll('[aria-selected="true"]').forEach((x) => x.setAttribute("aria-selected", "false")); el.setAttribute("aria-selected", "true"); input.setAttribute("aria-activedescendant", el.id); } });
  el.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("button")) return;
    if (t.closest("a") && (e.ctrlKey || e.metaKey || e.shiftKey)) return; // let the browser open the real link in a new tab/window
    e.preventDefault();
    doAction(e.ctrlKey || e.metaKey ? "newtab" : "open", r);
  });
  return el;
}
const glyph = (r: P.Result) => (r.kind === "history" ? "↺" : r.kind === "command" ? ">" : r.group === "id" ? "#" : "↗");

function forget(q: string) {
  local.history = P.removeHistory(local.history, q);
  saveHistory();
  render();
}

// ── actions ───────────────────────────────────────────────────────────────────
function toast(msg: string) { statusEl.className = "rx-ps-status"; statusEl.textContent = msg; srEl.textContent = msg; }

async function copy(text: string, what: string) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = h("textarea", { style: { position: "fixed", opacity: "0" } }); ta.value = text; document.body.append(ta); ta.select();
    try { document.execCommand("copy"); } catch { /* nothing else to try */ } ta.remove(); input.focus();
  }
  toast(`Copied ${what}`);
}

function doAction(a: P.ActionId, r: P.Result) {
  if (a === "copyId") return void (r.id && copy(String(r.id), "id"));
  if (a === "copyLink") return void (r.href && copy(P.absoluteUrl(r.href), "link"));
  if (r.fill) { input.value = r.fill; input.focus(); onInput(); return; }
  if (r.run) {
    if (r.run === "clearHistory") { local.history = []; saveHistory(); toast("Recent searches cleared"); input.value = ""; onInput(); return; }
    chrome.runtime.sendMessage({ type: "rx-open-page", page: r.run }).catch(() => {});
    close(); return;
  }
  const href = a === "inventory" || a === "trade" ? P.actionHref(r, a) : r.href;
  if (!href) return;
  const url = P.absoluteUrl(href);
  if (parsed.raw && !parsed.id) remember(parsed.raw);
  if (a === "newtab") { window.open(url, "_blank", "noopener"); toast("Opened in a new tab"); return; }
  close();
  location.assign(url);
}

function act(i: P.Intent) {
  const idx = activeIndex();
  const r = flat[idx];
  const set = (n: number) => { navigated = true; activeKey = flat[n]?.key ?? ""; draw(n); };
  switch (i) {
    case "down": return set(P.moveIndex(flat.length, idx, 1));
    case "up": return set(P.moveIndex(flat.length, idx, -1));
    case "nextGroup": return set(P.groupJump(groups, idx, 1));
    case "prevGroup": return set(P.groupJump(groups, idx, -1));
    case "close": return close();
    case "open":
      if (r) return doAction("open", r);
      if (parsed.text.length >= P.NETWORK_MIN_LEN && parsed.prefix !== ">") { // nothing matched: hand over to Roblox's own results page
        const to = P.seeAllHref(PREFIX_GROUP[parsed.prefix ?? ""] ?? "games", parsed.text);
        if (to) { close(); location.assign(P.absoluteUrl(to)); }
      }
      return;
    case "newtab": return void (r && doAction("newtab", r));
    default: return void (r && doAction(i, r));
  }
}

// ── window ────────────────────────────────────────────────────────────────────
function build() {
  injectStyle("rx-ps-css", CSS);
  input = h("input", {
    class: "rx-ps-in", type: "text", role: "combobox", autocomplete: "off", spellcheck: "false", autocapitalize: "off",
    "aria-label": "Search Roblox", "aria-expanded": "true", "aria-controls": "rx-ps-list", "aria-autocomplete": "list",
    placeholder: "Search people, experiences, items, communities, pages…", maxlength: "100",
  });
  modeEl = h("span", { class: "rx-ps-mode", "aria-hidden": "true" });
  listEl = h("div", { class: "rx-ps-list", id: "rx-ps-list", role: "listbox", "aria-label": "Search results" });
  statusEl = h("div", { class: "rx-ps-status", role: "status", "aria-live": "polite" });
  srEl = h("div", { class: "rx-ps-sr", role: "status", "aria-live": "polite" });
  const foot = h("div", { class: "rx-ps-foot" }, h("span", null, "↑↓ move"), h("span", null, "Tab next group"), h("span", null, "Enter open"),
    h("span", null, "Ctrl+Enter new tab"), h("span", null, "Alt+C copy id · Alt+L copy link"), statusEl);
  const box = h("div", { class: "rx-ps-box", role: "dialog", "aria-modal": "true", "aria-label": "Power Search" },
    h("div", { class: "rx-ps-top" }, magnifier(), input, modeEl, h("span", { class: "rx-ps-esc", "aria-hidden": "true" }, "Esc")),
    listEl, foot, srEl);
  root = h("div", { class: "rx-ps-ov", hidden: true }, box);
  root.addEventListener("mousedown", (e) => { if (e.target === root) close(); });
  // everything typed here stays here: Roblox's own page shortcuts must not see it
  for (const t of ["keyup", "keypress"] as const) root.addEventListener(t, (e) => e.stopPropagation());
  root.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.shiftKey && e.key === "Delete") { const r = flat[activeIndex()]; if (r?.kind === "history") { e.preventDefault(); forget(r.title); } return; }
    const i = P.keyIntent(e);
    if (!i) return;
    e.preventDefault();
    act(i);
  });
  input.addEventListener("input", onInput);
  document.body.append(root);
}

let debounce = 0;
function onInput() {
  const my = ++seq;
  cancelNetwork();
  clearTimeout(debounce);
  parsed = P.parseQuery(input.value);
  pool.clear(); srcState.clear(); limitedNote = false;
  navigated = false; activeKey = ""; order = [];
  // cached answers appear at once; real requests wait for the typing to pause
  const need = P.enabledSources(parsed, cfg.sources);
  for (const s of need) { const hit = caches[s].get(P.fold(parsed.text)); if (hit) { pool.set(s, hit); srcState.set(s, "done"); } }
  render();
  if (need.length) debounce = window.setTimeout(() => { if (my === seq) runNetwork(my); }, 200);
}

async function open() {
  if (isOpen) { input.focus(); input.select(); return; }
  if (!root) build();
  isOpen = true;
  prevFocus = document.activeElement;
  sessionId = crypto.randomUUID();
  root!.hidden = false;
  input.value = "";
  parsed = P.parseQuery("");
  render();
  input.focus();
  await loadLocal(); // storage is read once per open; then the suggestions fill in
  if (isOpen) render();
}

function close() {
  if (!isOpen) return;
  isOpen = false; seq++;
  cancelNetwork(); clearTimeout(debounce);
  root!.hidden = true;
  (prevFocus as HTMLElement | null)?.focus?.();
}

// ── always-on parts (cheap) ───────────────────────────────────────────────────
function onGlobalKey(e: KeyboardEvent) {
  if (!cfg.on || !P.matchesCombo(e, cfg.combo)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  void open();
}

function mountButton(tries = 0) {
  if (!cfg.on || !cfg.button) { document.getElementById("rx-ps-btn")?.remove(); return; }
  if (document.getElementById("rx-ps-btn")) return;
  const host = document.querySelector("#right-navigation-header");
  if (!host) { if (tries < 3) setTimeout(() => mountButton(tries + 1), 900 * (tries + 1)); return; }
  injectStyle("rx-ps-btn-css", BTN_CSS);
  const keys = ({ "ctrl+k": "Ctrl+K", "alt+k": "Alt+K", "ctrl+/": "Ctrl+/" } as Record<string, string>)[cfg.shortcut];
  const b = h("button", { id: "rx-ps-btn", class: "rx-ps-btn", type: "button", title: keys ? `Power Search (${keys})` : "Power Search", "aria-label": "Power Search", onclick: () => void open() }, magnifier());
  const search = host.querySelector(":scope > .navbar-search");
  if (search) search.after(b); else host.prepend(b); // right of Roblox's own search box
}

window.addEventListener("keydown", onGlobalKey, true); // the only always-on cost besides the button; ignores everything but the chosen combo
loadSettings().then((s) => {
  cfg = cfgOf(s);
  mountButton();
  watchSettings((n) => { cfg = cfgOf(n); mountButton(); });
});
