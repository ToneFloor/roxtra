// Top-bar search suggestions (setting search.navSuggest). NOT a content script: an ES module that the always-on hook
// (content/powersearch.ts) import()s on the first focus of Roblox's search box (#navbar-search-input).
// As you type, a list with pictures sits right above Roblox's own "in Games / Marketplace / ..." rows (Roblox's list is
// moved down by exactly our height, never covered): matching friends first, the exact username (banned accounts too,
// with the real picture rebuilt by revealApi), then people, experiences, communities and items.
// Sources, response parsing and limits are Power Search's (shared/powersearch.ts); order and friends: shared/navSuggest.ts.
// Cost: one keydown and one input listener on the box; requests 220 ms after typing stops; a newer keystroke aborts the
// older requests; results cached 5 minutes per text; the friends list is read once per tab (sessionStorage).
// Enter without a picked row is Roblox's normal search. Read-only: it only navigates.
import { h, injectStyle } from "../shared/dom";
import { getUser, getUsersByIds, rbx } from "../shared/api";
import { metaViewerId } from "../shared/session";
import { revealImage } from "../shared/revealApi";
import * as P from "../shared/powersearch";
import { cfgOf, shortcutLabel, type Cfg } from "../shared/powersearchCfg";
import {
  NAV_MIN_LEN, buildSections, chunks, exactSug, friendMatches, namelessFriends, parseFriends, parseUserReply, parseUsernameLookup, stepSelection, withNames,
  type Friend, type Pools, type Section, type Sug,
} from "../shared/navSuggest";

const CSS = `
#rx-nsd{position:fixed;z-index:1021;box-sizing:border-box;background:var(--rx-surface-0);color:var(--rx-text);border:1px solid var(--rx-line);border-bottom:0;border-radius:var(--rx-r2) var(--rx-r2) 0 0;box-shadow:var(--rx-shadow-2);font:14px/1.3 var(--rx-font);padding:4px 0;max-height:min(55vh,480px);overflow:auto;overscroll-behavior:contain}
#rx-nsd[hidden]{display:none}
#rx-nsd .rx-nsd-hd{padding:8px 12px 2px;font-size:12px;font-weight:600;color:var(--rx-text-muted)}
#rx-nsd a{display:flex;align-items:center;gap:10px;min-height:44px;padding:4px 12px;color:inherit;text-decoration:none;box-sizing:border-box}
#rx-nsd a:hover{background:var(--rx-hover)}
#rx-nsd a[aria-selected=true]{background:var(--rx-press)}
#rx-nsd .rx-nsd-th{flex:none;width:36px;height:36px;border-radius:var(--rx-r1);background:var(--rx-surface-3);overflow:hidden}
#rx-nsd .rx-nsd-th.rx-round{border-radius:50%}
#rx-nsd .rx-nsd-th img{display:block;width:100%;height:100%;object-fit:cover}
#rx-nsd .rx-nsd-ph{display:block;width:100%;height:100%;fill:var(--rx-text-muted);opacity:.55}
#rx-nsd .rx-nsd-tx{flex:1;min-width:0}
#rx-nsd .rx-nsd-t{display:flex;align-items:center;gap:6px;min-width:0;font-weight:600;color:var(--rx-text-strong)}
#rx-nsd .rx-nsd-t span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
#rx-nsd .rx-nsd-s{font-size:12px;color:var(--rx-text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-nsd .rx-nsd-chip{flex:none;font-size:11px;font-weight:600;line-height:16px;padding:0 6px;border-radius:var(--rx-pill);border:1px solid var(--rx-line-strong);color:var(--rx-text)}
#rx-nsd .rx-nsd-chip.rx-ban{border-color:transparent;background:var(--rx-neg-soft);color:var(--rx-neg)}
#rx-nsd a.rx-nsd-ps{min-height:40px;border-top:1px solid var(--rx-line);margin-top:4px;font-weight:600;color:var(--rx-text-strong)}
#rx-nsd .rx-nsd-ps .icon{flex:none;width:20px;height:20px;margin:0 8px}
#rx-nsd .rx-nsd-ps kbd{margin-left:auto;font:600 11px var(--rx-font);color:var(--rx-text-muted)}
.navbar-search.rx-nsd-on .new-dropdown-menu{translate:0 var(--rx-nsd-h,0px);border-top-left-radius:0!important;border-top-right-radius:0!important}
`;

