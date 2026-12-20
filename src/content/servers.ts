// Server browser on /games/:placeId/*. Lazy: nothing is fetched until the panel is on screen or a quick action is clicked,
// because Roblox rate-limits the public server list to 3 requests per minute. Every list is sorted/filtered client-side
// from pages already fetched; one user action never makes more than one request to that endpoint.
// Adapted from RoValra (GPL-3.0) content/features/games/serverlist/recentservers.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/pinPrivateServers.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/hidePrivateServers.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-210.js (region cell + queue position ~9819-9860, probe ~8190; Random Server ~12470, 26458; private server quick options 29440-29860, friends preview 31705-31785); src/main-1.js:112756-112800 + 145127 (Random Server Button, Default Server Join Mode); chunk-215.js:406-470 (vip-servers PATCH bodies)
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { icon } from "../shared/icons";
import { sectionHead } from "../shared/sectionHead";
import { ApiError, rbx, getServers, getJoinableServers, getFriendServers, getGamePrivateServers, getFriends } from "../shared/api";
import * as S from "../shared/servers";
import { readMine, writeMine } from "../shared/userData";
import { freshViewerId, viewerId } from "../shared/session";
import { ensureStyle, popAt } from "../shared/discoverUi";
import { joinGame, showLaunch } from "../shared/launch";

const CSS = `
#game-instances:has(#rx-servers) #rbx-public-running-games,#game-instances:has(#rx-servers)>.section-content-off{display:none}
#rx-servers{margin:0 0 12px;color:var(--rx-text)}
#rx-servers .rx-sec-head{margin:0 9px 6px;min-height:0}
#rx-servers .rx-sec-head>h2{font-size:18px}
#rx-servers .rx-bar{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;margin:0 9px;font-size:13px}
#rx-servers .rx-bar label{display:flex;gap:5px;align-items:center;cursor:pointer}
#rx-servers .rx-sec-head select,#rx-servers .rx-sec-head button:not(.rx-sec-icon),#rx-servers .rx-bar button,#rx-servers .rx-region button{font:600 13px var(--rx-font);color:inherit;background:var(--rx-surface-2);border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:4px 10px;cursor:pointer}
#rx-servers .rx-sec-head button:hover:not(:disabled),#rx-servers .rx-bar button:hover:not(:disabled),#rx-servers .rx-region button:hover:not(:disabled){border-color:var(--rx-emph)}
#rx-servers button:disabled{opacity:.5;cursor:default}
#rx-servers button.rx-on{border-color:var(--rx-emph);color:var(--rx-emph)}
#rx-servers button.rx-link,#rx-servers a.rx-link{border:0;background:none;padding:0;font:600 12px var(--rx-font);color:var(--rx-text-muted);text-decoration:underline;cursor:pointer}
#rx-servers input.rx-num,#rx-quick input.rx-num{width:54px;font:13px var(--rx-font);padding:4px 6px;border-radius:var(--rx-r2);border:1px solid var(--rx-line-strong);background:var(--rx-surface-2);color:inherit}
#rx-servers h3{margin:12px 9px 0;font-size:16px;font-weight:700;display:flex;align-items:center;gap:8px;color:var(--rx-text-strong)}
#rx-servers .rx-msg{margin:6px 9px 0;font-size:13px;color:var(--rx-text-muted);min-height:18px}
#rx-servers .rx-note{margin:0 9px;font-size:12px;color:var(--rx-text-muted)}
#rx-servers .server-meta-icons{gap:4px;margin:2px 0 6px}
#rx-servers .rx-chip{font-size:12px;font-weight:700;line-height:1;padding:3px 6px;border-radius:999px;border:1px solid transparent;white-space:nowrap;font-variant-numeric:tabular-nums}
#rx-servers .rx-chip.good{background:color-mix(in srgb,var(--rx-pos) 16%,transparent);color:var(--rx-pos);border-color:color-mix(in srgb,var(--rx-pos) 50%,transparent)}
#rx-servers .rx-chip.ok{background:color-mix(in srgb,var(--rx-warn) 16%,transparent);color:var(--rx-warn);border-color:color-mix(in srgb,var(--rx-warn) 50%,transparent)}
#rx-servers .rx-chip.poor,#rx-servers .rx-chip.warn{background:color-mix(in srgb,var(--rx-neg) 16%,transparent);color:var(--rx-neg);border-color:color-mix(in srgb,var(--rx-neg) 55%,transparent)}
#rx-servers .rx-chip.info{background:var(--rx-surface-3);color:inherit}
#rx-servers .rx-fr{margin:0 0 6px;font-weight:600;color:var(--rx-emph)}
#rx-servers .rx-acts{display:flex;gap:10px;margin-top:6px}
#rx-servers .rx-region{margin:0 0 6px;display:flex;flex-wrap:wrap;gap:4px 6px;align-items:center;font-size:12px;min-height:22px}
#rx-servers .rx-region button{font-size:12px;padding:2px 8px}
#rx-servers .rx-rg-val{font-weight:600;animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
#rx-servers .rx-rg-val.rx-unk{font-weight:500;color:var(--rx-text-muted)}
#rx-servers .rx-rgmsg{color:var(--rx-text-muted)}
#rx-servers .rx-confirm{margin:6px 0 0;padding:6px 8px;border-radius:var(--rx-r2);border:1px solid var(--rx-neg);font-size:12px}
#rx-servers .rx-confirm .rx-acts{margin-top:6px}#rx-servers .rx-regen,#rx-servers .rx-regen-yes{color:var(--rx-neg)}
#rx-servers .rx-sls{margin:0 9px 6px}#rx-servers .rx-sls h3{margin:12px 0 4px}
#rx-servers .rx-sl{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;padding:6px 0;border-top:1px solid var(--rx-line);font-size:13px}
#rx-servers .rx-sl-nm{flex:1;min-width:120px;font-weight:600}#rx-servers .rx-sl-nm small{font-weight:400;color:var(--rx-text-muted)}
#rx-servers .rx-sl-add{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:6px}
#rx-servers input.rx-link-in{flex:2;min-width:160px;font:13px var(--rx-font);padding:4px 8px;border-radius:var(--rx-r2);border:1px solid var(--rx-line-strong);background:var(--rx-surface-2);color:inherit}
#rx-servers input.rx-link-nm{flex:1;min-width:110px}
#rx-servers .rx-sls .rx-msg{margin:4px 0 0}
#game-details-play-button-container:has(#rx-quick-chev){flex-direction:row}
#game-details-play-button-container:has(#rx-quick-chev)>button:not(.rx-qb){flex:1;min-width:0;border-top-right-radius:0;border-bottom-right-radius:0}
#rx-quick-rand{order:8;flex:none;align-self:stretch;width:44px;display:flex;align-items:center;justify-content:center;border:0;border-left:1px solid rgb(0 0 0/.22);border-radius:0;cursor:pointer;padding:0}#rx-quick-rand:hover{box-shadow:inset 0 0 0 99px rgb(255 255 255/.1)}#rx-quick-rand:disabled{opacity:.6;cursor:default}
#rx-qstat{flex-basis:100%;order:10;margin:4px 0 0;font-size:12px;color:var(--rx-text-muted);text-align:center}#rx-qstat:empty{display:none}#game-details-play-button-container:has(#rx-qstat:not(:empty)){flex-wrap:wrap}
#rx-servers .server-id-text.rx-sid{all:unset;cursor:pointer;font-size:12px;color:var(--rx-text-muted)}#rx-servers .rx-sid:hover{text-decoration:underline}
#rx-servers .rx-psq{display:flex;flex-wrap:wrap;gap:2px 10px;margin:4px 0;font-size:12px}#rx-servers .rx-psq label{display:flex;gap:4px;align-items:center;cursor:pointer}
#rx-servers .rx-psf{display:flex;align-items:center;margin:2px 0 4px}#rx-servers .rx-psf img,#rx-servers .rx-psf span{width:22px;height:22px;border-radius:50%;margin-right:-5px;border:2px solid var(--rx-surface-1);background:var(--rx-surface-3);font:700 9px/18px var(--rx-font);text-align:center}
#rx-quick-chev{order:9;flex:none;align-self:stretch;width:40px;display:flex;align-items:center;justify-content:center;border:0;border-left:1px solid rgb(0 0 0/.22);border-radius:0 8px 8px 0;cursor:pointer;padding:0}
#rx-quick-chev:hover,#rx-quick-chev[aria-expanded=true]{box-shadow:inset 0 0 0 99px rgb(255 255 255/.1)}
#rx-quick-chev:focus-visible{outline:2px solid var(--rx-emph);outline-offset:2px}
#rx-quick-chev svg{transition:transform var(--rx-dur-1) var(--rx-ease)}#rx-quick-chev[aria-expanded=true] svg{transform:rotate(180deg)}
#rx-quick{width:280px}#rx-quick .rx-q-row{gap:6px}#rx-quick .rx-q-row>button{all:unset;cursor:pointer}#rx-quick .rx-q-row>button:disabled{cursor:default}
#rx-quick .rx-q-row input.rx-num{width:40px;flex:none;text-align:center;padding:3px 4px}
#rx-quick .rx-qmsg{padding:4px 12px 2px;font-size:12px;color:var(--rx-text-muted)}#rx-quick .rx-qmsg:empty{display:none}
`;

