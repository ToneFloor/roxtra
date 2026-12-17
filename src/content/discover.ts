// Discovery tools on /charts* and /discover*: local playlists, sort/filter of the cards already on the page,
// a local "hide" list, and the exact like ratio on cards. Everything is lazy and local:
//  - cards are noticed by event-driven scans (load, scroll, click; debounced), never by a page-wide MutationObserver or a timer loop;
//  - each card is decorated (buttons, votes request) only when ONE IntersectionObserver says it is near the screen;
//  - votes go out in batches of up to 100 universes (games.roblox.com/v1/games/votes), cached 10 minutes;
// Sorting uses CSS `order` and filtering a class, so Roblox's own list elements are never moved or removed.
// Checked live logged out on 2026-12-15: /charts (and /discover, which redirects to /charts?device=computer&country=us),
// cards are `li.game-card > .game-card-container > a.game-card-link#<universeId>` inside `ul.game-cards` (display:flex).
// NOT checked logged in: the signed-in /discover page may use other markup; the bar then falls back to a floating one.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { icon } from "../shared/icons";
import { rbx } from "../shared/api";
import { myKey } from "../shared/userData";
import * as D from "../shared/discover";
import { ensureStyle, hiddenOp, loadHidden, loadPlaylists, openAddToPlaylist, openBlockList, openPlaylists, popAt, type GameRef } from "../shared/discoverUi";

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
`;

let S: Settings = {};
let hidden = new Set<number>();
let rules: D.BlockRules = { keywords: [], creators: [] };
/** who made each universe (from games.roblox.com/v1/games): asked only while creator rules exist */
const makers = new Map<number, D.Maker>();
const makerQueue = new Set<number>();
let makerTimer = 0;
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
  ids(u: HTMLElement, a: HTMLAnchorElement | null = Cards.link(u)) {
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
  const { universeId, placeId: rootPlaceId } = Cards.ids(li);
  if (!universeId || !rootPlaceId) return null;
  return { universeId, rootPlaceId, name: Cards.name(li) };
}

// React can recycle a tile without changing the list. Observe link identity, not the entire page.
const links = new WeakMap<HTMLElement, HTMLAnchorElement>();
const changedLinks = new MutationObserver((records) => {
  for (const target of new Set(records.map((r) => r.target as Element))) {
    const li = target.closest<HTMLElement>(UNIT);
    if (li) indexCard(li);
  }
  if (viewActive()) applyView(); else updateStatus();
});

function indexCard(li: HTMLElement) {
  const link = Cards.link(li);
  if (!link) return;
  const u = Cards.ids(li, link).universeId;
  if (li.dataset.rxDc) {
    li.querySelectorAll(".rx-dc-cardbtn,.rx-dc-like").forEach((el) => el.remove());
    if (li.dataset.rxR) Cards.ratingEl(li)?.removeAttribute("title");
    delete li.dataset.rxR;
    delete li.dataset.rxHide;
    io.unobserve(li);
  } else {
    li.dataset.rxDc = "1";
    li.dataset.rxK = String(++seq);
    const p = li.parentElement!;
    const n = idxOf.get(p) ?? 0;
    idxOf.set(p, n + 1);
    li.dataset.rxI = String(n);
  }
  links.set(li, link);
  changedLinks.observe(link, { attributeFilter: ["href", "id"] });
  if (!u) { delete li.dataset.rxU; return; }
  li.dataset.rxU = String(u);
  refreshHide(li);
  wantMaker(u);
  io.observe(li);
}

function scan() {
  scanTimer = 0;
  ensureBar();
  for (const li of document.querySelectorAll<HTMLElement>(UNIT)) {
    if (!links.get(li)?.isConnected) indexCard(li);
  }
  if (viewActive()) applyView(); else updateStatus();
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
    add.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); const current = gameOf(li); if (current) void openAddToPlaylist(add, current); });
    container.append(add);
  }
  if (S["discover.hide"]) {
    const hide = h("button", { class: "rx-dc-cardbtn rx-dc-hidebtn", type: "button", title: "Hide this experience (only on this device)", "aria-label": `Hide ${game.name}` }, icon("close", 14));
    hide.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); const current = gameOf(li); if (current) void hideGame(current); });
    container.append(hide);
  }
  refreshHide(li); // the name can arrive after the first scan
  if (S["discover.likeRatio"]) wantVotes(game.universeId);
}

// ── hide: single games plus the block rules (keywords by name, creators by who made it) ──
function refreshHide(li: HTMLElement) {
  const u = Number(li.dataset.rxU);
  const hit = S["discover.hide"] && (hidden.has(u) || (D.hasRules(rules) && !!D.blockReason(rules, { name: Cards.name(li), creator: makers.get(u) ?? null })));
  if (hit) li.dataset.rxHide = "1"; else delete li.dataset.rxHide;
}
function wantMaker(u: number) {
  if (!S["discover.hide"] || !rules.creators.length || makers.has(u)) return;
  makerQueue.add(u);
  makerTimer ||= window.setTimeout(flushMakers, 250);
}
async function flushMakers() {
  makerTimer = 0;
  const ids = [...makerQueue];
  makerQueue.clear();
  for (let i = 0; i < ids.length; i += 50) {
    const r = await rbx<unknown>(`https://games.roblox.com/v1/games?universeIds=${ids.slice(i, i + 50).join(",")}`, { ttl: 600_000, retry429: false }).catch(() => null);
    for (const [u, m] of D.gameMakers(r)) makers.set(u, m);
  }
  for (const li of Cards.all("[data-rx-u]")) refreshHide(li);
  updateStatus();
}

