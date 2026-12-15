// Server browser on /games/:placeId/*. Lazy: nothing is fetched until the panel is on screen or a quick action is clicked,
// because Roblox rate-limits the public server list to 3 requests per minute. Every list is sorted/filtered client-side
// from pages already fetched; one user action never makes more than one request to that endpoint.
// Adapted from RoValra (GPL-3.0) content/features/games/serverlist/recentservers.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/pinPrivateServers.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/hidePrivateServers.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { deferToRoGold } from "../shared/coexist";
import { ApiError, getServers, getJoinableServers, getFriendServers, getGamePrivateServers } from "../shared/api";
import * as S from "../shared/servers";

const CSS = `
#rx-servers{margin:0 0 18px;padding:14px;border-radius:var(--rx-radius,12px);background:var(--color-surface-100,#f5f5f7);color:var(--color-content-default,#333)}
#rx-servers .rx-bar{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin-bottom:10px}
#rx-servers h3{margin:0;font-size:17px;font-weight:700;color:var(--color-content-emphasis,inherit)}
#rx-servers h4{margin:12px 0 4px;font-size:14px;font-weight:700;display:flex;align-items:center;gap:8px;color:var(--color-content-emphasis,inherit)}
#rx-servers .rx-sp{flex:1}
#rx-servers select,#rx-servers button,#rx-quick button{font:600 13px system-ui,sans-serif;color:inherit;background:var(--color-surface-200,#fff);border:1px solid var(--color-common-heavy-divider,rgba(128,128,128,.4));border-radius:8px;padding:5px 10px;cursor:pointer}
#rx-servers button:hover:not(:disabled),#rx-quick button:hover:not(:disabled){border-color:var(--color-selection-start,#335fff)}
#rx-servers button:disabled,#rx-quick button:disabled{opacity:.5;cursor:default}
#rx-servers button.rx-on{border-color:var(--color-selection-start,#335fff);color:var(--color-selection-start,#335fff)}
#rx-servers button.rx-link{border:0;background:none;padding:0 4px;font-weight:600;opacity:.75;text-decoration:underline}
#rx-servers label{font-size:13px;display:flex;gap:5px;align-items:center;cursor:pointer}
#rx-servers input.rx-num,#rx-quick input.rx-num{width:54px;font:13px system-ui,sans-serif;padding:4px 6px;border-radius:8px;border:1px solid var(--color-common-heavy-divider,rgba(128,128,128,.4));background:var(--color-surface-200,#fff);color:inherit}
#rx-servers .rx-filters{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;margin:-2px 0 8px}
#rx-servers .rx-row{display:grid;grid-template-columns:78px 1fr 64px 64px 170px 74px;gap:10px;align-items:center;padding:7px 0;border-top:1px solid var(--color-common-divider,rgba(128,128,128,.2));font-size:13px}
#rx-servers .rx-row.rx-friend{background:linear-gradient(90deg,rgba(51,95,255,.10),transparent 60%)}
#rx-servers .rx-count{font-weight:700;font-variant-numeric:tabular-nums}
#rx-servers .rx-meter{height:6px;border-radius:3px;background:var(--color-surface-300,#ddd);overflow:hidden}
#rx-servers .rx-meter i{display:block;height:100%;background:var(--color-selection-start,#335fff)}
#rx-servers .rx-fr{display:block;margin-top:4px;font-size:12px;font-weight:600;color:var(--color-selection-start,#335fff)}
#rx-servers .rx-ping,#rx-servers .rx-fps{font-variant-numeric:tabular-nums}
#rx-servers .rx-good{color:#2e9e4f}#rx-servers .rx-mid{color:#c98a00}#rx-servers .rx-bad{color:#d6453d}
#rx-servers .rx-chips{display:flex;flex-wrap:wrap;gap:4px}
#rx-servers .rx-chip{font-size:11px;font-weight:700;line-height:1;padding:3px 7px;border-radius:999px;border:1px solid transparent;white-space:nowrap}
#rx-servers .rx-chip.good{background:rgba(46,158,79,.16);color:#2e9e4f;border-color:rgba(46,158,79,.5)}
#rx-servers .rx-chip.ok{background:rgba(201,138,0,.16);color:#b47c00;border-color:rgba(201,138,0,.5)}
#rx-servers .rx-chip.poor,#rx-servers .rx-chip.warn{background:rgba(214,69,61,.16);color:#d6453d;border-color:rgba(214,69,61,.55)}
#rx-servers .rx-chip.info{background:var(--color-surface-300,#ddd);color:inherit;opacity:.85}
#rx-servers a.rx-join,#rx-servers a.rx-go{background:var(--color-selection-start,#335fff);color:#fff!important;text-decoration:none;border-radius:8px;padding:5px 14px;font-weight:700;text-align:center}
#rx-servers a.rx-go.alt{background:var(--color-surface-300,#ddd);color:inherit!important}
#rx-servers .rx-msg{padding:6px 0 10px;opacity:.75}
#rx-servers .rx-sub{margin:10px 0 4px;padding:8px 10px;border-radius:10px;background:var(--color-surface-200,rgba(128,128,128,.12))}
#rx-servers .rx-sub .rx-row{border-top:0;padding:5px 0}
#rx-servers .rx-line{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;padding:5px 0;font-size:13px}
#rx-servers .rx-line b{font-weight:700}
#rx-servers .rx-line.rx-pinned{font-weight:600}
#rx-servers .rx-dim{opacity:.6}
#rx-quick{display:grid;grid-template-columns:1fr 1fr;gap:6px;align-items:center;margin:8px 0 0}
#rx-quick #rx-q-random{grid-column:1/-1}
#rx-quick .rx-qmsg{grid-column:1/-1;font-size:12px;opacity:.8;min-height:14px}
#rx-quick label{font-size:12px;display:flex;gap:5px;align-items:center;white-space:nowrap}
@media (max-width:560px){#rx-servers .rx-row{grid-template-columns:64px 1fr auto}#rx-servers .rx-fps,#rx-servers .rx-ping,#rx-servers .rx-chips{display:none}}
`;

