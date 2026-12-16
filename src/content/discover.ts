// Discovery tools on /charts* and /discover*: Surprise me (roulette), local playlists, sort/filter of the cards already on the page,
// a local "hide" list, and the exact like ratio on cards. Everything is lazy and local:
//  - cards are noticed by event-driven scans (load, scroll, click; debounced), never by a page-wide MutationObserver or a timer loop;
//  - each card is decorated (buttons, votes request) only when ONE IntersectionObserver says it is near the screen;
//  - votes go out in batches of up to 100 universes (games.roblox.com/v1/games/votes), cached 10 minutes;
//  - Roblox's lists for the roulette (apis.roblox.com/explore-api/v1/get-sorts) are fetched only when you click Surprise me.
// Sorting uses CSS `order` and filtering a class, so Roblox's own list elements are never moved or removed.
// Checked live logged out on 2026-12-15: /charts (and /discover, which redirects to /charts?device=computer&country=us),
// cards are `li.game-card > .game-card-container > a.game-card-link#<universeId>` inside `ul.game-cards` (display:flex).
// NOT checked logged in: the signed-in /discover page may use other markup; the bar then falls back to a floating one.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor, closeAnimated } from "../shared/dom";
import { icon } from "../shared/icons";
import { rbx } from "../shared/api";
import { viewerId } from "../shared/session";
import { myKey } from "../shared/userData";
import { migratePlaytime } from "../shared/playtime";
import * as D from "../shared/discover";
import { ensureStyle, gameIcons, hiddenOp, loadHidden, loadPlaylists, openAddToPlaylist, openPlaylists, popAt, readKey, type GameRef } from "../shared/discoverUi";

// Two card markups (checked live 2026-12-15, see docs/port/specs/live-selectors.md):
//  logged out: li.game-card > .game-card-container > a.game-card-link#<universeId>      (ul.game-cards is display:flex)
//  logged in:  div#collection-carousel-item > .height-full > div.sdui-game-tile > a.sdui-game-tile-primary[href with ?placeId=&universeId=] + footer
//              (the id "collection-carousel-item" repeats on every item: only ever reached with a selector, never getElementById)
// One small adapter (Cards below) answers every question about a card, so nothing else knows which markup it is.
const UNIT = 'li.game-card, div[id="collection-carousel-item"]';
const DC = "[data-rx-dc]";
const PAGE_CSS = `
#rx-dc{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:6px 0 12px;font:13px var(--rx-font);color:var(--rx-text)}
#rx-dc.rx-float{position:fixed;left:16px;bottom:64px;z-index:9999;margin:0;padding:8px 10px;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:var(--rx-shadow-2);max-width:calc(100vw - 32px)}
#rx-dc .rx-dc-in{flex:none;width:130px;border-radius:999px;padding:5px 12px}
#rx-dc .rx-dc-in.num{width:122px}
#rx-dc select.rx-dc-in{width:auto}
#rx-dc-status{color:var(--rx-text-muted);font-size:12px}
${DC}[data-rx-hide="1"],${DC}[data-rx-off="1"]{display:none!important}
${DC} .game-card-container,${DC} .sdui-game-tile{position:relative}
.rx-dc-cardbtn{position:absolute;top:6px;width:26px;height:26px;padding:0;border-radius:50%;border:0;background:rgba(0,0,0,.65);color:#fff;cursor:pointer;font:700 16px/26px var(--rx-font);text-align:center;opacity:0;transition:opacity var(--rx-dur-1) var(--rx-ease);z-index:3}
.rx-dc-addbtn{left:6px}.rx-dc-hidebtn{right:6px}
.rx-dc-cardbtn:hover{background:var(--rx-primary)}
${DC}:hover .rx-dc-cardbtn,.rx-dc-cardbtn:focus{opacity:1}
@media (hover:none){.rx-dc-cardbtn{opacity:.85}}
.rx-dc-like{display:inline-flex;align-items:center;gap:4px;font-size:12px;opacity:.85;margin-right:6px}
.rx-dc-rl{margin:0 0 14px;padding:12px;border-radius:var(--rx-r3);background:var(--rx-surface-1);border:1px solid var(--rx-line-strong);font:13px var(--rx-font);color:var(--rx-text)}
.rx-dc-rl .hd{display:flex;align-items:center;gap:8px;margin-bottom:8px}.rx-dc-rl .hd h3{margin:0;flex:1;font-size:16px;color:var(--rx-text-strong)}
.rx-dc-rl .fl{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center}
.rx-dc-rl label{display:inline-flex;gap:6px;align-items:center}
.rx-dc-rl .rx-dc-in{width:92px;flex:none}
.rx-dc-rl .note{color:var(--rx-text-muted);font-size:12px;margin-top:6px}
.rx-dc-rcard{display:flex;gap:14px;align-items:center;margin-top:10px;padding:10px;border-radius:var(--rx-r2);background:var(--rx-surface-2)}
.rx-dc-rcard img,.rx-dc-rcard .ph{width:110px;height:110px;border-radius:var(--rx-r2);object-fit:cover;background:var(--rx-surface-3);flex:none}
.rx-dc-rcard .tx{flex:1;min-width:0}
.rx-dc-rcard h4{margin:0 0 4px;font-size:18px;color:var(--rx-text-strong);overflow-wrap:anywhere}
.rx-dc-rcard .meta{opacity:.8;margin-bottom:8px}
.rx-dc-rcard .acts{display:flex;flex-wrap:wrap;gap:8px}
`;