const SOURCES = ["users", "games", "groups", "items"] as const;
type Src = (typeof SOURCES)[number];
const caches = Object.fromEntries(SOURCES.map((s) => [s, new P.TtlCache<Sug[]>(5 * 60_000, 60)])) as Record<Src, P.TtlCache<Sug[]>>;
const exactCache = new P.TtlCache<Sug | null>(5 * 60_000, 60);
const pacer = new P.Pacer({ users: 250, games: 250, items: 5200, groups: 400 });
const sessionId = crypto.randomUUID();

let input: HTMLInputElement, box: HTMLElement;
let friends: Friend[] = [];
let pools: Pools = { friends: [], exact: null, users: [], games: [], groups: [], items: [] };
let rows: Sug[] = [], sel = -1, seq = 0, timer = 0;
let ctl: AbortController | null = null;
const thumbs = new Map<string, string>();

// RoGold #59 "Power Search Dropdown" folded in here (src/main-1.js:111426, 162945): instead of a second dropdown, the last row of these
// suggestions opens Power Search with the typed text (search.navPower, on by default; needs Power Search). Settings are read from storage
// directly so this module does not carry the settings runtime.
let ps: Cfg | null = null, psListen = false;
const readPs = (v: unknown) => { const st = (v ?? {}) as Record<string, boolean | string | number>; ps = st["search.navPower"] !== false && st["search.enabled"] !== false ? cfgOf(st) : null; };
const footerOn = () => !!ps && document.activeElement === input && input.value.trim().length >= NAV_MIN_LEN;
function openPs() {
  const c = ps, text = input.value.trim();
  if (!c) return;
  hide(); input.blur();
  (import(/* @vite-ignore */ chrome.runtime.getURL("content/powersearch-ui.js")) as Promise<{ openSearchWith(c: Cfg, t: string): void }>)
    .then((m) => m.openSearchWith(c, text)).catch(() => {});
}
function footer(i: number): HTMLElement {
  const keys = shortcutLabel(ps?.shortcut ?? "");
  return h("a", { href: "#", role: "option", id: `rx-nsd-${i}`, class: "rx-nsd-ps", "aria-selected": String(i === sel), "data-rx-sug": "rx:ps",
    onmousedown: (e: Event) => e.preventDefault(), onclick: (e: Event) => { e.preventDefault(); openPs(); } },
  h("span", { class: "icon icon-regular-magnifying-glass", "aria-hidden": "true" }), h("span", null, "Open in Power Search"), keys ? h("kbd", null, keys) : null);
}

// ── friends: once per tab ────────────────────────────────────────────────────
// The friends API now returns rows with EMPTY name/displayName (live 2026-12-18), so names come from users.roblox.com/v1/users
// (POST, 100 ids per request). The named list is kept in sessionStorage for 30 minutes: never fetched per keystroke.
const FRIENDS_KEY = "rx.nsd.friends.v2", FRIENDS_TTL = 30 * 60_000;
async function loadFriends(): Promise<void> {
  const me = metaViewerId();
  if (!me) return;
  try {
    const s = JSON.parse(sessionStorage.getItem(FRIENDS_KEY) ?? "null") as { u?: number; t?: number; f?: Friend[] } | null;
    if (s?.u === me && Array.isArray(s.f) && s.f.length && Date.now() - (s.t ?? 0) < FRIENDS_TTL) { friends = s.f; return; }
  } catch { /* storage blocked */ }
  try {
    const raw = parseFriends(await rbx<unknown>(`https://friends.roblox.com/v1/users/${me}/friends`, { ttl: 600_000, private: true, retry429: false }));
    const need = namelessFriends(raw);
    const got = need.length ? await Promise.all(chunks(need, 100).map((ids) => getUsersByIds(ids).catch(() => null))) : [];
    const named = need.length ? withNames(raw, got) : raw;
    friends = named;
    // a partial answer (a names batch failed) is used but not stored, so the next page load asks again
    if (!got.includes(null) && named.length) try { sessionStorage.setItem(FRIENDS_KEY, JSON.stringify({ u: me, t: Date.now(), f: named })); } catch { /* full or blocked */ }
  } catch { friends = []; }
}