const placeId = Number(/\/games\/(\d+)/.exec(location.pathname)?.[1] ?? 0);
const PREFS_KEY = "rx.servers.prefs";
const STALE_MS = 90_000; // a quick action re-fetches a list older than this (the cache in api.ts is 60 s)

// ── shared store (the panel and the quick buttons read the same data) ────────────────────────────────
type Kind = "Asc" | "Desc" | "Open";
type List = { servers: S.Srv[]; cursor: string | null; loaded: boolean; at: number };
const lists: Record<Kind, List> = { Asc: blank(), Desc: blank(), Open: blank() };
function blank(): List { return { servers: [], cursor: null, loaded: false, at: 0 }; }
let friendServers: S.FriendServer[] = [];
let blockedUntil = 0;
let busy = false;
let opts = { recent: true, health: true, friends: true, privates: true };
const listeners = new Set<() => void>(); // full re-render (data or busy state changed)
const ticks = new Set<() => void>(); // cheap once-a-second update while Roblox's cooldown runs
const notify = () => listeners.forEach((f) => f());
const poolAll = (): S.Srv[] => [lists.Asc.servers, lists.Desc.servers, lists.Open.servers, friendServers].reduce<S.Srv[]>((a, b) => S.mergeServers(a, b), []);
const loggedIn = () => !!document.querySelector('meta[name="user-data"]');

let tick = 0;
function block(sec: number) {
  blockedUntil = Date.now() + Math.max(1, sec) * 1000;
  clearInterval(tick);
  tick = window.setInterval(() => {
    if (Date.now() >= blockedUntil) { clearInterval(tick); notify(); } else ticks.forEach((f) => f());
  }, 1000);
  notify();
}
const cooldownLeft = () => Math.max(0, Math.ceil((blockedUntil - Date.now()) / 1000));
const coolMsg = () => `Roblox limits server lookups. Try again in ${cooldownLeft()}s.`;