let S: Settings = {};
let hidden = new Set<number>();
let seq = 0;
const idxOf = new WeakMap<Element, number>();
const votes = new Map<number, { up: number; down: number }>();
const queue = new Set<number>();
let voteTimer = 0;
let scanTimer = 0;
let viewState = { sort: "default" as D.CardSort, dir: "desc" as "asc" | "desc", filter: D.emptyCardFilter() };
let bar: HTMLElement | null = null;
let statusEl: HTMLElement | null = null;

const q = <T extends Element>(el: ParentNode, sel: string) => el.querySelector<T>(sel);
const viewActive = () => viewState.sort !== "default" || D.isCardFiltering(viewState.filter);

// ── cards (the adapter) ──────────────────────────────────────────────────────
const isClassic = (u: Element) => u.matches("li.game-card");
const Cards = {
  link: (u: HTMLElement) => q<HTMLAnchorElement>(u, isClassic(u) ? "a.game-card-link" : "a.sdui-game-tile-primary"),
  /** universe id, place id */
  ids(u: HTMLElement) {
    const a = Cards.link(u);
    if (!a) return { universeId: null, placeId: null };
    const f = D.idsFromHref(a.href);
    return { universeId: isClassic(u) ? D.universeIdFromCard(a.id, a.href) : f.universeId, placeId: f.placeId };
  },
  nameEl: (u: HTMLElement) => q<HTMLElement>(u, isClassic(u) ? ".game-card-name" : 'div[data-sdui-text].text-title-medium'),
  ratingEl: (u: HTMLElement) => q<HTMLElement>(u, isClassic(u) ? ".vote-percentage-label" : '[data-testid="tile-footer-left"] span[data-sdui-text]'),
  playersEl: (u: HTMLElement) => q<HTMLElement>(u, isClassic(u) ? ".playing-counts-label" : '[data-testid="tile-footer-right"] span[data-sdui-text]'),
  /** where the +/x buttons go: a sibling of the link, never inside it (a click there would open the game) */
  host: (u: HTMLElement) => q<HTMLElement>(u, isClassic(u) ? ".game-card-container" : ".sdui-game-tile"),
  /** where a rating chip goes when the card has no rating of its own */
  infoEl: (u: HTMLElement) => q<HTMLElement>(u, isClassic(u) ? ".game-card-info" : '[data-testid="tile-footer-left"]'),
  name: (u: HTMLElement) => { const e = Cards.nameEl(u); return (isClassic(u) ? e?.getAttribute("title") : null) || e?.textContent?.trim() || ""; },
  all: (sel = "") => [...document.querySelectorAll<HTMLElement>(sel ? `${DC}${sel}` : DC)],
};
function gameOf(li: HTMLElement): GameRef | null {
  const universeId = Number(li.dataset.rxU);
  const rootPlaceId = Cards.ids(li).placeId;
  if (!universeId || !rootPlaceId) return null;
  return { universeId, rootPlaceId, name: Cards.name(li) };
}