const placeId = Number(/\/games\/(\d+)/.exec(location.pathname)?.[1] ?? 0);
const fmtDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
/** Subscription details of the viewer's own private servers (renewal date, invite link). null = Roblox did not answer; undefined = not asked yet. */
const vipCache = new Map<string, S.VipDetails | null>();
async function vipDetails(id: string, fresh = false): Promise<S.VipDetails | null> {
  if (!fresh && vipCache.has(id)) return vipCache.get(id)!;
  // Fresh: api.ts must not serve a stale body after a regenerate; this module keeps its own cache instead
  const d = S.normalizeVipDetails(await rbx<unknown>(`https://games.roblox.com/v1/vip-servers/${id}`, { fresh: true, retry429: false }).catch(() => null));
  vipCache.set(id, d);
  return d;
}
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
let opts = { recent: true, health: true, friends: true, privates: true, region: true, psRegen: false, regionAuto: true, random: true, joinMode: "roblox", psQuick: false, psFriends: true };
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

// ── server region (ONE gamejoin join-info request per server: on screen, capped per page, or a click; see shared/servers.ts) ────────
const regionStore: S.RegionStore = {
  load: () => { try { return JSON.parse(sessionStorage.getItem(S.REGION_KEY) ?? "{}"); } catch { return {}; } },
  save: (all) => { sessionStorage.setItem(S.REGION_KEY, JSON.stringify(all)); }, // per tab: a reload of the page does not ask again
};
const book = new S.RegionBook(regionStore);
const asking = new Set<string>();
let regionBlockedUntil = 0, regionTick = 0, regionNote = "";
let regionBatch: { stop: boolean; wake: () => void } | null = null;
let shownRows: S.Srv[] = [];
const regionLeft = () => Math.max(0, Math.ceil((regionBlockedUntil - Date.now()) / 1000));
const regionCool = () => `Roblox limits region lookups. Try again in ${regionLeft()}s.`;
const REGION_TIP = "Asks Roblox for this server's location; does not launch the game";
const regionListeners = new Set<() => void>(); // bar text / button state
function paintRegion(id?: string) {
  const sel = id ? `.rx-region[data-rid="${window.CSS.escape(id)}"]` : ".rx-region";
  document.querySelectorAll<HTMLElement>(`#rx-servers ${sel}`).forEach((c) => fillRegion(c, c.dataset.rid ?? ""));
  regionListeners.forEach((f) => f());
}
function fillRegion(cell: HTMLElement, id: string) {
  const a = book.get(id);
  if (a) {
    const d = S.describeAnswer(a);
    const kids: (HTMLElement | string)[] = [h("span", { class: "rx-rg-val" + (d.view && !d.view.known ? " rx-unk" : ""), title: d.kind === "region" ? "Approximate: nearest big city of the server's address range" : "" }, d.flag && d.view?.place ? [icon("location", 13, { label: d.view.place.cc.toUpperCase() }), " "] : null, d.text)];
    if (d.kind === "region" && d.queue > 0) kids.push(h("span", { class: "rx-chip info", title: "Roblox put this lookup in its join queue" }, `Queue ${d.queue}`));
    cell.replaceChildren(...kids);
    return;
  }
  const wait = asking.has(id);
  cell.replaceChildren(h("button", { type: "button", class: "rx-rg-btn", title: REGION_TIP, disabled: wait || regionLeft() > 0, onclick: () => void askRegion(id) }, wait ? "Asking Roblox…" : "Show region"));
}
// Lazy lookups: a card is asked about only once it is on screen, one request at a time, S.REGION_BATCH_PAUSE_MS apart, at most S.REGION_AUTO_CAP per page.
// Never while a Show regions run, a cool-down or a stop is on; answers are cached per server id (book), so nothing is asked twice.
const auto = new S.AutoRegion();
const autoQueue: string[] = [];
let autoRunning = false;
const seen = typeof IntersectionObserver === "function" ? new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    seen?.unobserve(e.target);
    const id = (e.target as HTMLElement).dataset.rid ?? "";
    if (id && !book.has(id) && !autoQueue.includes(id)) autoQueue.push(id);
  }
  if (autoQueue.length) void pumpAuto();
}, { rootMargin: "0px" }) : null;
async function pumpAuto() {
  if (autoRunning) return;
  autoRunning = true;
  try {
    while (autoQueue.length && opts.region && opts.regionAuto && loggedIn()) {
      if (auto.left <= 0 || regionLeft() > 0 || regionBatch) break;
      const id = autoQueue.shift() as string;
      const cell = document.querySelector(`#rx-servers .rx-region[data-rid="${window.CSS.escape(id)}"]`);
      if (book.has(id) || asking.has(id) || !cell || (cell as HTMLElement).dataset.full) continue; // answered, in flight, gone from the page or full: no request
      auto.take();
      const r = await askRegion(id);
      if (!r || !r.ok) { autoQueue.unshift(id); break; } // cool-down or failure: stop; it resumes when the cool-down ends or on the next scroll
      if (!r.cached) auto.record(r.answer);
      if (auto.stopped) { regionNote = "Roblox is not sharing server locations right now, so automatic lookups stopped. Show region still works per card."; paintRegion(); break; }
      await new Promise<void>((res) => window.setTimeout(res, S.REGION_BATCH_PAUSE_MS));
    }
  } finally { autoRunning = false; }
}
const regionCell = (s: S.Srv): HTMLElement | null => {
  const id = s.id;
  if (!opts.region || !loggedIn()) return null;
  const c = h("div", { class: "rx-region", "data-rid": id, ...(S.isFull(s) ? { "data-full": "1" } : {}) });
  fillRegion(c, id);
  if (opts.regionAuto && !book.has(id)) seen?.observe(c);
  return c;
};
function startRegionCool(sec: number) {
  regionBlockedUntil = Date.now() + Math.max(1, sec) * 1000;
  clearInterval(regionTick);
  regionTick = window.setInterval(() => { if (regionLeft() <= 0) { clearInterval(regionTick); paintRegion(); void pumpAuto(); } else regionListeners.forEach((f) => f()); }, 1000);
  paintRegion();
}
/** One click, one request. Returns null when nothing was sent (cached, in flight, or cooling down). */
async function askRegion(id: string): Promise<S.AskResult | null> {
  if (book.has(id) || asking.has(id) || regionLeft() > 0) return null;
  regionNote = ""; asking.add(id); paintRegion(id);
  const r = await book.ask(id, () => rbx<unknown>(S.REGION_JOIN_URL, { method: "POST", body: S.joinProbeBody(placeId, id), ttl: 0, retry429: false }));
  asking.delete(id);
  if (!r.ok) { if (r.reason === "rate-limit") startRegionCool(r.retryAfter); else regionNote = r.text; }
  paintRegion(id);
  return r;
}
async function runRegionBatch() {
  if (regionBatch) return;
  const ids = S.pickRegionBatch(shownRows, (id) => book.has(id));
  if (!ids.length) { regionNote = "Nothing to ask: every shown server is full or already answered."; paintRegion(); return; }
  const batch = { stop: false, wake: () => {} }; regionBatch = batch; regionNote = "";
  let done = 0;
  for (const id of ids) {
    if (batch.stop) break;
    regionNote = `Asking Roblox, ${done + 1} of ${ids.length}…`; paintRegion();
    const r = await askRegion(id);
    if (r && !r.ok) break; // rate limit or failure: stop the run
    done++;
    if (done < ids.length && !batch.stop) await new Promise<void>((res) => { const t = window.setTimeout(res, S.REGION_BATCH_PAUSE_MS); batch.wake = () => { clearTimeout(t); res(); }; });
  }
  regionNote = batch.stop ? `Stopped after ${done} of ${ids.length}.` : regionLeft() > 0 ? "" : done === ids.length ? `Done: ${done} server${done === 1 ? "" : "s"} asked.` : regionNote;
  regionBatch = null; paintRegion();
}