// ── requests ─────────────────────────────────────────────────────────────────
class Limited extends Error { constructor(public retry: number) { super("429"); } }
async function get(url: string, signal: AbortSignal): Promise<unknown> {
  const res = await fetch(url, { credentials: "include", signal });
  if (res.status === 429) throw new Limited(Number(res.headers.get("retry-after")) || 30);
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}
function url(src: Src, text: string): string {
  const q = encodeURIComponent(text.slice(0, 60));
  const omni = (v: string) => `https://apis.roblox.com/search-api/omni-search?searchQuery=${q}&sessionId=${sessionId}&verticalType=${v}`;
  if (src === "users") return omni("user");
  if (src === "games") return omni("game");
  if (src === "groups") return `https://groups.roblox.com/v1/groups/search?keyword=${q}&prefix=false&limit=10`;
  return `https://catalog.roblox.com/v1/search/items/details?Keyword=${q}&Limit=10`;
}
const norm = (src: Src, raw: unknown, text: string): Sug[] =>
  src === "users" ? P.normalizeUsers(raw, text) : src === "games" ? P.normalizeGames(raw, text) : src === "groups" ? P.normalizeGroups(raw, text) : P.normalizeItems(raw, text);

/** The exact username, and whether Roblox says it is banned (two small cached calls; banned accounts link to ROXTRA's banned profile). */
async function exact(username: string): Promise<Sug | null> {
  const k = P.fold(username);
  const hit = exactCache.get(k);
  if (hit !== undefined) return hit;
  const acc = parseUsernameLookup(await rbx<unknown>("https://users.roblox.com/v1/usernames/users",
    { method: "POST", body: { usernames: [username], excludeBannedUsers: false }, ttl: 300_000, retry429: false }), username);
  let s: Sug | null = null;
  if (acc) {
    const u = parseUserReply(await getUser(acc.id).catch(() => null), acc.id);
    s = exactSug(acc, u?.banned === true);
  }
  exactCache.set(k, s);
  return s;
}

function run(text: string) {
  const my = ++seq;
  ctl?.abort();
  const ac = (ctl = new AbortController());
  const p = P.parseQuery(text);
  pools = { friends: friendMatches(friends, p.text), exact: null, users: [], games: [], groups: [], items: [] };
  paint();
  if (p.text.length < NAV_MIN_LEN || p.id?.kinds.length && p.text.length >= 7) return; // a pasted id: Roblox's own search handles it
  if (p.username) void exact(p.username).then((s) => { if (my === seq) { pools.exact = s; paint(); } }, () => {});
  for (const src of SOURCES) {
    if (src === "items" && p.text.length < 3) continue; // 12 item searches a minute: not for two letters
    const hit = caches[src].get(P.fold(p.text));
    if (hit) { pools[src] = hit; continue; }
    if (pacer.blocked(src) > 0) continue;
    const fire = () => {
      if (my !== seq || ac.signal.aborted) return;
      const wait = pacer.wait(src);
      if (wait > 0) { setTimeout(fire, wait); return; }
      pacer.started(src);
      get(url(src, p.text), ac.signal).then((raw) => {
        const list = norm(src, raw, p.text);
        caches[src].set(P.fold(p.text), list);
        if (my === seq) { pools[src] = list; paint(); }
      }, (e: unknown) => { if (e instanceof Limited) pacer.limited(src, e.retry); });
    };
    fire();
  }
  paint();
}