function scan() {
  scanTimer = 0;
  ensureBar();
  for (const li of document.querySelectorAll<HTMLElement>(UNIT)) {
    if (li.dataset.rxDc) continue;
    const u = Cards.ids(li).universeId;
    if (!u) continue;
    li.dataset.rxDc = "1";
    li.dataset.rxU = String(u);
    li.dataset.rxK = String(++seq);
    const p = li.parentElement;
    if (p) { const n = idxOf.get(p) ?? 0; idxOf.set(p, n + 1); li.dataset.rxI = String(n); }
    if (S["discover.hide"] && hidden.has(u)) li.dataset.rxHide = "1";
    io.observe(li);
  }
  if (viewActive()) applyView();
  updateStatus();
}
const schedule = () => { scanTimer ||= window.setTimeout(scan, 350); };

// one observer for every card; decorate once, when it is near the screen
const io = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    io.unobserve(e.target);
    decorate(e.target as HTMLElement);
  }
}, { rootMargin: "400px" });

function decorate(li: HTMLElement) {
  const container = Cards.host(li);
  const game = gameOf(li);
  if (!container || !game || q(container, ".rx-dc-cardbtn")) return;
  if (S["discover.playlists"]) {
    const add = h("button", { class: "rx-dc-cardbtn rx-dc-addbtn", type: "button", title: "Add to a playlist", "aria-label": `Add ${game.name} to a playlist` }, icon("plus", 14));
    add.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); void openAddToPlaylist(add, game); });
    container.append(add);
  }
  if (S["discover.hide"]) {
    const hide = h("button", { class: "rx-dc-cardbtn rx-dc-hidebtn", type: "button", title: "Hide this experience (only on this device)", "aria-label": `Hide ${game.name}` }, icon("close", 14));
    hide.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); void hideGame(game); });
    container.append(hide);
  }
  if (S["discover.likeRatio"]) wantVotes(game.universeId);
}

async function hideGame(g: GameRef) {
  const st = await hiddenOp({ type: "hide", universeId: g.universeId, name: g.name }).catch(() => null);
  if (!st) return;
  syncHidden(st);
}
function syncHidden(st: D.HiddenState) {
  hidden = new Set(Object.keys(st.items).map(Number));
  for (const li of Cards.all("[data-rx-u]")) {
    if (S["discover.hide"] && hidden.has(Number(li.dataset.rxU))) li.dataset.rxHide = "1"; else delete li.dataset.rxHide;
  }
  updateHiddenBtn();
  updateStatus();
}

// ── like ratio ───────────────────────────────────────────────────────────────
function wantVotes(u: number) {
  if (votes.has(u)) { applyVotes(u); return; }
  queue.add(u);
  voteTimer ||= window.setTimeout(flushVotes, 200);
}
async function flushVotes() {
  voteTimer = 0;
  const ids = [...queue];
  queue.clear();
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const r = await rbx<{ data?: { id: number; upVotes: number; downVotes: number }[] }>(
      `https://games.roblox.com/v1/games/votes?universeIds=${chunk.join(",")}`, { ttl: 600_000, retry429: false }).catch(() => null);
    for (const d of r?.data ?? []) { votes.set(d.id, { up: d.upVotes, down: d.downVotes }); applyVotes(d.id); }
  }
  if (viewActive() && viewState.sort === "rating") applyView();
}
function applyVotes(u: number) {
  const v = votes.get(u);
  if (!v) return;
  const exact = D.likeExact(v.up, v.down), pct = D.likePercent(v.up, v.down);
  if (exact == null || pct == null) return;
  const tip = `${exact} liked (${v.up.toLocaleString()} up, ${v.down.toLocaleString()} down)`;
  for (const li of Cards.all(`[data-rx-u="${u}"]`)) {
    li.dataset.rxR = String(pct);
    const lab = Cards.ratingEl(li);
    if (lab) {
      lab.title = tip;
      // Roblox's own label can lag the live vote count; show the live value so the order we sort by matches what is shown.
      const shown = D.parsePercent(lab.textContent);
      if (shown != null && shown !== pct) lab.textContent = lab.textContent!.replace(/\d{1,3}\s*%/, `${pct}%`);
      continue;
    }
    const info = Cards.infoEl(li);
    if (info && !q(info, ".rx-dc-like")) info.prepend(h("span", { class: "rx-dc-like", title: tip }, `${pct}%`));
  }
}