/** ONE request to the public list. Throws ApiError; a 429 also starts the shared cooldown. */
async function fetchList(kind: Kind, fresh: boolean): Promise<void> {
  const L = lists[kind];
  const cursor = !fresh && L.cursor ? L.cursor : "";
  try {
    const r = kind === "Open" ? await getJoinableServers(placeId, "Desc", cursor) : await getServers(placeId, kind, cursor);
    const rows = S.normalizeServers(r.data);
    L.servers = cursor ? S.mergeServers(L.servers, rows) : rows;
    L.cursor = r.nextPageCursor ?? null; L.loaded = true; L.at = Date.now();
  } catch (e) {
    if (e instanceof ApiError && e.status === 429) block(e.retryAfter);
    throw e;
  }
  notify();
}

async function loadFriends(): Promise<void> {
  if (!opts.friends || !loggedIn()) return;
  try { friendServers = S.normalizeFriendServers((await getFriendServers(placeId)).data); }
  catch { friendServers = []; } // logged out (401), limited or changed: just no friend marks
  notify();
}

// ── local data (chrome.storage.local, this device only) ──────────────────────────────────────────────
async function rememberJoin(serverId: string) {
  if (!opts.recent) return;
  try {
    const got = await chrome.storage.local.get(S.RECENT_KEY);
    await chrome.storage.local.set({ [S.RECENT_KEY]: S.addRecent(S.normalizeRecent(got[S.RECENT_KEY]), placeId, serverId, Date.now()) });
  } catch { /* storage unavailable: joining still works */ }
}
/** A click joins: remember the server, then open Roblox's normal join link. Never called without a click. */
async function go(serverId: string, url = S.joinUrl(placeId, serverId)) {
  await rememberJoin(serverId);
  location.href = url;
}
function joinLink(s: { id: string }, cls = "rx-join", label = "Join"): HTMLAnchorElement {
  return h("a", { class: cls, href: S.joinUrl(placeId, s.id), onclick: (e: MouseEvent) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // let new-tab clicks through
    e.preventDefault(); void go(s.id);
  } }, label);
}

// ── quick actions ────────────────────────────────────────────────────────────────────────────────────
type Quick = "random" | "smallest" | "emptiest" | "fullest";
const fresh = (k: Kind) => lists[k].loaded && Date.now() - lists[k].at < STALE_MS;
const hasRoom = (xs: S.Srv[]) => xs.some((s) => s.max - s.playing >= 1);

/** Which single list (if any) must be fetched before this action can answer, and what it can answer with from what is loaded. */
function plan(kind: Quick, n: number): { need: { kind: Kind; fresh: boolean } | null; pick: S.Srv | null } {
  switch (kind) {
    case "random": {
      const pick = S.pickRandom(poolAll());
      return { pick, need: pick ? null : { kind: "Open", fresh: true } };
    }
    case "smallest": case "emptiest": {
      const k = kind === "smallest" ? 1 : n;
      if (!lists.Asc.loaded) return { pick: null, need: { kind: "Asc", fresh: true } };
      const pick = S.pickEmptiest(lists.Asc.servers, k); // Asc pages start at the emptiest server, so a hit in them is exact
      if (pick || !lists.Asc.cursor) return { pick, need: null };
      return { pick: null, need: { kind: "Asc", fresh: false } }; // nothing with enough players in the pages loaded so far: ask for the next page
    }
    case "fullest": {
      const exact = lists.Open.loaded || (lists.Desc.loaded && hasRoom(lists.Desc.servers)); // Desc is sorted by players, so its first non-full row is the answer
      const pick = exact ? S.pickFullestWithRoom(S.mergeServers(lists.Desc.servers, lists.Open.servers)) : null;
      return { pick, need: exact ? null : { kind: "Open", fresh: true } };
    }
  }
}