/** ONE request to the public list. Throws ApiError; a 429 also starts the shared cooldown. */
async function fetchList(kind: Kind, fresh: boolean): Promise<void> {
  const L = lists[kind];
  const cursor = !fresh && L.cursor ? L.cursor : "";
  try {
    const r = kind === "Open" ? await getJoinableServers(placeId, "Desc", cursor) : await getServers(placeId, kind, cursor);
    const rows = S.normalizeServers(r.data);
    keepTokens(r.data);
    L.servers = cursor ? S.mergeServers(L.servers, rows) : rows;
    L.cursor = r.nextPageCursor ?? null; L.loaded = true; L.at = Date.now();
  } catch (e) {
    if (e instanceof ApiError && e.status === 429) block(e.retryAfter);
    throw e;
  }
}

async function loadFriends(): Promise<void> {
  try { const d = (await getFriendServers(placeId)).data; friendServers = S.normalizeFriendServers(d); keepTokens(d); }
  catch { friendServers = []; } // logged out (401), limited or changed: just no friend marks
}

// ── local data (chrome.storage.local, this device only) ──────────────────────────────────────────────
async function rememberJoin(serverId: string) {
  if (!opts.recent) return;
  try {
    await writeMine(S.RECENT_KEY, S.addRecent(S.normalizeRecent(await readMine(S.RECENT_KEY)), placeId, serverId, Date.now())); // logged out: not saved
  } catch { /* storage unavailable: joining still works */ }
}
/** A trusted click joins: Roblox's own launch (shared/launch.ts joinGame: auth ticket + roblox-player:) starts inside the click, the
 *  server lookup (if `id` is still a promise) runs alongside the ticket; then the notice and the local history. Never called without a click. */
function go(id: string | Promise<string | null>): Promise<unknown> {
  return joinGame(Promise.resolve(id).then((sid) => {
    if (!sid) return null;
    noticeFor(sid);
    void rememberJoin(sid);
    return { kind: "server" as const, placeId, jobId: sid };
  }));
}
/** "Opening Roblox…" with what this page already knows: friends Roblox listed in the server, a location the user already looked up.
 *  The launch stays on this page, so the notice runs its full time. */
function noticeFor(serverId: string) {
  const a = opts.region ? book.get(serverId) : undefined;
  const d = a && S.describeAnswer(a);
  showLaunch({ kind: "server", title: document.querySelector(".game-title-container h1")?.textContent ?? "",
    names: opts.friends ? friendServers.find((f) => f.id === serverId)?.friends.map((f) => f.name) : undefined,
    region: d && d.kind === "region" && d.view?.known ? d.text : "" });
}
/** "Copy link": the same https://www.roblox.com/games/start?... address the Join button opens, so whoever gets it lands in this very server. Copies on click only. */
function shareButton(serverId: string): HTMLButtonElement {
  const b = h("button", { type: "button", class: "rx-link rx-share", title: "Copy a link that opens this exact server", onclick: async () => {
    try { await navigator.clipboard.writeText(S.joinUrl(placeId, serverId)); b.textContent = "Copied"; } catch { b.textContent = "Copy failed"; }
    setTimeout(() => { b.textContent = "Copy link"; }, 1800);
  } }, "Copy link");
  return b;
}
function joinLink(s: { id: string }, cls = "rx-join", label = "Join"): HTMLAnchorElement {
  return h("a", { class: cls, href: S.joinUrl(placeId, s.id), onclick: (e: MouseEvent) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // let new-tab clicks through
    e.preventDefault();
    if (e.isTrusted) void go(s.id); // a script-made click launches nothing
  } }, label);
}

// ── quick actions ────────────────────────────────────────────────────────────────────────────────────
type Quick = "random" | "smallest" | "emptiest" | "fullest" | "closest";
const fresh = (k: Kind) => lists[k].loaded && Date.now() - lists[k].at < STALE_MS;
const hasRoom = (xs: S.Srv[]) => xs.some((s) => s.max - s.playing >= 1);