// ── sort and filter ──────────────────────────────────────────────────────────
function rowOf(li: HTMLElement): D.CardRow {
  // Exact live votes first (Roblox's label can be stale); applyVotes rewrites a stale label to the live value, so the
  // order shown and the percentages shown always agree. The label is only the fallback before votes arrive.
  const ratio = li.dataset.rxR ? Number(li.dataset.rxR) : D.parsePercent(Cards.ratingEl(li)?.textContent);
  return {
    key: Number(li.dataset.rxK), index: Number(li.dataset.rxI ?? 0), ratio,
    name: Cards.name(li),
    players: D.parseCount(Cards.playersEl(li)?.textContent),
  };
}
/** CSS `order` only works on a flex or grid parent. Checked per container; a container that is neither keeps Roblox's order (it can still be filtered). */
const canOrder = (p: Element) => /^(inline-)?(flex|grid)$/.test(getComputedStyle(p).display);
let unsortable = 0;
function applyView() {
  const groups = new Map<Element, HTMLElement[]>();
  for (const li of Cards.all()) {
    if (!li.parentElement) continue;
    const g = groups.get(li.parentElement) ?? [];
    g.push(li);
    groups.set(li.parentElement, g);
  }
  const active = viewActive();
  unsortable = 0;
  for (const [parent, lis] of groups) {
    const rows = lis.map(rowOf);
    const byKey = new Map(lis.map((li) => [Number(li.dataset.rxK), li]));
    if (!active) { for (const li of lis) { li.style.removeProperty("order"); delete li.dataset.rxOff; } continue; }
    if (viewState.sort !== "default" && !canOrder(parent)) unsortable++;
    const order = viewState.sort !== "default" && !canOrder(parent) ? null : D.orderCards(rows, viewState.sort, viewState.dir);
    if (order) order.forEach((k, i) => { byKey.get(k)!.style.order = String(i); });
    else for (const li of lis) li.style.removeProperty("order");
    for (const r of rows) {
      const li = byKey.get(r.key)!;
      if (D.cardMatches(r, viewState.filter)) delete li.dataset.rxOff; else li.dataset.rxOff = "1";
    }
  }
  updateStatus();
}
function updateStatus() {
  if (!statusEl) return;
  const all = Cards.all();
  const nHide = new Set(all.filter((l) => l.dataset.rxHide === "1").map((l) => l.dataset.rxU)).size, nOff = all.filter((l) => l.dataset.rxOff === "1" && l.dataset.rxHide !== "1").length;
  const parts: string[] = [];
  if (nOff) parts.push(`${nOff} card${nOff === 1 ? "" : "s"} filtered out`);
  if (nHide) parts.push(`${nHide} hidden`);
  if (unsortable && viewState.sort !== "default") parts.push(`${unsortable} row${unsortable === 1 ? "" : "s"} cannot be re-ordered`);
  statusEl.textContent = parts.join(", ");
}

// ── bar ──────────────────────────────────────────────────────────────────────
let hiddenBtn: HTMLButtonElement | null = null;
let plBtn: HTMLButtonElement | null = null;
const debounce = (fn: () => void, ms: number) => { let t = 0; return () => { clearTimeout(t); t = window.setTimeout(fn, ms); }; };

function updateHiddenBtn() { if (hiddenBtn) hiddenBtn.textContent = `Hidden (${hidden.size})`; }
async function updatePlBtn() { if (plBtn) plBtn.textContent = `Playlists (${(await loadPlaylists()).lists.length})`; }