async function quickJoin(kind: Quick, n: number, say: (m: string) => void) {
  if (busy) return;
  busy = true; notify();
  try {
    let p = plan(kind, n);
    // stale data is refreshed (still one request); when Roblox says wait, stale data is better than nothing
    if (!p.need && p.pick && cooldownLeft() === 0) {
      const src: Kind = kind === "smallest" || kind === "emptiest" ? "Asc" : kind === "fullest" ? (lists.Open.loaded ? "Open" : "Desc") : "Open";
      const stale = kind === "random" ? !(["Asc", "Desc", "Open"] as Kind[]).some(fresh) : !fresh(src);
      if (stale) p = { pick: null, need: { kind: src, fresh: true } };
    }
    if (p.need) {
      if (cooldownLeft() > 0) { say(coolMsg()); if (!p.pick) return; }
      else {
        say("Looking up servers…");
        await fetchList(p.need.kind, p.need.fresh);
        p = plan(kind, n); // the one request is spent: answer from what is loaded now
      }
    }
    if (!p.pick) {
      say(kind === "emptiest" ? `No loaded server has ${n}+ players with room. Open the server browser and press Load more.`
        : kind === "random" || kind === "fullest" ? "Roblox lists no server with room right now." : "No server with room found.");
      return;
    }
    say(`Joining a ${p.pick.playing} / ${p.pick.max} server…`);
    await go(p.pick.id);
  } catch (e) {
    say(e instanceof ApiError && e.status === 429 ? coolMsg() : "Couldn't load servers.");
  } finally { busy = false; notify(); }
}

function mountQuick(anchor: HTMLElement) {
  const nKey = "rx.servers.n";
  let n = 3;
  try { n = Math.min(99, Math.max(1, Number(localStorage.getItem(nKey)) || 3)); } catch { /* ignore */ }
  const msg = h("div", { class: "rx-qmsg", "aria-live": "polite" });
  const nIn = h("input", { class: "rx-num", type: "text", inputmode: "numeric", value: String(n), "aria-label": "Minimum players", title: "Minimum players for Join emptiest",
    oninput: () => { const v = S.parseCount(nIn.value); if (v) { n = Math.min(99, v); try { localStorage.setItem(nKey, String(n)); } catch { /* ignore */ } } } });
  const mk = (id: string, label: string, title: string, kind: Quick) =>
    h("button", { id, type: "button", title, onclick: () => void quickJoin(kind, n, (m) => { msg.textContent = m; }) }, label);
  const btns = [
    mk("rx-q-random", "Random server", "Join a random server that has room (laggy ones are skipped when others exist)", "random"),
    mk("rx-q-small", "Join smallest", "Join the server with the fewest players that still has room", "smallest"),
    mk("rx-q-empty", "Join emptiest", "Join the emptiest server that has at least the number of players on the right", "emptiest"),
    mk("rx-q-full", "Join fullest", "Join the fullest server that still has room", "fullest"),
  ];
  const bar = h("div", { id: "rx-quick", role: "group", "aria-label": "Roxtra quick join" }, btns[0], btns[1], btns[3], btns[2],
    h("label", null, "at least", nIn, "players"), msg);
  const sync = () => {
    const left = cooldownLeft();
    for (const b of btns) b.disabled = busy || left > 0;
    if (left > 0) msg.textContent = coolMsg(); else if (msg.textContent?.startsWith("Roblox limits")) msg.textContent = "";
  };
  listeners.add(sync); ticks.add(sync);
  anchor.after(bar);
}