/** Which single list (if any) must be fetched before this action can answer, and what it can answer with from what is loaded. */
function plan(kind: Quick, n: number): { need: { kind: Kind; fresh: boolean } | null; pick: S.Srv | null } {
  switch (kind) {
    case "random": case "closest": {
      const pick = (kind === "random" ? S.pickRandom : S.pickClosest)(poolAll());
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

/** Started by a trusted click only (callers check). The join (and its ticket request) starts at once; the lookup answers it. */
function quickJoin(kind: Quick, n: number, say: (m: string) => void) {
  if (busy) return;
  busy = true; notify();
  const find = (async (): Promise<string | null> => {
    try {
      let p = plan(kind, n);
      // stale data is refreshed (still one request); when Roblox says wait, stale data is better than nothing
      if (!p.need && p.pick && cooldownLeft() === 0) {
        const src: Kind = kind === "smallest" || kind === "emptiest" ? "Asc" : kind === "fullest" ? (lists.Open.loaded ? "Open" : "Desc") : "Open";
        const stale = kind === "random" || kind === "closest" ? !(["Asc", "Desc", "Open"] as Kind[]).some(fresh) : !fresh(src);
        if (stale) p = { pick: null, need: { kind: src, fresh: true } };
      }
      if (p.need) {
        if (cooldownLeft() > 0) { say(coolMsg()); if (!p.pick) return null; }
        else {
          say("Looking up servers…");
          await fetchList(p.need.kind, p.need.fresh);
          p = plan(kind, n); // the one request is spent: answer from what is loaded now
        }
      }
      if (!p.pick) {
        say(kind === "emptiest" ? `No loaded server has ${n}+ players with room. Press again to look further.`
          : kind === "closest" ? "No server with a ping yet. Try again." : kind === "random" || kind === "fullest" ? "Roblox lists no server with room right now." : "No server with room found.");
        return null;
      }
      say(`Joining a ${p.pick.playing} / ${p.pick.max} server…`);
      return p.pick.id;
    } catch (e) {
      say(e instanceof ApiError && e.status === 429 ? coolMsg() : "Couldn't load servers.");
      return null;
    }
  })();
  void go(find).finally(() => { busy = false; notify(); });
}

/** A chevron on the right edge of Roblox's Play button; it opens the quick-join menu. */
function mountQuick(play: HTMLElement) {
  const nKey = "rx.servers.n";
  let n = 3;
  try { n = Math.min(99, Math.max(1, Number(localStorage.getItem(nKey)) || 3)); } catch { /* ignore */ }
  ensureStyle();
  const chev = h("button", { id: "rx-quick-chev", type: "button", class: "rx-qb bg-action-emphasis content-action-emphasis", "aria-haspopup": "true", "aria-expanded": "false", "aria-label": "More ways to join", title: "More ways to join" }, icon("chevron-down", 20));
  let close: (() => void) | null = null;
  chev.addEventListener("click", () => {
    if (close) { close(); return; }
    const msg = h("div", { class: "rx-qmsg", "aria-live": "polite" });
    const say = (m: string) => { msg.textContent = m; };
    const nIn = h("input", { class: "rx-num", type: "text", inputmode: "numeric", value: String(n), "aria-label": "Minimum players",
      oninput: () => { const v = S.parseCount(nIn.value); if (v) { n = Math.min(99, v); try { localStorage.setItem(nKey, String(n)); } catch { /* ignore */ } } } });
    const mk = (id: string, label: string, kind: Quick) => h("button", { id, class: "rx-dc-mi", type: "button", onclick: (e: MouseEvent) => { if (e.isTrusted) quickJoin(kind, n, say); } }, label);
    const btns = [mk("rx-q-random", "Random server", "random"), mk("rx-q-small", "Smallest server", "smallest"), mk("rx-q-full", "Fullest server", "fullest"), mk("rx-q-empty", "Emptiest with at least", "emptiest")];
    nIn.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.isTrusted && !btns[3].disabled) quickJoin("emptiest", n, say); });
    const emptyRow = h("div", { class: "rx-dc-mi rx-q-row", onclick: (e: Event) => { if (e.target === emptyRow && e.isTrusted && !btns[3].disabled) quickJoin("emptiest", n, say); } }, btns[3], nIn, "players");
    const sync = () => {
      const left = cooldownLeft();
      for (const b of btns) b.disabled = busy || left > 0;
      if (left > 0) say(coolMsg()); else if (msg.textContent?.startsWith("Roblox limits")) say("");
    };
    const pop = h("div", { id: "rx-quick", class: "rx-dc-pop rx-dc-menu", role: "group", "aria-label": "Roxtra quick join" }, btns[0], btns[1], btns[2], emptyRow, msg);
    // the menu lives at the end of <body>, away from the chevron: arrows walk its controls, Tab leaves it (closing it) from the chevron's place in the page
    pop.addEventListener("keydown", (e) => {
      if (e.key === "Tab") { close?.(); chev.focus(); return; }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const items = [...pop.querySelectorAll<HTMLElement>("button:not(:disabled), input")], at = items.indexOf(document.activeElement as HTMLElement);
      items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
      e.preventDefault();
    });
    listeners.add(sync); ticks.add(sync); sync();
    close = popAt(chev, pop, { end: true, onClose: () => { listeners.delete(sync); ticks.delete(sync); chev.setAttribute("aria-expanded", "false"); close = null; } });
    chev.setAttribute("aria-expanded", "true");
    btns[0].focus();
  });
  play.append(chev);
  // RoGold "Random Server Button" / "Default Server Join Mode": a dice beside Play; Play itself can join by a rule. Both only on a click.
  const stat = h("div", { id: "rx-qstat", "aria-live": "polite" });
  let clear = 0;
  const say = (m: string) => { stat.textContent = m; clearTimeout(clear); clear = window.setTimeout(() => { stat.textContent = ""; }, 6000); };
  if (opts.random) {
    const dice = h("button", { id: "rx-quick-rand", type: "button", class: "rx-qb bg-action-emphasis content-action-emphasis", title: "Join a random server", "aria-label": "Join a random server",
      onclick: (e: MouseEvent) => { if (e.isTrusted) quickJoin("random", n, say); } }, icon("dice", 20));
    const sync = () => { dice.disabled = busy || cooldownLeft() > 0; };
    listeners.add(sync); ticks.add(sync);
    play.insertBefore(dice, chev);
  }
  play.append(stat);
  const mode = opts.joinMode as Quick | "roblox";
  if (mode !== "roblox" && loggedIn()) play.addEventListener("click", (e) => {
    const b = (e.target as Element).closest("button");
    if (!b || b.classList.contains("rx-qb") || b.parentElement !== play || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || !e.isTrusted) return;
    e.preventDefault(); e.stopImmediatePropagation();
    quickJoin(mode, n, say);
  }, true);
}

// ── server cards: Roblox's own card markup and classes (ServerList.js / ServerList.css), so they look like its list ──
const PAGE = 24; // cards shown before "Load More": whole rows at 4, 3 or 2 cards per row
const tokens = new Map<string, string[]>(); // server id -> first 5 player tokens (for the headshots)
const heads = new Map<string, string>(); // player token -> headshot url ("" = asked, none)
function keepTokens(raw: unknown) {
  for (const o of Array.isArray(raw) ? raw : []) {
    const t = (o as { id?: unknown; playerTokens?: unknown })?.playerTokens;
    if (typeof o?.id === "string" && Array.isArray(t)) tokens.set(o.id, t.filter((x): x is string => typeof x === "string").slice(0, 5));
  }
}
/** Headshots of the cards on screen: one batch request per 100 new tokens, like Roblox's own list. */
async function loadHeads(ids: string[]) {
  const need = [...new Set(ids.flatMap((id) => tokens.get(id) ?? []))].filter((t) => !heads.has(t));
  need.forEach((t) => heads.set(t, ""));
  for (let i = 0; i < need.length; i += 100) {
    try {
      const r = await rbx<{ data: { requestId: string; imageUrl: string | null }[] }>("https://thumbnails.roblox.com/v1/batch",
        { method: "POST", body: need.slice(i, i + 100).map((t) => ({ requestId: t, token: t, type: "AvatarHeadShot", size: "150x150", format: "Webp" })), ttl: 0 });
      for (const d of r.data ?? []) if (d.imageUrl) heads.set(d.requestId, d.imageUrl);
    } catch { /* no faces: the card still works */ }
  }
  document.querySelectorAll<HTMLImageElement>("#rx-servers img[data-tok]").forEach((img) => { const u = heads.get(img.dataset.tok!); if (u && !img.src) img.src = u; });
}
// Grey circle under the image: covers loading and failed lookups.
const face = (tok: string) => h("span", { class: "avatar avatar-headshot-md player-avatar hidden-players-placeholder" },
  h("span", { class: "thumbnail-2d-container avatar-card-image" }, h("img", { "data-tok": tok, src: heads.get(tok) || null, alt: "" })));