function buildBar(): HTMLElement {
  const el = h("div", { id: "rx-dc", role: "toolbar", "aria-label": "Roxtra discovery tools" });
  if (S["discover.roulette"]) el.append(h("button", { class: "rx-dc-btn primary", id: "rx-dc-surprise", type: "button", title: "Pick a random experience from Roblox's lists", onclick: () => void toggleRoulette() }, "Surprise me"));
  if (S["discover.playlists"]) {
    plBtn = h("button", { class: "rx-dc-btn", id: "rx-dc-playlists", type: "button", title: "Your local playlists", onclick: () => void openPlaylists() }, "Playlists");
    el.append(plBtn);
    void updatePlBtn();
  }
  if (S["discover.chartTools"]) {
    const sort = h("select", { class: "rx-dc-in", id: "rx-dc-sort", "aria-label": "Sort cards" }, D.CARD_SORTS.map((o) => h("option", { value: o.value }, o.value === "default" ? "Sort: Roblox order" : `Sort: ${o.label}`)));
    const dir = h("button", { class: "rx-dc-btn", id: "rx-dc-dir", type: "button", title: "Sort direction", "aria-label": "Sort direction" }, "High to low");
    const name = h("input", { class: "rx-dc-in", id: "rx-dc-name", type: "search", placeholder: "Filter by name", "aria-label": "Filter cards by name" });
    const minP = h("input", { class: "rx-dc-in num", id: "rx-dc-minp", type: "number", min: "0", placeholder: "Min players", "aria-label": "Minimum players" });
    const minR = h("input", { class: "rx-dc-in num", id: "rx-dc-minr", type: "number", min: "0", max: "100", placeholder: "Min rating %", "aria-label": "Minimum rating percent" });
    const apply = () => {
      viewState = { sort: sort.value as D.CardSort, dir: viewState.dir, filter: { q: name.value, minPlayers: Math.max(0, Number(minP.value) || 0), minRating: Math.min(100, Math.max(0, Number(minR.value) || 0)) } };
      if (viewState.sort === "rating" && S["discover.likeRatio"]) { /* exact ratios arrive with the votes batch */ }
      applyView();
    };
    const d = debounce(apply, 150);
    sort.addEventListener("change", apply);
    name.addEventListener("input", d); minP.addEventListener("input", d); minR.addEventListener("input", d);
    dir.addEventListener("click", () => {
      viewState.dir = viewState.dir === "desc" ? "asc" : "desc";
      dir.textContent = viewState.dir === "desc" ? "High to low" : "Low to high";
      apply();
    });
    el.append(sort, dir, name, minP, minR);
  }
  if (S["discover.hide"]) {
    hiddenBtn = h("button", { class: "rx-dc-btn", id: "rx-dc-hidden", type: "button", title: "Experiences you hid on this device", onclick: () => void openHidden() }, "Hidden (0)");
    el.append(hiddenBtn);
    updateHiddenBtn();
  }
  statusEl = h("span", { id: "rx-dc-status", role: "status" });
  el.append(statusEl);
  return el;
}

function ensureBar() {
  bar ??= buildBar();
  if (bar.isConnected) return;
  const anchor = q<HTMLElement>(document, ".games-list-header");
  if (anchor) { bar.classList.remove("rx-float"); anchor.after(bar); }
  else if (document.querySelector(UNIT)) { /* unknown markup: float rather than guess a spot */ bar.classList.add("rx-float"); document.body.append(bar); }
  const rl = document.getElementById("rx-dc-rl");
  if (rl && bar.isConnected && !rl.isConnected) bar.after(rl);
}

async function openHidden() {
  if (!hiddenBtn) return;
  document.querySelectorAll(".rx-dc-pop[data-rx-hid]").forEach((e) => e.remove());
  const st = await loadHidden();
  const body = h("div");
  const pop = h("div", { class: "rx-dc-pop", "data-rx-hid": "1", role: "dialog", "aria-label": "Hidden experiences" }, h("h4", null, "Hidden experiences"), body);
  const draw = (s: D.HiddenState) => {
    const items = Object.values(s.items).sort((a, b) => b.at - a.at);
    body.replaceChildren(...(items.length ? items.map((it) =>
      h("label", null, h("span", { title: it.name }, it.name || `Experience ${it.universeId}`),
        h("button", { class: "rx-dc-btn", type: "button", onclick: async () => { const n = await hiddenOp({ type: "unhide", universeId: it.universeId }); syncHidden(n); draw(n); } }, "Unhide")))
      : [h("div", { class: "rx-dc-msg" }, "Nothing hidden.")]),
      ...(items.length ? [h("div", { class: "rx-dc-row" }, h("button", { class: "rx-dc-btn danger", type: "button", onclick: async () => { const n = await hiddenOp({ type: "clear" }); syncHidden(n); draw(n); } }, "Unhide all"))] : []));
  };
  draw(st);
  popAt(hiddenBtn, pop);
}

// ── roulette ─────────────────────────────────────────────────────────────────
const RL_KEY = "rx.dc.roulette";
let rlEl: HTMLElement | null = null;
let rlFilters = D.defaultRouletteFilters();
let pool: D.Candidate[] = [];
let token = "";
let pages = 0;
let poolDone = false;
let seen = new Set<number>();
let ex: D.Exclusions = { bookmarked: new Set(), played: new Set(), hidden: new Set() };
const sessionId = crypto.randomUUID();
let pickNo = 0;

function loadRlFilters() { try { rlFilters = D.normalizeRouletteFilters(JSON.parse(localStorage.getItem(RL_KEY) ?? "null")); } catch { rlFilters = D.defaultRouletteFilters(); } }
const saveRlFilters = () => { try { localStorage.setItem(RL_KEY, JSON.stringify(rlFilters)); } catch { /* ignore */ } };