// ── panel ────────────────────────────────────────────────────────────────────────────────────────────
type Prefs = { sort: S.SortKey; hideFull: boolean; hideNearEmpty: boolean; hideLaggy: boolean; min: string; max: string; friendsOnly: boolean };
const DEFAULT_PREFS: Prefs = { sort: "fewest", hideFull: false, hideNearEmpty: false, hideLaggy: false, min: "", max: "", friendsOnly: false };
function loadPrefs(): Prefs {
  try {
    const o = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Partial<Prefs>;
    const sorts: S.SortKey[] = ["fewest", "most", "ping", "fps", "health"];
    return { ...DEFAULT_PREFS, ...o, sort: sorts.includes(o.sort as S.SortKey) ? (o.sort as S.SortKey) : "fewest" };
  } catch { return { ...DEFAULT_PREFS }; }
}

function mount(host: HTMLElement) {
  injectStyle("roxtra-servers", CSS);
  const p = loadPrefs();
  let note = "";
  let recent: S.RecentState = {};
  let priv: { rows: S.PrivRow[]; state: S.PrivateState; loaded: boolean; open: boolean; showHidden: boolean } = { rows: [], state: { pinned: [], hidden: [] }, loaded: false, open: false, showHidden: false };

  const save = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* ignore */ } };
  const list = h("div", { id: "rx-list" });
  const status = h("div", { class: "rx-msg" });
  const friendBox = h("div", { id: "rx-friends-box" });
  const recentBox = h("div", { id: "rx-recent-box" });
  const privBox = h("div", { id: "rx-priv-box" });
  const refresh = h("button", { id: "rx-refresh", type: "button", onclick: () => void load(true) }, "Refresh");
  const more = h("button", { id: "rx-more", type: "button", onclick: () => void load(false) }, "Load more");
  const orderKind = (): Kind => (p.sort === "most" ? "Desc" : p.sort === "fewest" ? "Asc" : lists.Desc.loaded && !lists.Asc.loaded ? "Desc" : "Asc");

  const sortSel = h("select", { id: "rx-sort", "aria-label": "Sort servers", onchange: () => {
    p.sort = sortSel.value as S.SortKey; save();
    // fewest/most are Roblox's own orders (one request, cached 60 s); ping, fps and health sort the pages already loaded
    const own = p.sort === "fewest" || p.sort === "most";
    if (own && !fresh(orderKind())) void load(true); else render();
  } },
    [["fewest", "Fewest players"], ["most", "Most players"], ["ping", "Best ping"], ["fps", "Best fps"], ["health", "Best health"]].map(([v, l]) => h("option", { value: v, selected: v === p.sort }, l)));
  const cb = (id: string, label: string, key: "hideFull" | "hideNearEmpty" | "hideLaggy" | "friendsOnly", title = "") => {
    const i = h("input", { id, type: "checkbox", checked: p[key], onchange: () => { p[key] = i.checked; save(); render(); } });
    return { i, el: h("label", { title }, i, label) };
  };
  const full = cb("rx-hide-full", "Hide full", "hideFull"), empty = cb("rx-hide-empty", "Hide near-empty", "hideNearEmpty", "10% of capacity or fewer players"),
    laggy = cb("rx-hide-laggy", "Hide laggy", "hideLaggy", "Server fps or ping is bad"), fonly = cb("rx-friends-only", "Friends only", "friendsOnly");
  fonly.el.style.display = "none";
  const numIn = (id: string, ph: string, key: "min" | "max") => h("input", { id, class: "rx-num", type: "text", inputmode: "numeric", placeholder: ph, "aria-label": `${ph} players`, value: p[key],
    oninput: (e: Event) => { p[key] = (e.target as HTMLInputElement).value.trim(); save(); render(); } });
  const privBtn = h("button", { id: "rx-priv-btn", type: "button", onclick: () => void togglePrivate() }, "Private servers");
  const filters = h("div", { class: "rx-filters" }, full.el, ...(opts.health ? [empty.el, laggy.el] : []),
    h("label", null, "Players", numIn("rx-min", "Min", "min"), "to", numIn("rx-max", "Max", "max")), fonly.el);
  const root = h("section", { id: "rx-servers" },
    h("div", { class: "rx-bar" }, h("h3", null, "Server browser"), h("span", { class: "rx-sp" }), sortSel, ...(opts.privates && loggedIn() ? [privBtn] : []), refresh),
    filters, status, friendBox, recentBox, privBox, list, h("div", { style: { marginTop: "8px" } }, more));

  const filtersNow = (): S.Filters => ({
    hideFull: p.hideFull, hideNearEmpty: opts.health && p.hideNearEmpty, hideLaggy: opts.health && p.hideLaggy,
    min: S.parseCount(p.min), max: S.parseCount(p.max), friendIds: p.friendsOnly && friendServers.length ? S.friendIdSet(friendServers) : null,
  });
  /** fewest = Roblox's ascending pages; most = descending pages (+ any "with room" pages); other sorts use everything loaded */
  const source = (): S.Srv[] =>
    p.sort === "fewest" ? lists.Asc.servers : p.sort === "most" ? S.mergeServers(lists.Desc.servers, lists.Open.servers) : poolAll();
  let fmap = new Map<string, string[]>();

  function row(s: S.Srv, friends?: string[]): HTMLElement {
    const pct = Math.min(100, Math.round((s.playing / s.max) * 100));
    const hl = S.health(s);
    const cls = (l: S.Level) => (l === "good" ? "rx-good" : l === "ok" ? "rx-mid" : l === "poor" ? "rx-bad" : "");
    const fill = S.fillState(s);
    const chips: HTMLElement[] = [];
    if (opts.health) {
      if (hl.level !== "unknown") chips.push(h("span", { class: `rx-chip ${hl.level}`, title: `fps ${s.fps != null ? Math.round(s.fps) : "?"} (60 is perfect), ping ${s.ping != null ? Math.round(s.ping) : "?"} ms. Colour = the worse of the two. Hint only.` }, hl.level === "good" ? "Good" : hl.level === "ok" ? "OK" : "Poor"));
      if (hl.laggy) chips.push(h("span", { class: "rx-chip warn", title: `Laggy: server fps under ${S.FPS_LAGGY}, ping over ${S.PING_LAGGY} ms, or both weak (fps under ${S.FPS_OK} and ping over ${S.PING_OK} ms).` }, "Laggy"));
      if (fill === "almost-full") chips.push(h("span", { class: "rx-chip info", title: "90% full or more" }, "Almost full"));
      if (fill === "near-empty") chips.push(h("span", { class: "rx-chip info", title: "10% of capacity or fewer players: may close soon" }, "Near empty"));
    }
    const fnames = friends ?? fmap.get(s.id);
    return h("div", { class: "rx-row" + (fnames?.length ? " rx-friend" : ""), "data-id": s.id },
      h("span", { class: "rx-count" }, `${s.playing} / ${s.max}`),
      h("div", null, h("div", { class: "rx-meter" }, h("i", { style: { width: `${pct}%` } })),
        fnames?.length ? h("span", { class: "rx-fr" }, `Friends: ${S.friendLabel(fnames)}`) : null),
      h("span", { class: "rx-ping " + cls(hl.ping) }, s.ping != null ? `${Math.round(s.ping)} ms` : "-"),
      h("span", { class: "rx-fps " + cls(hl.fps) }, s.fps != null ? `${Math.round(s.fps)} fps` : "-"),
      h("span", { class: "rx-chips" }, chips),
      S.isFull(s) ? h("span", { style: { opacity: ".6" } }, "Full") : joinLink(s));
  }

  function renderFriends() {
    if (!friendServers.length) { friendBox.replaceChildren(); fonly.el.style.display = "none"; return; }
    fonly.el.style.display = "";
    const rows = friendServers.slice(0, 10).map((f) => row(f, f.friends.map((x) => x.name)));
    friendBox.replaceChildren(h("div", { class: "rx-sub", id: "rx-friends" }, h("h4", null, `Friends' servers (${friendServers.length})`), ...rows));
  }

  function renderRecent() {
    const entries = opts.recent ? recent[String(placeId)] ?? [] : [];
    if (!entries.length) { recentBox.replaceChildren(); return; }
    const now = Date.now();
    const lines = S.recentRows(entries, poolAll()).slice(0, 8).map((r) => h("div", { class: "rx-line", "data-id": r.id },
      h("span", null, `Joined ${S.agoText(now, r.t)}`), h("span", { class: "rx-dim" }, `server ${r.id.slice(0, 8)}`),
      r.live ? [h("b", null, `${r.live.playing} / ${r.live.max} now`), S.isFull(r.live) ? h("span", { class: "rx-dim" }, "full right now") : joinLink(r.live, "rx-go", "Rejoin")]
        : h("span", { class: "rx-dim", title: "Roxtra only offers Rejoin while the server is in the lists it has loaded" }, "not in the loaded servers"),
      h("button", { class: "rx-link", type: "button", "aria-label": "Forget this server", onclick: () => void forget(r.id) }, "forget")));
    recentBox.replaceChildren(h("div", { class: "rx-sub", id: "rx-recent" },
      h("h4", null, "Recent servers", h("button", { class: "rx-link", type: "button", id: "rx-recent-clear", onclick: () => void forget() }, "clear")), ...lines));
  }
  async function forget(serverId?: string) {
    try {
      const got = await chrome.storage.local.get(S.RECENT_KEY);
      recent = S.removeRecent(S.normalizeRecent(got[S.RECENT_KEY]), placeId, serverId);
      await chrome.storage.local.set({ [S.RECENT_KEY]: recent });
    } catch { /* ignore */ }
    renderRecent();
  }

  function render() {
    fmap = new Map(friendServers.map((f) => [f.id, f.friends.map((x) => x.name)]));
    const v = S.sortServers(S.filterServers(source(), filtersNow()), p.sort);
    const loaded = source().length;
    list.replaceChildren(...v.slice(0, 200).map((s) => row(s)));
    const f = filtersNow();
    let hint = "";
    if (loaded && !v.length) {
      hint = f.min != null && f.max != null && f.min > f.max ? "Min is above max, so nothing can match."
        : source().every(S.isFull) && p.hideFull ? "Every loaded server is full. Try Join fullest (it asks Roblox for servers with room)."
        : "No loaded server matches the filters.";
    }
    status.textContent = cooldownLeft() > 0 ? coolMsg() : note || hint || (loaded ? `${v.length} shown · ${loaded} loaded` : "");
    const k = orderKind();
    more.style.display = lists[k].cursor ? "" : "none";
    lockButtons();
    renderFriends(); renderRecent(); renderPrivate();
  }
  const lockButtons = () => { refresh.disabled = more.disabled = busy || cooldownLeft() > 0; };
  listeners.add(render);
  ticks.add(() => { status.textContent = coolMsg(); lockButtons(); });

  async function load(isFresh: boolean) {
    if (busy) return;
    busy = true; note = ""; notify();
    status.textContent = "Loading servers…";
    try {
      const k = orderKind();
      await fetchList(k, isFresh || !lists[k].loaded);
      if (isFresh) await loadFriends();
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 429)) note = "Couldn't load servers.";
    } finally { busy = false; notify(); }
  }

  // ── private servers: local pin / hide ──
  async function togglePrivate() {
    priv.open = !priv.open;
    privBtn.classList.toggle("rx-on", priv.open);
    if (priv.open && !priv.loaded) {
      try {
        const got = await chrome.storage.local.get(S.PRIVATE_KEY);
        priv.state = S.normalizePrivate(got[S.PRIVATE_KEY]);
        priv.rows = S.normalizePrivateRows((await getGamePrivateServers(placeId)).data);
        priv.loaded = true;
      } catch (e) {
        priv.open = false; privBtn.classList.remove("rx-on");
        if (e instanceof ApiError && e.status === 429) block(e.retryAfter); else note = "Couldn't load private servers (are you signed in?).";
      }
    }
    render();
  }
  async function saveState(next: S.PrivateState) {
    priv.state = next;
    try { await chrome.storage.local.set({ [S.PRIVATE_KEY]: next }); } catch { /* ignore */ }
    renderPrivate();
  }
  function renderPrivate() {
    if (!priv.open || !priv.loaded) { privBox.replaceChildren(); return; }
    const { shown, hidden } = S.arrangePrivate(priv.rows, priv.state);
    const line = (r: S.PrivRow, isHidden: boolean) => h("div", { class: "rx-line" + (priv.state.pinned.includes(r.id) ? " rx-pinned" : ""), "data-pid": r.id },
      priv.state.pinned.includes(r.id) ? h("span", { class: "rx-chip info" }, "Pinned") : null,
      h("b", null, r.name), r.owner ? h("span", { class: "rx-dim" }, `by ${r.owner}`) : null,
      h("span", null, r.max ? `${r.playing} / ${r.max}` : `${r.playing} playing`),
      r.accessCode && !isHidden ? h("a", { class: "rx-go", href: S.privateJoinUrl(placeId, r.accessCode), title: "Opens Roblox's join link for this private server" }, "Join") : null,
      isHidden ? null : h("button", { type: "button", class: "rx-pin", onclick: () => void saveState(S.togglePin(priv.state, r.id)) }, priv.state.pinned.includes(r.id) ? "Unpin" : "Pin"),
      h("button", { type: "button", class: "rx-hide", onclick: () => void saveState(S.toggleHide(priv.state, r.id)) }, isHidden ? "Unhide" : "Hide"));
    privBox.replaceChildren(h("div", { class: "rx-sub", id: "rx-private" },
      h("h4", null, `Private servers (${shown.length})`,
        hidden.length ? h("button", { class: "rx-link", type: "button", id: "rx-show-hidden", onclick: () => { priv.showHidden = !priv.showHidden; renderPrivate(); } }, priv.showHidden ? "hide the hidden" : `${hidden.length} hidden: show`) : null),
      ...(shown.length ? shown.map((r) => line(r, false)) : [h("div", { class: "rx-msg" }, priv.rows.length ? "Everything is hidden." : "No private servers listed for you on this game.")]),
      ...(priv.showHidden ? hidden.map((r) => line(r, true)) : []),
      h("div", { class: "rx-dim", style: { fontSize: "12px", marginTop: "4px" } }, "Pin and Hide are stored on this device only. Roblox's own list is not changed.")));
  }

  host.prepend(root);
  full.i.checked = p.hideFull; empty.i.checked = p.hideNearEmpty; laggy.i.checked = p.hideLaggy; fonly.i.checked = p.friendsOnly;
  chrome.storage.local.get(S.RECENT_KEY).then((g) => { recent = S.normalizeRecent(g[S.RECENT_KEY]); render(); }).catch(() => {});
  // Fetch only once the panel is actually on screen (the Servers tab is hidden until clicked).
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { io.disconnect(); void load(true); }
  });
  io.observe(root);
}

loadSettings().then(async (s: Settings) => {
  if (!s["servers.enabled"] || !placeId) return;
  if (await deferToRoGold(s)) return;
  opts = { recent: !!s["servers.recent"], health: !!s["servers.health"], friends: !!s["servers.friends"], privates: !!s["servers.private"] };
  if (s["servers.quick"]) {
    void waitFor<HTMLElement>("#game-details-play-button-container", 15000).then((el) => { if (el) mountQuick(el); });
  }
  const host = await waitFor<HTMLElement>("#game-instances", 15000);
  if (host) mount(host);
});