// ── pictures ─────────────────────────────────────────────────────────────────
const THUMB: Record<P.Thumb["type"], (ids: string) => string> = {
  headshot: (ids) => `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${ids}&size=48x48&format=Webp&isCircular=false`,
  game: (ids) => `https://thumbnails.roblox.com/v1/games/icons?universeIds=${ids}&returnPolicy=PlaceHolder&size=50x50&format=Webp&isCircular=false`,
  asset: (ids) => `https://thumbnails.roblox.com/v1/assets?assetIds=${ids}&returnPolicy=PlaceHolder&size=75x75&format=Webp&isCircular=false`,
  bundle: (ids) => `https://thumbnails.roblox.com/v1/bundles/thumbnails?bundleIds=${ids}&size=150x150&format=Webp`,
  group: (ids) => `https://thumbnails.roblox.com/v1/groups/icons?groupIds=${ids}&size=150x150&format=Webp&isCircular=false`,
};
// A banned account has its own key: if the same id was asked as a normal headshot first (Roblox answers "Blocked", no picture),
// the banned row must still ask for the rebuilt picture (live 2026-12-18: the banned exact match showed an empty grey circle).
const thumbKey = (r: Sug): string => (!r.thumb ? "" : r.banned && r.id ? `banned:${r.id}` : `${r.thumb.type}:${r.thumb.id}`);
/** Neutral person icon (theme colours, no request). */
function placeholder(): Element {
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 36 36"); svg.setAttribute("class", "rx-nsd-ph"); svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(NS, "path");
  p.setAttribute("d", "M18 9a6 6 0 1 1 0 12a6 6 0 0 1 0-12zM7 32c1-6 5.5-9 11-9s10 3 11 9z");
  svg.append(p);
  return svg;
}
const asked = new Set<string>();
function loadThumbs() {
  const want = new Map<P.Thumb["type"], number[]>();
  for (const r of rows) {
    if (!r.thumb) continue;
    const k = thumbKey(r);
    if (asked.has(k)) continue;
    asked.add(k);
    // only the single exact-match banned row gets here: one cached rebuild per user per tab (revealApi), never per keystroke
    if (r.banned && r.id) { void revealImage(r.id).then((u) => { if (u) { thumbs.set(k, u); fill(k); } else setTimeout(() => asked.delete(k), 90_000); }); continue; }
    (want.get(r.thumb.type) ?? want.set(r.thumb.type, []).get(r.thumb.type)!).push(r.thumb.id);
  }
  for (const [type, ids] of want) {
    rbx<{ data?: { targetId: number; state: string; imageUrl: string | null }[] }>(THUMB[type](ids.join(",")), { ttl: 600_000, retry429: false }).then((res) => {
      for (const d of res.data ?? []) {
        if (d.state !== "Completed" || !d.imageUrl || !/^https:\/\/[\w.-]+\.rbxcdn\.com\//.test(d.imageUrl)) continue;
        const k = `${type}:${d.targetId}`;
        thumbs.set(k, d.imageUrl); fill(k);
      }
    }, () => {});
  }
}
function fill(k: string) {
  const u = thumbs.get(k);
  if (u) box.querySelectorAll<HTMLElement>(`[data-th="${k}"]`).forEach((el) => { if (!el.querySelector("img")) el.replaceChildren(h("img", { src: u, alt: "" })); });
}

// ── drawing ──────────────────────────────────────────────────────────────────
function row(r: Sug, i: number): HTMLElement {
  const k = thumbKey(r);
  const th = h("span", { class: "rx-nsd-th" + (r.kind === "user" ? " rx-round" : ""), "data-th": k || null, "aria-hidden": "true" });
  const u = k && thumbs.get(k);
  if (u) th.append(h("img", { src: u, alt: "" }));
  else if (r.banned) th.append(placeholder()); // Roblox has no picture for a banned account: a neutral person until the rebuilt one arrives
  const chips = [
    r.banned ? h("span", { class: "rx-nsd-chip rx-ban" }, "Banned") : null,
    r.badge === "Verified" ? h("span", { class: "rx-nsd-chip", title: "Verified" }, "Verified") : null,
  ];
  return h("a", { href: P.absoluteUrl(r.href ?? "/"), role: "option", id: `rx-nsd-${i}`, "aria-selected": String(i === sel), "data-kind": r.kind, "data-rx-sug": r.key,
    onmousedown: (e: Event) => e.preventDefault() }, // keep the box focused until the click navigates
  th, h("span", { class: "rx-nsd-tx" }, h("span", { class: "rx-nsd-t" }, h("span", null, r.title), ...chips), r.sub ? h("span", { class: "rx-nsd-s" }, r.sub) : null));
}

function place() {
  const wrap = input.closest<HTMLElement>(".navbar-search");
  if (!wrap) return;
  const ul = wrap.querySelector<HTMLElement>(".new-dropdown-menu");
  const shown = !!ul && ul.getClientRects().length > 0 && getComputedStyle(ul).display !== "none";
  const r = (shown ? ul! : wrap).getBoundingClientRect();
  const top = shown ? parseFloat(getComputedStyle(ul!).top) || r.top : wrap.getBoundingClientRect().bottom;
  box.style.left = `${Math.round(r.left)}px`;
  box.style.top = `${Math.round(top)}px`;
  box.style.width = `${Math.round(Math.max(shown ? ul!.offsetWidth : r.width, 320))}px`;
  wrap.style.setProperty("--rx-nsd-h", `${box.offsetHeight}px`);
  wrap.classList.toggle("rx-nsd-on", shown);
}

function hide() {
  box.hidden = true; sel = -1;
  input.removeAttribute("aria-activedescendant");
  const wrap = input.closest<HTMLElement>(".navbar-search");
  wrap?.classList.remove("rx-nsd-on");
}

function paint() {
  const text = input.value.trim();
  const sections: Section[] = document.activeElement === input && text.length >= NAV_MIN_LEN ? buildSections(pools) : [];
  const prev = rows[sel]?.key;
  rows = sections.flatMap((s) => s.items);
  const foot = footerOn();
  sel = prev ? rows.findIndex((r) => r.key === prev) : sel === rows.length && foot ? sel : -1;
  if (!rows.length && !foot) { hide(); return; }
  let i = 0;
  box.replaceChildren(...sections.flatMap((s) => [h("div", { class: "rx-nsd-hd", role: "presentation" }, s.label), ...s.items.map((r) => row(r, i++))]), ...(foot ? [footer(i)] : []));
  box.hidden = false;
  if (sel >= 0) input.setAttribute("aria-activedescendant", `rx-nsd-${sel}`); else input.removeAttribute("aria-activedescendant");
  place();
  requestAnimationFrame(place); // Roblox opens its own list in the same frame: measure again once it is laid out
  loadThumbs();
}

function select(n: number) {
  sel = n;
  box.querySelectorAll("a[role=option]").forEach((a, i) => a.setAttribute("aria-selected", String(i === n)));
  if (n >= 0) { input.setAttribute("aria-activedescendant", `rx-nsd-${n}`); box.querySelector(`#rx-nsd-${n}`)?.scrollIntoView({ block: "nearest" }); }
  else input.removeAttribute("aria-activedescendant");
}

// Window capture: runs before React's own handlers on the box, so Roblox only sees keys we leave alone.
function onKey(e: KeyboardEvent) {
  if (e.target !== input || box.hidden || e.isComposing) return;
  const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (e.key === "ArrowDown") {
    const n = stepSelection(rows.length + (footerOn() ? 1 : 0), sel, 1);
    if (n === -1) { select(-1); return; } // past our last row: Roblox's own rows take over
    stop(); select(n);
  } else if (e.key === "ArrowUp" && sel >= 0) { stop(); select(sel - 1); }
  else if (e.key === "Enter" && sel === rows.length && footerOn()) { stop(); openPs(); }
  else if (e.key === "Enter" && sel >= 0 && rows[sel]?.href) {
    stop();
    const href = P.absoluteUrl(rows[sel].href!);
    if (e.ctrlKey || e.metaKey) window.open(href, "_blank", "noopener"); else location.assign(href);
  } else if (e.key === "Escape") hide();
}

const onResize = () => { if (!box.hidden) place(); };

export function attach(el: HTMLInputElement): void {
  if (input === el) return;
  input = el;
  injectStyle("rx-nsd-style", CSS);
  box = document.getElementById("rx-nsd") ?? h("div", { id: "rx-nsd", role: "listbox", "aria-label": "Suggestions", hidden: true });
  // Inside Roblox's search wrapper, next to its own list: same stacking context, so Roblox's page dimming never covers ours.
  (input.closest(".navbar-search") ?? document.body).append(box);
  input.setAttribute("aria-controls", "rx-nsd");
  window.addEventListener("keydown", onKey, true);
  if (!psListen) {
    psListen = true;
    void chrome.storage.local.get("roxtra.settings").then((g) => readPs(g["roxtra.settings"]), () => {});
    chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && c["roxtra.settings"]) readPs(c["roxtra.settings"].newValue); });
  }
  input.addEventListener("input", () => { clearTimeout(timer); const v = input.value; pools.friends = friendMatches(friends, P.parseQuery(v).text); paint(); timer = window.setTimeout(() => run(v), 220); });
  input.addEventListener("focus", () => { if (input.value.trim().length >= NAV_MIN_LEN) run(input.value); });
  input.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== input) hide(); }, 120));
  window.addEventListener("resize", onResize, { passive: true }); // same function each time: never added twice
  if (!friends.length) void loadFriends().then(() => { if (document.activeElement === input && input.value.trim()) run(input.value); });
}