const greyHead = (text = "") => h("span", { class: "avatar avatar-headshot-md player-avatar hidden-players-placeholder" }, text);
const gauge = (n: number, max: number) => h("div", { class: "server-player-count-gauge border" }, h("div", { class: "gauge-inner-bar border", style: { width: `${Math.min(100, Math.round((n / max) * 100))}%` } }));
const cardShell = (attrs: Record<string, string>, faces: (HTMLElement | null)[], details: (Node | string | null)[]) =>
  h("li", { ...attrs, class: `rbx-public-game-server-item col-md-3 col-sm-4 col-xs-6 ${attrs.class ?? ""}` },
    h("div", { class: "card-item card-item-public-server" },
      h("div", { class: "player-thumbnails-container" }, faces),
      h("div", { class: "rbx-public-game-server-details game-server-details" }, details)));
const cardList = (id: string, cards: HTMLElement[]) => h("ul", { id, class: "card-list rbx-public-game-server-item-container" }, cards);

/** Health, ping and fps badges of one server ("— ms" / "— fps" when Roblox did not send them). */
function chipsOf(s: S.Srv): HTMLElement[] {
  const hl = S.health(s);
  const badges: HTMLElement[] = [];
  if (opts.health) {
    if (hl.laggy) badges.push(h("span", { class: "rx-chip warn", title: `Laggy: server fps under ${S.FPS_LAGGY}, ping over ${S.PING_LAGGY} ms, or both weak (fps under ${S.FPS_OK} and ping over ${S.PING_OK} ms).` }, "Laggy"));
    else if (hl.level !== "unknown") badges.push(h("span", { class: `rx-chip ${hl.level}`, title: "Health: the worse of fps (60 is perfect) and ping. Hint only." }, hl.level === "good" ? "Good" : hl.level === "ok" ? "OK" : "Poor"));
  }
  // Roblox leaves ping / fps out for a server that has not reported yet (often a new one): a "—" badge, not a card with nothing
  const na = (what: string) => h("span", { class: "rx-chip info rx-na", title: `Roblox has not reported this server's ${what} yet; Refresh asks again` }, `— ${what}`);
  badges.push(s.ping != null ? h("span", { class: "rx-chip info rx-ping", title: "Server ping" }, `${Math.round(s.ping)} ms`) : na("ms"));
  badges.push(s.fps != null ? h("span", { class: "rx-chip info rx-fps", title: "Server fps (60 is perfect)" }, `${Math.round(s.fps)} fps`) : na("fps"));
  return badges;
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
  const p = loadPrefs();
  let note = "";
  let shown = PAGE;
  let recent: S.RecentState = {};
  // `uid` = who is signed in (their own servers get renewal, invite link, regenerate); `confirm` = the server whose Regenerate is waiting for its Yes
  const priv: { rows: S.PrivRow[]; state: S.PrivateState; loaded: boolean; open: boolean; showHidden: boolean; uid: number | null; confirm: string | null; msg: Map<string, string>; err: string } =
    { rows: [], state: { pinned: [], hidden: [], links: [] }, loaded: false, open: false, showHidden: false, uid: null, confirm: null, msg: new Map(), err: "" };
  // typed into by the user, so these two live as long as the panel and are not rebuilt by render()
  const linkIn = h("input", { id: "rx-link-in", class: "rx-link-in", type: "text", placeholder: "Paste a private server link", "aria-label": "Private server link to save" });
  const linkName = h("input", { id: "rx-link-name", class: "rx-link-in rx-link-nm", type: "text", maxlength: "60", placeholder: "Name (optional)", "aria-label": "Name for the saved link" });
  const linkSave = h("button", { id: "rx-link-save", type: "button", class: "rx-link", onclick: () => void saveLink() }, "Save link");
  const linkErr = h("div", { class: "rx-msg", id: "rx-link-err", role: "alert", style: { color: "var(--rx-neg)" } });

  const save = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* ignore */ } };
  const list = cardList("rx-list", []);
  const status = h("div", { class: "rx-msg", "aria-live": "polite" });
  const friendBox = h("div", { id: "rx-friends-box" });
  const recentBox = h("div", { id: "rx-recent-box" });
  const privBox = h("div", { id: "rx-priv-box" });
  const refresh = h("button", { id: "rx-refresh", type: "button", onclick: () => void load(true) }, "Refresh");
  const more = h("button", { id: "rx-more", type: "button", class: "btn-control-md btn-full-width rbx-running-games-load-more", onclick: () => {
    if (filtered().length > shown) { shown += PAGE; render(); } else void load(false);
  } }, "Load More");
  const orderKind = (): Kind => (p.sort === "most" ? "Desc" : p.sort === "fewest" ? "Asc" : lists.Desc.loaded && !lists.Asc.loaded ? "Desc" : "Asc");
  const changed = () => { save(); shown = PAGE; render(); };

  const sortSel = h("select", { id: "rx-sort", "aria-label": "Sort servers", onchange: () => {
    p.sort = sortSel.value as S.SortKey; save(); shown = PAGE;
    // fewest/most are Roblox's own orders (one request, cached 60 s); ping, fps and health sort the pages already loaded
    const own = p.sort === "fewest" || p.sort === "most";
    if (own && !fresh(orderKind())) void load(true); else render();
  } },
    [["fewest", "Fewest players"], ["most", "Most players"], ["ping", "Best ping"], ["fps", "Best fps"], ["health", "Best health"]].map(([v, l]) => h("option", { value: v, selected: v === p.sort }, l)));
  const cb = (id: string, label: string, key: "hideFull" | "hideNearEmpty" | "hideLaggy" | "friendsOnly", title = "") => {
    const i = h("input", { id, type: "checkbox", checked: p[key], onchange: () => { p[key] = i.checked; changed(); } });
    return { i, el: h("label", { title }, i, label) };
  };
  const full = cb("rx-hide-full", "Hide full", "hideFull"), empty = cb("rx-hide-empty", "Hide near-empty", "hideNearEmpty", "10% of capacity or fewer players"),
    laggy = cb("rx-hide-laggy", "Hide laggy", "hideLaggy", "Server fps or ping is bad"), fonly = cb("rx-friends-only", "Friends only", "friendsOnly");
  fonly.el.style.display = "none";
  const numIn = (id: string, ph: string, key: "min" | "max") => h("input", { id, class: "rx-num", type: "text", inputmode: "numeric", placeholder: ph, "aria-label": `${ph} players`, value: p[key],
    oninput: (e: Event) => { p[key] = (e.target as HTMLInputElement).value.trim(); changed(); } });
  const privBtn = h("button", { id: "rx-priv-btn", type: "button", onclick: () => void togglePrivate() }, "Private servers");
  const rgMsg = h("span", { class: "rx-rgmsg", "aria-live": "polite" });
  const rgBtn = h("button", { id: "rx-rg-all", type: "button", title: `Asks Roblox for the location of up to ${S.REGION_BATCH_CAP} shown servers, one at a time, with a pause. ${REGION_TIP}.`, onclick: () => void runRegionBatch() }, "Show regions");
  const rgStop = h("button", { id: "rx-rg-stop", type: "button", class: "rx-on", onclick: () => { if (regionBatch) { regionBatch.stop = true; regionBatch.wake(); } } }, "Stop");
  const closestBtn = h("button", { id: "rx-closest", type: "button", title: "Joins the open server with the lowest ping Roblox measured for you (Roxtra does not know where you are, so ping is the nearest signal there is). Only when you click.", onclick: (e: MouseEvent) => {
    const pick = S.pickClosest(poolAll());
    if (!pick) { regionNote = "No loaded server has a ping yet. Load more servers first."; paintRegion(); return; }
    if (e.isTrusted) void go(pick.id);
  } }, "Join closest");
  const syncRegionBar = () => {
    rgBtn.disabled = !!regionBatch || regionLeft() > 0 || !shownRows.length;
    rgStop.style.display = regionBatch ? "" : "none";
    rgMsg.textContent = regionLeft() > 0 ? regionCool() : regionNote;
  };
  regionListeners.add(syncRegionBar);
  const rgBar = opts.region && loggedIn() ? h("span", { class: "rx-rgbar", id: "rx-region-bar", style: { display: "contents" } }, rgBtn, rgStop, closestBtn, rgMsg) : null;
  syncRegionBar();
  const bar = h("div", { class: "rx-bar" }, full.el, ...(opts.health ? [empty.el, laggy.el] : []),
    h("label", null, "Players", numIn("rx-min", "Min", "min"), "to", numIn("rx-max", "Max", "max")), fonly.el, rgBar);
  const root = h("section", { id: "rx-servers", class: "stack server-list-section" },
    sectionHead("Servers", "Server browser", [sortSel, opts.privates && loggedIn() && privBtn, refresh]),
    bar, status, privBox, friendBox, recentBox, list, h("div", { class: "rbx-public-running-games-footer" }, more));

  const filtersNow = (): S.Filters => ({
    hideFull: p.hideFull, hideNearEmpty: opts.health && p.hideNearEmpty, hideLaggy: opts.health && p.hideLaggy,
    min: S.parseCount(p.min), max: S.parseCount(p.max), friendIds: p.friendsOnly && friendServers.length ? S.friendIdSet(friendServers) : null,
  });
  /** fewest = Roblox's ascending pages; most = descending pages (+ any "with room" pages); other sorts use everything loaded */
  const source = (): S.Srv[] =>
    p.sort === "fewest" ? lists.Asc.servers : p.sort === "most" ? S.mergeServers(lists.Desc.servers, lists.Open.servers) : poolAll();
  const filtered = () => S.sortServers(S.filterServers(source(), filtersNow()), p.sort);
  let fmap = new Map<string, string[]>();

  // Roblox bottom-aligns the details. Keep wrapping labels above the count, gauge and Join.
  function card(s: S.Srv, o: { cls?: string; top?: string; join?: string; tail?: HTMLElement | null } = {}): HTMLElement {
    const badges = chipsOf(s);
    const toks = tokens.get(s.id) ?? [];
    const fnames = fmap.get(s.id);
    return cardShell({ "data-id": s.id, class: "rx-row" + (fnames?.length ? " rx-friend" : "") + (o.cls ? " " + o.cls : "") },
      // Roblox's card: 5 heads, then "+N". No token (logged out) = a plain grey circle.
      [...Array.from({ length: Math.min(s.playing, 5) }, (_, i) => toks[i] ? face(toks[i]) : greyHead()), s.playing > 5 ? greyHead(`+${s.playing - 5}`) : null],
      [o.top ? h("div", { class: "text-info xsmall" }, o.top) : null,
        badges.length ? h("div", { class: "server-meta-icons rx-chips" }, badges) : null,
        fnames?.length ? h("div", { class: "text-info xsmall rx-fr" }, `Friends: ${S.friendLabel(fnames)}`) : null,
        h("div", { class: "text-info rbx-game-status rbx-public-game-server-status text-overflow rx-count" }, `${s.playing} of ${s.max} people max`),
        gauge(s.playing, s.max),
        regionCell(s),
        // full servers too: the count above says it is full; Roblox decides at join time
        h("span", null, Object.assign(joinLink(s, `btn-full-width btn-control-xs rbx-public-game-server-join game-server-join-btn ${o.join ? "rx-go" : "rx-join"}`, o.join), { ariaLabel: `${o.join ?? "Join"} server with ${s.playing} of ${s.max} players` })),
        h("button", { type: "button", class: "server-id-text text-info xsmall rx-sid", title: `Copy the server ID ${s.id}`, onclick: (e: Event) => {
          const b = e.currentTarget as HTMLButtonElement;
          void navigator.clipboard.writeText(s.id).then(() => { b.textContent = "ID copied"; }, () => {});
          setTimeout(() => { b.textContent = `ID: ${s.id.slice(0, 8)}`; }, 1500);
        } }, `ID: ${s.id.slice(0, 8)}`),
        h("div", { class: "rx-acts" }, shareButton(s.id)),
        o.tail ?? null]);
  }

  function renderFriends() {
    fonly.el.style.display = friendServers.length ? "" : "none";
    const visible = new Set(shownRows.map((s) => s.id));
    const shortcuts = friendServers.filter((s) => !visible.has(s.id)).slice(0, 8);
    if (shortcuts.length) {
      friendBox.replaceChildren(h("h3", null, `Friends' servers (${shortcuts.length})`),
        cardList("rx-friends", shortcuts.map((s) => card(s))));
    } else friendBox.replaceChildren();
    return shortcuts;
  }

  function renderRecent() {
    const entries = opts.recent ? recent[String(placeId)] ?? [] : [];
    if (!entries.length) { recentBox.replaceChildren(); return; }
    const now = Date.now();
    const forgetBtn = (id: string) => h("div", { class: "rx-acts" }, h("button", { class: "rx-link", type: "button", "aria-label": "Forget this server", onclick: () => void forget(id) }, "Forget"));
    const rows = S.recentRows(entries, poolAll()).slice(0, 4);
    const cards = rows.map((r) => r.live
      ? card(r.live, { cls: "rx-line", top: `Joined ${S.agoText(now, r.t)}`, join: "Rejoin", tail: forgetBtn(r.id) })
      : cardShell({ "data-id": r.id, class: "rx-line" }, [greyHead()], [h("div", { class: "text-info xsmall" }, `Joined ${S.agoText(now, r.t)}`),
          h("div", { class: "text-info rbx-game-status", title: "Roxtra only offers Rejoin while the server is in the lists it has loaded" }, "Not in the loaded servers"),
          h("div", { class: "server-id-text text-info xsmall" }, `ID: ${r.id.slice(0, 8)}`), forgetBtn(r.id)]));
    recentBox.replaceChildren(h("h3", null, "Recent servers", h("button", { class: "rx-link", type: "button", id: "rx-recent-clear", onclick: () => void forget() }, "Clear")),
      cardList("rx-recent", cards));
  }
  async function forget(serverId?: string) {
    try {
      recent = S.removeRecent(S.normalizeRecent(await readMine(S.RECENT_KEY)), placeId, serverId);
      await writeMine(S.RECENT_KEY, recent);
    } catch { /* ignore */ }
    renderRecent();
  }

  function render() {
    fmap = new Map(friendServers.map((f) => [f.id, f.friends.map((x) => x.name)]));
    const v = filtered();
    const loaded = source().length;
    shownRows = v.slice(0, shown);
    list.replaceChildren(...shownRows.map((s) => card(s)));
    const f = filtersNow();
    let hint = "";
    if (loaded && !v.length) {
      hint = f.min != null && f.max != null && f.min > f.max ? "Min is above max, so nothing can match."
        : source().every(S.isFull) && p.hideFull ? "Every loaded server is full. Try Join fullest (it asks Roblox for servers with room)."
        : "No loaded server matches the filters.";
    }
    status.textContent = cooldownLeft() > 0 ? coolMsg() : note || hint || (loaded ? `${Math.min(shown, v.length)} of ${v.length} shown · ${loaded} loaded` : "");
    more.style.display = v.length > shown || lists[orderKind()].cursor ? "" : "none";
    lockButtons();
    const shortcuts = renderFriends();
    renderRecent(); renderPrivate();
    regionListeners.forEach((f) => f());
    void loadHeads([...shownRows, ...shortcuts].map((s) => s.id));
  }
  const lockButtons = () => { refresh.disabled = more.disabled = busy || cooldownLeft() > 0; };
  listeners.add(() => busy ? lockButtons() : render());
  ticks.add(() => { status.textContent = coolMsg(); lockButtons(); });

  async function load(isFresh: boolean) {
    if (busy) return;
    busy = true; note = ""; if (isFresh) shown = PAGE; else shown += PAGE;
    notify();
    status.textContent = "Loading servers…";
    try {
      const k = orderKind();
      await fetchList(k, isFresh || !lists[k].loaded);
      if (isFresh && opts.friends && loggedIn()) { render(); await loadFriends(); }
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 429)) note = "Couldn't load servers.";
    } finally { busy = false; notify(); }
  }

  // ── private servers: one block. Pin / hide / saved links are local; renewal, copy link and regenerate are for the viewer's own servers ──
  async function togglePrivate() {
    priv.open = !priv.open;
    privBtn.classList.toggle("rx-on", priv.open);
    if (priv.open && !priv.loaded) {
      try {
        priv.state = S.normalizePrivate(await readMine(S.PRIVATE_KEY));
        const all: unknown[] = [];
        let cursor = "";
        for (let i = 0; i < 5; i++) { // the owner's servers can be on a later page
          const r = await getGamePrivateServers(placeId, cursor);
          all.push(...(r.data ?? []));
          cursor = r.nextPageCursor ?? "";
          if (!cursor) break;
        }
        priv.rows = S.normalizePrivateRows(all);
        priv.uid = await viewerId();
        priv.loaded = true;
        for (const r of mine().slice(0, 12)) void loadVip(r.id); // one request per own server, only after the click
      } catch (e) {
        priv.open = false; privBtn.classList.remove("rx-on");
        if (e instanceof ApiError && e.status === 429) block(e.retryAfter); else note = "Couldn't load private servers (are you signed in?).";
      }
    }
    render();
  }
  const mine = () => (priv.uid ? priv.rows.filter((r) => r.ownerId === priv.uid) : []);
  async function loadVip(id: string, fresh = false) {
    await vipDetails(id, fresh);
    renderPrivate();
  }
  async function saveState(next: S.PrivateState) {
    priv.state = next;
    try { await writeMine(S.PRIVATE_KEY, next); } catch { /* ignore */ }
    renderPrivate();
  }
  async function saveLink() {
    linkErr.textContent = "";
    try {
      // read again first: another tab may have pinned or saved since the block opened
      const cur = S.normalizePrivate(await readMine(S.PRIVATE_KEY));
      const next = S.addLink(cur, placeId, linkIn.value, linkName.value);
      if (!(await writeMine(S.PRIVATE_KEY, next))) throw new Error("Log in to Roblox to save this.");
      priv.state = next; linkIn.value = ""; linkName.value = "";
      renderPrivate();
    } catch (e) { linkErr.textContent = (e as Error).message || "Could not save the link."; }
  }
  async function copyInvite(r: S.PrivRow) {
    priv.msg.delete(r.id);
    const d = await vipDetails(r.id, true);
    const link = d ? S.safeInviteLink(d.link) : null;
    if (!link) priv.msg.set(r.id, "No invite link yet.");
    else { try { await navigator.clipboard.writeText(link); priv.msg.set(r.id, "Copied"); } catch { priv.msg.set(r.id, "Copy failed"); } }
    renderPrivate();
    setTimeout(() => { if (priv.msg.get(r.id) === "Copied" || priv.msg.get(r.id) === "Copy failed") { priv.msg.delete(r.id); renderPrivate(); } }, 2000);
  }
  async function regenerate(r: S.PrivRow) {
    priv.msg.delete(r.id);
    try {
      // the one state-changing call in this file: PATCH vip-servers/{id} {newJoinCode:true}, only after the Yes click
      if (!priv.uid || r.ownerId !== priv.uid || await freshViewerId() !== priv.uid) throw new Error("Account changed");
      const res = await rbx<unknown>(`https://games.roblox.com/v1/vip-servers/${r.id}`, {
        method: "PATCH", expectedViewer: priv.uid, body: { newJoinCode: true }, retry429: false,
      });
      vipCache.delete(r.id);
      const fresh = S.normalizeVipDetails(res) ?? (await vipDetails(r.id, true));
      if (fresh) vipCache.set(r.id, fresh);
      priv.msg.set(r.id, "New link created. The old one no longer works.");
    } catch (e) { priv.msg.set(r.id, e instanceof ApiError && e.status === 429 ? "Roblox is rate limiting this. Try again in a minute." : "Could not create a new link."); }
    priv.confirm = null;
    renderPrivate();
  }
  // RoGold "Private server quick options": Active / Friends can join on your own servers (servers.psQuick, off by default; each tick is one PATCH).
  async function patchVip(r: S.PrivRow, path: string, body: unknown) {
    priv.msg.delete(r.id);
    try {
      if (!priv.uid || r.ownerId !== priv.uid || await freshViewerId() !== priv.uid) throw new Error("Account changed");
      await rbx<unknown>(`https://games.roblox.com/v1/vip-servers/${r.id}${path}`, { method: "PATCH", expectedViewer: priv.uid, body, ttl: 0, retry429: false });
      await vipDetails(r.id, true);
    } catch (e) { priv.msg.set(r.id, e instanceof ApiError && e.status === 429 ? "Roblox is rate limiting this. Try again in a minute." : "Could not change this server."); }
    renderPrivate();
  }
  const psTick = (label: string, title: string, on: boolean, off: boolean, act: (v: boolean) => void) => h("label", { title },
    h("input", { type: "checkbox", checked: on, disabled: off, onchange: (e: Event) => { const i = e.target as HTMLInputElement; i.disabled = true; act(i.checked); } }), label);
  // RoGold "Show friends who can join": up to 5 friends' faces (one friends read + one headshot read, only once a server allows friends)
  let psf: { urls: string[]; more: number } | null | undefined;
  const friendFaces = (): HTMLElement | null => {
    if (psf === undefined) {
      psf = null;
      void (async () => {
        const f = (await getFriends(priv.uid!).catch(() => null))?.data ?? [];
        if (!f.length) return;
        const ids = f.slice(0, 5).map((x) => x.id);
        const t = await rbx<{ data?: { targetId: number; imageUrl?: string | null }[] }>(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${ids.join(",")}&size=48x48&format=Webp&isCircular=true`, { ttl: 600_000 }).catch(() => null);
        psf = { urls: ids.map((id) => t?.data?.find((d) => d.targetId === id)?.imageUrl ?? ""), more: f.length - ids.length };
        renderPrivate();
      })();
    }
    return psf ? h("div", { class: "rx-psf", title: "Your friends can join this server" }, psf.urls.map((u) => (u ? h("img", { src: u, alt: "" }) : h("span"))), psf.more > 0 ? h("span", null, `+${psf.more}`) : null) : null;
  };
  function renderPrivate() {
    if (!priv.open || !priv.loaded) { privBox.replaceChildren(); return; }
    const { shown: vis, hidden } = S.arrangePrivate(priv.rows, priv.state);
    const pc = (r: S.PrivRow, isHidden: boolean) => {
      const pinned = priv.state.pinned.includes(r.id);
      const own = !!priv.uid && r.ownerId === priv.uid;
      const d = own ? vipCache.get(r.id) : undefined;
      const renew = !own ? null : d === undefined ? "Loading details…" : S.renewalText(d, Date.now(), fmtDate);
      const flag = d === undefined || d === null ? "" : d.expired ? "" : d.active === false ? "Inactive (joining disabled)" : "";
      const canRegen = own && opts.psRegen && !!d && S.canRegenerate(d);
      const msg = priv.msg.get(r.id);
      const confirming = canRegen && priv.confirm === r.id;
      return cardShell({ "data-pid": r.id, class: "rx-line" + (pinned ? " rx-pinned" : "") + (own ? " rx-own" : "") }, [greyHead()], [
        h("div", { class: "section-header" }, h("span", { class: "font-bold" }, r.name)),
        r.owner ? h("div", { class: "text-info xsmall" }, own ? "by you" : `by ${r.owner}`) : null,
        renew ? h("div", { class: "text-info xsmall rx-renew" }, [flag, renew === "Subscription active" ? "" : renew].filter(Boolean).join(" · ") || renew) : null,
        own && opts.psQuick && d && !d.expired && !isHidden ? h("div", { class: "rx-psq" },
          d.active !== null ? psTick("Active", "Turn this private server on or off (changes your Roblox private server)", d.active, false, (v) => void patchVip(r, "", { active: v })) : null,
          d.friendsAllowed !== null ? psTick("Friends can join", "Let your friends join this private server (changes your Roblox private server)", d.friendsAllowed, d.active === false,
            (v) => void patchVip(r, "/permissions", { friendsAllowed: v, usersToAdd: [], usersToRemove: [] })) : null) : null,
        own && opts.psFriends && d?.friendsAllowed && d.active !== false ? friendFaces() : null,
        h("div", { class: "text-info rbx-game-status" }, r.max ? `${r.playing} of ${r.max} people max` : `${r.playing} playing`),
        r.max ? gauge(r.playing, r.max) : null,
        pinned ? h("div", { class: "server-meta-icons" }, h("span", { class: "rx-chip info" }, "Pinned")) : null,
        r.accessCode && !isHidden ? h("span", null, h("a", { class: "btn-full-width btn-control-xs rbx-private-game-server-join game-server-join-btn rx-go", href: S.privateJoinUrl(placeId, r.accessCode), title: "Joins this private server",
          onclick: (e: MouseEvent) => { // middle/modified clicks keep the link; a plain trusted click launches with Roblox's own launch
            if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            if (e.isTrusted && r.accessCode) void joinGame({ kind: "private", placeId, accessCode: r.accessCode }).then((x) => { if (x !== "none") showLaunch({ kind: "server", title: document.querySelector(".game-title-container h1")?.textContent ?? "", names: [] }); });
          } }, "Join")) : null,
        h("div", { class: "rx-acts" },
          isHidden ? null : h("button", { type: "button", class: "rx-link rx-pin", onclick: () => void saveState(S.togglePin(priv.state, r.id)) }, pinned ? "Unpin" : "Pin"),
          h("button", { type: "button", class: "rx-link rx-hide", onclick: () => void saveState(S.toggleHide(priv.state, r.id)) }, isHidden ? "Unhide" : "Hide"),
          own && !isHidden ? h("button", { type: "button", class: "rx-link rx-copy", onclick: () => void copyInvite(r) }, "Copy invite link") : null,
          canRegen && !confirming && !isHidden ? h("button", { type: "button", class: "rx-link rx-regen", onclick: () => { priv.confirm = r.id; renderPrivate(); } }, "Regenerate link…") : null),
        confirming ? h("div", { class: "rx-confirm", role: "alertdialog" },
          h("div", null, `Regenerate the invite link of "${r.name}"? Anyone using the old link can no longer join with it, and you will have to share the new one. This changes your Roblox private server.`),
          h("div", { class: "rx-acts" },
            h("button", { type: "button", class: "rx-link rx-regen-yes", onclick: (e: Event) => { (e.currentTarget as HTMLButtonElement).disabled = true; void regenerate(r); } }, "Yes, regenerate"),
            h("button", { type: "button", class: "rx-link rx-regen-no", onclick: () => { priv.confirm = null; renderPrivate(); } }, "Cancel"))) : null,
        msg ? h("div", { class: "text-info xsmall rx-ps-msg", role: "status" }, msg) : null]);
    };
    const saved = S.linksFor(priv.state, placeId);
    const savedRows = saved.map((l) => h("div", { class: "rx-sl", "data-url": l.url },
      h("span", { class: "rx-sl-nm" }, l.name || "Private server link", l.at ? h("small", null, ` · saved ${fmtDate(l.at)}`) : null),
      h("a", { class: "rx-link rx-sl-open", href: l.url, rel: "noopener", title: "Opens Roblox's own join page for this link" }, "Open"),
      h("button", { class: "rx-link rx-sl-copy", type: "button", onclick: () => { void navigator.clipboard.writeText(l.url).catch(() => {}); } }, "Copy"),
      h("button", { class: "rx-link rx-sl-del", type: "button", "aria-label": `Remove the saved link ${l.name}`, onclick: () => void saveState(S.removeLink(priv.state, l.url)) }, "Remove")));
    privBox.replaceChildren(h("h3", null, `Private servers (${vis.length})`,
      hidden.length ? h("button", { class: "rx-link", type: "button", id: "rx-show-hidden", onclick: () => { priv.showHidden = !priv.showHidden; renderPrivate(); } }, priv.showHidden ? "Hide the hidden" : `${hidden.length} hidden: show`) : null),
      vis.length || priv.showHidden ? cardList("rx-private", [...vis.map((r) => pc(r, false)), ...(priv.showHidden ? hidden.map((r) => pc(r, true)) : [])])
        : h("div", { class: "rx-msg", id: "rx-private" }, priv.rows.length ? "Everything is hidden." : "No private servers listed for you on this game."),
      h("div", { class: "rx-sls", id: "rx-saved-links" }, h("h3", null, `Saved links (${saved.length})`), ...savedRows,
        h("div", { class: "rx-sl-add" }, linkIn, linkName, linkSave), linkErr),
      h("div", { class: "rx-note" }, "Pin, Hide and saved links are stored on this device only. Roblox's own list is not changed."));
  }

  host.append(root); // where Roblox's own public list sits; CSS hides that list while this one is here
  full.i.checked = p.hideFull; empty.i.checked = p.hideNearEmpty; laggy.i.checked = p.hideLaggy; fonly.i.checked = p.friendsOnly;
  if (opts.recent) void readMine(S.RECENT_KEY).then((r) => { recent = S.normalizeRecent(r); renderRecent(); }).catch(() => {}); // this account's recent servers (none while logged out)
  // Fetch only once the panel is actually on screen (the Servers tab is hidden until clicked).
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { io.disconnect(); void load(true); }
  });
  io.observe(root);
}

loadSettings().then(async (s: Settings) => {
  if (!(s["servers.enabled"] || s["servers.quick"]) || !placeId) return;
  injectStyle("roxtra-servers", CSS); // quick join bar and panel share it
  opts = { recent: !!s["servers.recent"], health: !!s["servers.health"], friends: !!s["servers.friends"], privates: !!s["servers.private"], region: !!s["servers.region"], psRegen: s["servers.psRegen"] === true, regionAuto: s["servers.regionAuto"] !== false,
    random: s["servers.randomButton"] !== false, joinMode: String(s["servers.joinMode"] ?? "roblox"), psQuick: s["servers.psQuick"] === true, psFriends: s["servers.psFriends"] !== false };
  if (s["servers.quick"]) {
    // wait for React's Play button, so the chevron lands after it inside the same flex box
    void waitFor<HTMLElement>("#game-details-play-button-container > button", 15000).then((el) => { if (el?.parentElement) mountQuick(el.parentElement); });
  }
  if (!s["servers.enabled"]) return; // Roblox's own server list stays untouched
  const host = await waitFor<HTMLElement>("#game-instances", 15000);
  if (host) mount(host);
});