/** One page of Roblox's sorts. The first page is what the Charts page shows (about 500 experiences); each next page adds more. */
async function fetchPage(): Promise<boolean> {
  const url = `https://apis.roblox.com/explore-api/v1/get-sorts?urlLocale=en_us&sessionId=${sessionId}${token ? `&sortsPageToken=${encodeURIComponent(token)}` : ""}`;
  const json = await rbx<unknown>(url, { ttl: 300_000, retry429: false }).catch(() => null);
  if (!json) return false;
  pages++;
  token = D.nextSortsToken(json);
  D.mergePool(pool, D.candidatesFromSorts(json));
  if (!token) poolDone = true;
  return true;
}
/** Fallback when the API is unreachable: what the page itself shows (no genre; rating from the card's label). */
function poolFromCards(): D.Candidate[] {
  const out: D.Candidate[] = [];
  for (const li of Cards.all("[data-rx-u]")) {
    const g = gameOf(li);
    if (!g) continue;
    const r = rowOf(li);
    out.push({ universeId: g.universeId, rootPlaceId: g.rootPlaceId, name: g.name, players: r.players ?? 0, up: r.ratio ?? 0, down: r.ratio == null ? 0 : 100 - r.ratio, genre: "" });
  }
  const unique: D.Candidate[] = [];
  D.mergePool(unique, out);
  return unique;
}
async function refreshExclusions() {
  const uid = await viewerId(); // playtime is stored per account: only the signed-in account's games count as "played" (none when logged out)
  if (uid) await migratePlaytime(chrome.storage.local, uid, Date.now()).catch(() => false); // old unscoped data goes to this account once
  const [bm, pt] = await Promise.all([readKey(D.BOOKMARKS_KEY), chrome.storage.local.get(D.playtimeKeys(Date.now(), uid))]);
  ex = { bookmarked: D.bookmarkedIds(bm), played: D.playedIds(pt, uid), hidden };
}

async function toggleRoulette() {
  if (rlEl?.isConnected) { closeAnimated(rlEl, { remove: true }); return; }
  loadRlFilters();
  buildRoulette();
  bar?.after(rlEl!);
  await pick(true);
}

function buildRoulette() {
  const num = (id: string, label: string, val: number, max: number, set: (n: number) => void) => {
    const inp = h("input", { class: "rx-dc-in", id, type: "number", min: "0", max: String(max), value: val ? String(val) : "", placeholder: "any", "aria-label": label });
    inp.addEventListener("input", () => { set(Math.min(max, Math.max(0, Math.floor(Number(inp.value) || 0)))); saveRlFilters(); redo(); });
    return h("label", null, label, inp);
  };
  const chk = (id: string, label: string, val: boolean, set: (b: boolean) => void) => {
    const inp = h("input", { type: "checkbox", id });
    inp.checked = val;
    inp.addEventListener("change", () => { set(inp.checked); saveRlFilters(); redo(); });
    return h("label", null, inp, label);
  };
  const redo = debounce(() => { seen = new Set(); void pick(true); }, 250);
  rlEl = h("div", { id: "rx-dc-rl", class: "rx-dc-rl", role: "region", "aria-label": "Discovery roulette" },
    h("div", { class: "hd" }, h("h3", null, "Discovery roulette"), h("button", { class: "rx-dc-x", type: "button", "aria-label": "Close", onclick: () => closeAnimated(rlEl, { remove: true }) }, icon("close", 16))),
    h("div", { class: "fl" },
      num("rx-rl-min", "Min players", rlFilters.minPlayers, 1e8, (n) => (rlFilters.minPlayers = n)),
      num("rx-rl-max", "Max players", rlFilters.maxPlayers, 1e8, (n) => (rlFilters.maxPlayers = n)),
      num("rx-rl-rate", "Min rating %", rlFilters.minRating, 100, (n) => (rlFilters.minRating = n)),
      chk("rx-rl-bm", "Skip bookmarked", rlFilters.skipBookmarked, (b) => (rlFilters.skipBookmarked = b)),
      chk("rx-rl-played", "Skip already played", rlFilters.skipPlayed, (b) => (rlFilters.skipPlayed = b)),
      chk("rx-rl-hid", "Skip hidden", rlFilters.skipHidden, (b) => (rlFilters.skipHidden = b))),
    h("div", { class: "note", id: "rx-rl-note" }),
    h("div", { id: "rx-rl-out" }));
}