async function hideGame(g: GameRef) {
  const st = await hiddenOp({ type: "hide", universeId: g.universeId, name: g.name }).catch(() => null);
  if (!st) return;
  syncHidden(st);
}
function syncHidden(st: D.HiddenState) {
  hidden = new Set(Object.keys(st.items).map(Number));
  rules = { keywords: st.keywords, creators: st.creators };
  for (const li of Cards.all("[data-rx-u]")) { refreshHide(li); wantMaker(Number(li.dataset.rxU)); }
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
    const byU = new Map<number, HTMLElement[]>(); // one document query for the whole batch, not one per game
    for (const li of Cards.all("[data-rx-u]")) { const k = Number(li.dataset.rxU); (byU.get(k) ?? byU.set(k, []).get(k)!).push(li); }
    for (const d of r?.data ?? []) { votes.set(d.id, { up: d.upVotes, down: d.downVotes }); applyVotes(d.id, byU.get(d.id) ?? []); }
  }
  if (viewActive() && viewState.sort === "rating") applyView();
}
function applyVotes(u: number, cards: HTMLElement[] = Cards.all(`[data-rx-u="${u}"]`)) {
  const v = votes.get(u);
  if (!v) return;
  const exact = D.likeExact(v.up, v.down), pct = D.likePercent(v.up, v.down);
  if (exact == null || pct == null) return;
  const tip = `${exact} liked (${v.up.toLocaleString()} up, ${v.down.toLocaleString()} down)`;
  for (const li of cards) {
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
  // every layout read first, then the writes: no forced layout between groups
  const orderable = new Map<Element, boolean>();
  if (active && viewState.sort !== "default") for (const parent of groups.keys()) orderable.set(parent, canOrder(parent));
  for (const [parent, lis] of groups) {
    if (!active) { for (const li of lis) { li.style.removeProperty("order"); delete li.dataset.rxOff; } continue; }
    const rows = lis.map(rowOf);
    const byKey = new Map(lis.map((li) => [Number(li.dataset.rxK), li]));
    const cannot = viewState.sort !== "default" && orderable.get(parent) === false;
    if (cannot) unsortable++;
    const order = cannot ? null : D.orderCards(rows, viewState.sort, viewState.dir);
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
// the built-in Bookmarks list counts only once it holds something (an account with no playlists says 0, not 1)
async function updatePlBtn() { if (plBtn) plBtn.textContent = `Playlists (${(await loadPlaylists()).lists.filter((l) => l.id !== D.BOOKMARKS_LIST_ID || l.items.length).length})`; }

function buildBar(): HTMLElement {
  const el = h("div", { id: "rx-dc", role: "toolbar", "aria-label": "Roxtra discovery tools" });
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
      h("div", { class: "rx-dc-row" },
        h("button", { class: "rx-dc-btn", id: "rx-dc-blocklist", type: "button", onclick: () => { document.querySelectorAll(".rx-dc-pop[data-rx-hid]").forEach((e) => e.remove()); void openBlockList(syncHidden); } },
          `Block list (${rules.keywords.length + rules.creators.length})`),
        items.length ? h("button", { class: "rx-dc-btn danger", type: "button", onclick: async () => { const n = await hiddenOp({ type: "clear" }); syncHidden(n); draw(n); } }, "Unhide all") : null));
  };
  draw(st);
  popAt(hiddenBtn, pop);
}

// ── boot ─────────────────────────────────────────────────────────────────────
loadSettings().then(async (s) => {
  S = s;
  const any = ["discover.playlists", "discover.chartTools", "discover.hide", "discover.likeRatio"].some((k) => s[k]);
  if (!any) return;
  ensureStyle();
  injectStyle("rx-dc-page", PAGE_CSS);
  if (s["discover.hide"]) { const st = await loadHidden(); hidden = new Set(Object.keys(st.items).map(Number)); rules = { keywords: st.keywords, creators: st.creators }; }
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