/** Pick (and show) a random experience that passes the filters. Loads more of Roblox's lists, at most 3 pages in all, when few match. */
async function pick(first = false) {
  const out = document.getElementById("rx-rl-out"), note = document.getElementById("rx-rl-note");
  if (!out || !note) return;
  const mine = ++pickNo;
  if (first && !pool.length) {
    out.replaceChildren(h("div", { class: "rx-dc-msg" }, "Loading Roblox's lists..."));
    const ok = await fetchPage();
    if (!ok) { pool = poolFromCards(); poolDone = true; }
  }
  await refreshExclusions();
  let list = D.filterPool(pool, rlFilters, ex);
  while (list.length < 12 && !poolDone && pages < 3) {
    if (!(await fetchPage())) { poolDone = true; break; }
    list = D.filterPool(pool, rlFilters, ex);
  }
  if (mine !== pickNo) return; // a newer pick started
  const tracking = S["playtime.track"] === true;
  note.textContent = `${list.length} of ${pool.length} loaded experiences match.` + (rlFilters.skipPlayed && !tracking ? " Playtime tracking is off, so nothing counts as already played." : "") + (!poolDone ? " Reroll or loosen the filters to load more." : "");
  const r = D.pickRandom(list, seen);
  if (!r) { out.replaceChildren(h("div", { class: "rx-dc-msg" }, pool.length ? "Nothing matches these filters. Loosen them." : "Could not load Roblox's lists. Try again later.")); return; }
  seen.add(r.pick.universeId);
  showPick(out, r.pick);
}

function showPick(out: HTMLElement, c: D.Candidate) {
  const pct = D.likePercent(c.up, c.down);
  const img = h("img", { alt: "", width: 110, height: 110 });
  const game: GameRef = { universeId: c.universeId, rootPlaceId: c.rootPlaceId, name: c.name };
  const addBtn = h("button", { class: "rx-dc-btn", type: "button", onclick: () => void openAddToPlaylist(addBtn, game) }, "Add to playlist");
  const meta = [`${D.formatCount(c.players)} playing`, pct == null ? "no votes yet" : `${pct}% liked`, c.genre || null].filter(Boolean).join("  ·  ");
  out.replaceChildren(h("div", { class: "rx-dc-rcard", "data-u": c.universeId },
    h("div", { class: "ph" }, img),
    h("div", { class: "tx" },
      h("h4", null, c.name), h("div", { class: "meta" }, meta),
      h("div", { class: "acts" },
        h("button", { class: "rx-dc-btn primary", id: "rx-rl-reroll", type: "button", onclick: () => void pick() }, "Reroll"),
        h("a", { class: "rx-dc-btn", id: "rx-rl-open", href: `https://www.roblox.com/games/${c.rootPlaceId}`, title: "Opens the game page. Nothing joins automatically." }, "Open"),
        S["discover.playlists"] ? addBtn : null))));
  void gameIcons([c.universeId]).then((m) => { const src = m.get(c.universeId); if (src) { img.src = src; img.parentElement?.classList.remove("ph"); } });
}

// ── boot ─────────────────────────────────────────────────────────────────────
loadSettings().then(async (s) => {
  S = s;
  const any = ["discover.roulette", "discover.playlists", "discover.chartTools", "discover.hide", "discover.likeRatio"].some((k) => s[k]);
  if (!any) return;
  ensureStyle();
  injectStyle("rx-dc-page", PAGE_CSS);
  if (s["discover.hide"]) hidden = new Set(Object.keys((await loadHidden()).items).map(Number));
  await waitFor(`li.game-card, a.sdui-game-tile-primary`, 20000);
  scan();
  for (const t of [1500, 4000]) setTimeout(scan, t); // Roblox fills the page in stages; two cheap catch-up scans, then events only
  document.addEventListener("scroll", schedule, { passive: true, capture: true });
  document.addEventListener("click", schedule, { passive: true, capture: true });
  const [hiddenKey, listsKey] = await Promise.all([myKey(D.HIDDEN_KEY), myKey(D.PLAYLISTS_KEY)]); // this account's keys only (null while logged out)
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== "local") return;
    if (hiddenKey && c[hiddenKey]) syncHidden(D.normalizeHidden(c[hiddenKey].newValue));
    if (listsKey && c[listsKey]) void updatePlBtn();
  });
});
