// Game-page extras on /games/*: Subplaces tab, the Playlist button, badge sort / earned date / ownership,
// bot detector chip, friends who played. Everything is lazy: nothing is fetched until its UI is used or on screen.
// Adapted from RoValra (GPL-3.0) content/features/games/tab/Subplaces.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/gameBookmarks.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/badgeEarnedDate.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/badgeOwnership.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/badgeSort.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/about/botDetector.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/friendsPlayed.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor, closeAnimated } from "../shared/dom";
import { waitIn } from "../shared/waitin";
import { icon } from "../shared/icons";
import { rbx, getServers, getAvatar } from "../shared/api";
import { gameStartInfoUrl, parseGameStartType } from "../shared/avatareditor";
import { viewerId } from "../shared/session";
import { myKey, readMine, writeMine } from "../shared/userData";
import * as G from "../shared/gameextras";
import { ensureStyle, openAddToPlaylist } from "../shared/discoverUi";

const CSS = `
#rx-gx{display:flex;flex-direction:column;align-items:flex-start;gap:2px;margin:4px 0 0}
#rx-gx:empty{display:none}
.rx-gx-line{font:400 14px/1.4 var(--rx-font);color:var(--rx-text-muted);background:none;border:0;padding:0;text-align:left;text-decoration:none!important}
button.rx-gx-line,a.rx-gx-line{cursor:pointer}button.rx-gx-line:hover,a.rx-gx-line:hover{color:var(--rx-text);text-decoration:underline!important}
.rx-gx-line.warn-some{color:var(--rx-warn)}.rx-gx-line.warn-lots{color:var(--rx-neg)}
/* Five things do not fit in Roblox's 300px row, so the icons get one line and the votes the next. */
#rx-gx-favs{display:contents}.favorite-follow-vote-share:has(#rx-gx-favs>button){row-gap:8px}.favorite-follow-vote-share:has(#rx-gx-favs>button)>.voting-panel{flex-basis:100%}
.rx-gx-fav{display:flex;flex-direction:column;align-items:center;padding:0;background:none;border:0;color:inherit;font:400 12px var(--rx-font);cursor:pointer}
.rx-gx-fav svg{width:28px;height:28px;margin:0 0 4px;stroke-width:1.6;color:var(--rx-text-muted)}
.rx-gx-fav:hover svg{color:var(--rx-emph)}.rx-gx-fav.on svg{color:var(--rx-emph)}
.rx-gx-fav:focus-visible{outline:2px solid var(--rx-emph);outline-offset:2px;border-radius:var(--rx-r1)}
.rx-gx-sub input[type=search]{flex:1;min-width:0;font:13px var(--rx-font);padding:5px 8px;border-radius:var(--rx-r2);border:1px solid var(--rx-line-strong);background:var(--rx-surface-2);color:inherit}
.rx-gx-act{font:600 13px var(--rx-font);color:inherit;background:var(--rx-surface-2);border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:5px 12px;cursor:pointer}
.rx-gx-act.primary{background:var(--rx-primary);border-color:transparent;color:var(--rx-on-primary)}
.rx-gx-act.danger{color:var(--rx-neg)}
.rx-gx-act:disabled{opacity:.5;cursor:default}
.rx-gx-bg{position:fixed;inset:0;z-index:100000;background:var(--rx-scrim);display:flex;align-items:center;justify-content:center;animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
.rx-gx-modal{width:min(600px,calc(100% - 24px));max-height:82vh;overflow:auto;border-radius:var(--rx-r3);padding:16px;background:var(--rx-surface-1);color:var(--rx-text);box-shadow:var(--rx-shadow-2);animation:rx-pop-in var(--rx-dur-3) var(--rx-ease) both}
.rx-gx-modal h3{margin:0 0 8px;font-size:16px;font-weight:700;color:var(--rx-text-strong)}
.rx-gx-modal .rx-x{background:none;border:0;color:inherit;opacity:.6;cursor:pointer;font-size:16px;padding:0 4px}
.rx-gx-modal .rx-top{display:flex;align-items:center;gap:8px}.rx-gx-modal .rx-top h3{flex:1;margin:0}
.rx-gx-li{display:flex;gap:10px;align-items:center;padding:8px 0;border-top:1px solid var(--rx-line)}
.rx-gx-li img,.rx-gx-li .ph{width:48px;height:48px;border-radius:var(--rx-r2);object-fit:cover;background:var(--rx-surface-3);flex:none}
.rx-gx-li .tx{flex:1;min-width:0}.rx-gx-li .tx a{font-weight:700;color:var(--rx-text-strong);display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-gx-li .tx small,.rx-gx-msg{color:var(--rx-text-muted);font-size:12px}
.rx-gx-msg{padding:14px 0;font-size:13px}
.rx-gx-sub{padding:6px 0}
.rx-gx-sub .bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px}
.rx-gx-sub select{font:600 13px var(--rx-font);color:inherit;background:var(--rx-surface-2);border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:5px 8px}
.rx-gx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}
.rx-gx-card{display:flex;gap:10px;align-items:center;padding:8px;border-radius:var(--rx-r3);background:var(--rx-surface-2);text-decoration:none!important;color:inherit}
.rx-gx-card{transition:box-shadow var(--rx-dur-1) var(--rx-ease)}.rx-gx-card:hover{box-shadow:inset 0 0 0 1px var(--rx-emph)}
.rx-gx-card img,.rx-gx-card .ph{width:60px;height:60px;border-radius:var(--rx-r2);object-fit:cover;background:var(--rx-surface-3);flex:none}
.rx-gx-card .nm{font-weight:700;color:var(--rx-text-strong);overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word}
.rx-gx-card small{display:block;color:var(--rx-text-muted);font-size:12px;margin-top:2px}
.rx-gx-more{text-align:center;margin-top:12px}
.game-badges-list .container-header.rx-hdr{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.game-badges-list .rx-bsort{font:600 13px var(--rx-font);color:inherit;background:var(--rx-surface-2);border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:4px 8px}
.game-badges-list.rx-sorted > :not(.container-header):not(.rx-sorted-list):not(.rx-bmore){display:none}
.game-badges-list:not(.rx-sorted) > ul.rx-sorted-list,.game-badges-list:not(.rx-sorted) > .rx-bmore{display:none}
.game-badges-list .rx-bmore{margin:10px 0;text-align:center}
.rx-badge-line{font-size:12px;margin-top:3px;opacity:.85}
.rx-badge-line b{font-weight:700}
.rx-gx-avnote{margin:0 0 8px;font:400 13px/1.4 var(--rx-font);color:var(--rx-text-muted)}
.rx-badge-progress{margin:2px 0 6px;font-size:14px;color:var(--rx-text-muted)}
.rx-badge-unowned .badge-image,.rx-badge-unowned .badge-data-container{opacity:.45}
.rx-badge-unowned .badge-image:hover,.rx-badge-unowned .badge-data-container:hover{opacity:.9}
`;

const placeId = G.placeIdFromPath(location.pathname) ?? 0;
type Ctx = { placeId: number; universeId: number; rootPlaceId: number; name: string };
const fmtDate = (iso: string) => {
  const t = new Date(iso);
  return Number.isFinite(t.getTime()) ? t.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "";
};
const fmtNum = (n: number) => n.toLocaleString();

function readCtx(): Ctx | null {
  const m = document.getElementById("game-detail-meta-data");
  const universeId = G.positiveId(m?.dataset.universeId);
  const rootPlaceId = G.positiveId(m?.dataset.rootPlaceId) ?? placeId;
  if (!m || !universeId) return null;
  return { placeId, universeId, rootPlaceId, name: m.dataset.placeName ?? "" };
}

// ── shared UI ────────────────────────────────────────────────────────────────
let stripP: Promise<HTMLElement | null> | undefined;
/** Plain one-line notes under Roblox's "By <creator>" line (subplace, friends who played, bots). */
function getStrip(): Promise<HTMLElement | null> {
  stripP ??= (async () => {
    const by = await waitFor<HTMLElement>(".game-title-container .game-creator", 20000);
    if (!by) return null;
    const strip = h("div", { id: "rx-gx" });
    by.after(strip);
    return strip;
  })();
  return stripP;
}
let favsP: Promise<HTMLElement | null> | undefined;
/** Our buttons in Roblox's Favorite / Notify row, before the vote counts. */
function getFavs(): Promise<HTMLElement | null> {
  favsP ??= (async () => {
    const ul = await waitFor<HTMLElement>("ul.favorite-follow-vote-share", 20000);
    if (!ul) return null;
    const li = h("li", { id: "rx-gx-favs" });
    ul.insertBefore(li, ul.querySelector(":scope > .voting-panel"));
    return li;
  })();
  return favsP;
}
const favBtn = (id: string) => h("button", { class: "rx-gx-fav", id, type: "button" });
/** Insert `el` into `strip` keeping `order` (lower = earlier). */
function addToStrip(strip: HTMLElement, order: number, el: HTMLElement) {
  el.dataset.rxOrder = String(order);
  const next = [...strip.children].find((c) => Number((c as HTMLElement).dataset.rxOrder ?? 0) > order);
  next ? next.before(el) : strip.append(el);
}

function openModal(title: string, body: Node): () => void {
  const close = () => { closeAnimated(bg, { remove: true, backdrop: true }); document.removeEventListener("keydown", onKey); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
  const x = h("button", { class: "rx-x", "aria-label": "Close", onclick: close }, icon("close", 14));
  const bg = h("div", { class: "rx-gx-bg", onmousedown: (e: Event) => { if (e.target === bg) close(); } },
    h("div", { class: "rx-gx-modal", role: "dialog", "aria-label": title }, h("div", { class: "rx-top" }, h("h3", null, title), x), body));
  document.addEventListener("keydown", onKey);
  document.body.append(bg);
  x.focus();
  return close;
}

type Thumbs = { data: { targetId: number; state: string; imageUrl: string | null }[] };
async function thumbMap(url: string): Promise<Map<number, string>> {
  const r = await rbx<Thumbs>(url, { ttl: 300_000 }).catch(() => ({ data: [] } as Thumbs));
  const m = new Map<number, string>();
  for (const d of r.data) if (d.state === "Completed" && d.imageUrl) m.set(d.targetId, d.imageUrl);
  return m;
}
const img = (src: string | undefined) => (src ? h("img", { src, alt: "", loading: "lazy" }) : h("div", { class: "ph" }));

/** Signed-in user id: shared/session.ts (meta tag first; one API call per tab, shared by every bundle). */
const userId = () => viewerId({ trustNoUser: true });

/** Run `fn` once, when `el` first becomes visible on screen. */
function whenVisible(el: Element, fn: () => void) {
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); } });
  io.observe(el);
}

// ── 1. Subplaces ─────────────────────────────────────────────────────────────
const PAGE = 12;

async function fetchPlaces(universeId: number): Promise<G.Place[]> {
  const all: unknown[] = [];
  let cursor = "";
  for (let i = 0; i < 20; i++) {
    const r = await rbx<{ data?: unknown[]; nextPageCursor?: string | null }>(
      `https://develop.roblox.com/v2/universes/${universeId}/places?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { ttl: 300_000 });
    all.push(...(r.data ?? []));
    cursor = r.nextPageCursor ?? "";
    if (!cursor) break;
  }
  return G.normalizePlaces(all);
}

async function setupSubplaces(ctx: Ctx) {
  const tabs = await waitFor<HTMLElement>("#horizontal-tabs", 20000);
  const content = await waitFor<HTMLElement>(".tab-content.rbx-tab-content", 20000);
  if (!tabs || !content || document.getElementById("tab-rx-subplaces")) return;

  const li = h("li", { id: "tab-rx-subplaces", class: "rbx-tab tab-rx-subplaces" },
    h("a", { class: "rbx-tab-heading", href: "#!/subplaces" }, h("span", { class: "text-lead" }, "Subplaces")));
  const pane = h("div", { id: "rx-subplaces", class: "tab-pane rx-subplaces" });
  // 4 tabs instead of 3: let them share the row instead of wrapping onto a second line
  tabs.style.display = "flex"; tabs.style.flexWrap = "nowrap";
  tabs.append(li);
  for (const t of tabs.querySelectorAll<HTMLElement>(":scope > li")) Object.assign(t.style, { width: "auto", flex: "1 1 auto", float: "none", minWidth: "0" });
  content.append(pane);

  let loaded = false;
  const activate = () => {
    for (const e of document.querySelectorAll("#horizontal-tabs > li.active, .tab-content.rbx-tab-content > .tab-pane.active")) e.classList.remove("active");
    li.classList.add("active"); pane.classList.add("active");
    void load();
  };
  li.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); activate(); if (location.hash !== "#!/subplaces") location.hash = "#!/subplaces"; });
  // another tab clicked: make sure ours lets go even if Roblox's handler does not know about it
  tabs.addEventListener("click", (e) => {
    const t = (e.target as Element).closest("li");
    if (t && t !== li) { li.classList.remove("active"); pane.classList.remove("active"); }
  });
  window.addEventListener("hashchange", () => { if (location.hash === "#!/subplaces") activate(); });
  if (location.hash === "#!/subplaces") setTimeout(activate, 300);

  async function load() {
    if (loaded) return;
    loaded = true;
    pane.replaceChildren(h("div", { class: "rx-gx-msg" }, "Loading subplaces…"));
    try {
      render(await fetchPlaces(ctx.universeId));
    } catch {
      loaded = false;
      pane.replaceChildren(h("div", { class: "rx-gx-msg" }, "Couldn't load subplaces. ", h("button", { class: "rx-gx-act", onclick: () => void load() }, "Retry")));
    }
  }

  function render(places: G.Place[]) {
    if (!places.length) { pane.replaceChildren(h("div", { class: "rx-gx-msg" }, "This experience has no places.")); return; }
    let sort: G.PlaceSort = "default", order: G.Order = "desc", shown = 0, view: G.Place[] = [], term = "";
    const grid = h("div", { class: "rx-gx-grid" });
    const status = h("span", { class: "rx-gx-msg", style: { padding: "0" } });
    const more = h("button", { class: "rx-gx-act", onclick: () => void next() }, "Load more");
    const sel = (opts: [string, string][], on: (v: string) => void) =>
      h("select", { onchange: (e: Event) => on((e.target as HTMLSelectElement).value) }, opts.map(([v, l]) => h("option", { value: v }, l)));
    const search = h("input", { type: "search", placeholder: "Search subplaces", "aria-label": "Search subplaces", oninput: (e: Event) => { term = (e.target as HTMLInputElement).value; reset(); } });
    const bar = h("div", { class: "bar" },
      sel([["default", "Main place first"], ["updated", "Last updated"], ["created", "Created"], ["name", "Name"]], (v) => { sort = v as G.PlaceSort; reset(); }),
      sel([["desc", "Descending"], ["asc", "Ascending"]], (v) => { order = v as G.Order; reset(); }),
      search, status);
    pane.replaceChildren(h("div", { class: "rx-gx-sub" }, bar, grid, h("div", { class: "rx-gx-more" }, more)));

    function reset() {
      view = G.filterPlaces(G.sortPlaces(places, sort, order), term);
      shown = 0; grid.replaceChildren();
      if (!view.length) { status.textContent = "No matching subplaces."; more.style.display = "none"; return; }
      void next();
    }
    async function next() {
      const slice = view.slice(shown, shown + PAGE);
      shown += slice.length;
      more.style.display = shown < view.length ? "" : "none";
      status.textContent = `${view.length} place${view.length === 1 ? "" : "s"}${term ? " match" : ""}`;
      const ids = slice.map((p) => p.id);
      const cards = slice.map((p) => {
        const meta = h("small", null, [p.isRootPlace ? "Main place" : "Subplace", p.updated ? ` · Updated ${fmtDate(p.updated)}` : ""].join(""));
        const icon = h("div", { class: "ph" });
        const card = h("a", { class: "rx-gx-card", href: `https://www.roblox.com/games/${p.id}` }, icon, h("div", null, h("div", { class: "nm" }, p.name), meta));
        grid.append(card);
        return { p, icon, meta };
      });
      const [icons, versions] = await Promise.all([
        thumbMap(`https://thumbnails.roblox.com/v1/places/gameicons?placeIds=${ids.join(",")}&size=150x150&format=Webp&isCircular=false`),
        rbx<{ results?: { assetId: number; versionNumber: number }[] }>("https://develop.roblox.com/v1/assets/latest-versions",
          { method: "POST", body: { assetIds: ids, versionStatus: "Published" }, ttl: 300_000, retry429: false }).catch(() => null),
      ]);
      const ver = new Map((versions?.results ?? []).map((r) => [r.assetId, r.versionNumber]));
      for (const c of cards) {
        const src = icons.get(c.p.id);
        if (src) c.icon.replaceWith(img(src));
        const v = ver.get(c.p.id);
        if (v) c.meta.textContent += ` · v${fmtNum(v)}`;
      }
    }
    reset();
  }
}

/** On a subplace page: say so, and link to the main place. Uses only the page's own metadata (no request). */
function subplaceNotice(strip: HTMLElement, ctx: Ctx) {
  if (ctx.rootPlaceId === ctx.placeId) return;
  addToStrip(strip, 0, h("a", { class: "rx-gx-line", id: "rx-gx-subplace", href: `https://www.roblox.com/games/${ctx.rootPlaceId}`,
    title: "This page is a subplace (not the main place) of the experience." }, "Subplace of this experience · Open the main place"));
}

// ── 2. Playlists (the list itself lives in discoverUi, shared with Charts). "Bookmarks" is its built-in first playlist. ────
async function setupPlaylist(favs: HTMLElement, ctx: Ctx) {
  if (!(await myKey(G.BOOKMARKS_KEY))) return; // logged out: playlists belong to an account
  const btn = favBtn("rx-gx-pl");
  btn.setAttribute("aria-haspopup", "dialog");
  btn.setAttribute("aria-expanded", "false");
  btn.append(icon("list-plus", 28), h("span", null, "Playlist"));
  const game = { universeId: ctx.universeId, rootPlaceId: ctx.rootPlaceId, name: ctx.name };
  btn.addEventListener("click", () => void openAddToPlaylist(btn, game));
  addToStrip(favs, 20, btn);
}

// ── 2b. Avatar type note above Play ───────────────────────────────────────────
// Two cached reads (game-start-info is the one Outfit per game already uses, your avatar is cached by api.ts), only when logged in.
async function setupAvatarNote(ctx: Ctx) {
  const uid = await userId();
  if (!uid) return;
  const [info, mine] = await Promise.all([
    rbx<unknown>(gameStartInfoUrl(ctx.universeId), { ttl: 600_000, retry429: false }).catch(() => null),
    getAvatar(uid).catch(() => null),
  ]);
  const text = G.avatarTypeNote(parseGameStartType(info), mine?.playerAvatarType ?? null);
  const play = text ? await waitFor<HTMLElement>("#game-details-play-button-container", 15000) : null;
  if (!text || !play?.parentElement || document.getElementById("rx-gx-avnote")) return;
  play.before(h("div", { class: "rx-gx-avnote", id: "rx-gx-avnote", role: "note" }, text));
}

// ── 2c. Exact numbers on hover (visits, favorites, active, likes) ──────────────
// Roblox shows 12.3M / 4.5K. The exact numbers come from two small reads (game details, votes), made the first time the mouse or
// keyboard reaches the stats or the vote bar, then written into title="" tooltips. Nothing is fetched for a page nobody hovers.
function setupStatTips(ctx: Ctx) {
  let loaded: Promise<void> | null = null;
  const apply = (tips: G.StatTips) => {
    for (const stat of document.querySelectorAll<HTMLElement>(".game-stat")) {
      const label = stat.querySelector(".text-label")?.textContent?.trim().toLowerCase() ?? "";
      const tip = /^(active|playing)/.test(label) ? tips.active : /^favorites?/.test(label) ? tips.favorites : /^visits?/.test(label) ? tips.visits : null;
      if (tip) stat.title = tip;
    }
    const panel = document.querySelector<HTMLElement>(".voting-panel");
    if (!panel || !tips.votes) return;
    panel.title = tips.votes;
    for (const [sel, tip] of [[".count-left", tips.up], [".count-right", tips.down]] as const) { const el = panel.querySelector<HTMLElement>(sel); if (el && tip) el.title = tip; }
  };
  const load = () => (loaded ??= (async () => {
    const [game, votes] = await Promise.all([
      rbx<unknown>(`https://games.roblox.com/v1/games?universeIds=${ctx.universeId}`, { ttl: 300_000, retry429: false }).catch(() => null),
      rbx<unknown>(`https://games.roblox.com/v1/games/votes?universeIds=${ctx.universeId}`, { ttl: 300_000, retry429: false }).catch(() => null),
    ]);
    apply(G.statTips(game, votes));
  })());
  void Promise.all([waitFor(".game-stat", 20000), waitFor(".voting-panel", 20000)]).then(() => {
    for (const el of document.querySelectorAll<HTMLElement>(".game-stat, .voting-panel")) {
      for (const ev of ["pointerenter", "focusin"] as const) el.addEventListener(ev, () => void load(), { once: true });
    }
  });
}

// ── 3. Badges: sort, earned date, ownership ───────────────────────────────────
const awarded = new Map<number, string | null>(); // badgeId -> date, null = confirmed not owned
async function fetchAwarded(uid: number, ids: number[]) {
  const need = ids.filter((id) => !awarded.has(id));
  for (let i = 0; i < need.length; i += 100) {
    const chunk = need.slice(i, i + 100);
    const r = await rbx<unknown>(`https://badges.roblox.com/v1/users/${uid}/badges/awarded-dates?badgeIds=${chunk.join(",")}`, { ttl: 300_000, retry429: false }).catch(() => null);
    const map = G.parseAwardedDates(r);
    if (!map) continue; // failed or unexpected shape: leave unknown, never claim "not owned"
    for (const id of chunk) awarded.set(id, map.get(id) ?? null);
  }
}

async function setupBadges(s: Settings, ctx: Ctx) {
  // The list container first (shorter wait), then the first row inside it only: a game with no badges never draws rows, and that wait must not watch the whole page.
  const found = await waitFor<HTMLElement>(".game-badges-list", 10000);
  if (!found || !(await waitIn(found, ".stack-row.badge-row", 5000))) return;
  const box: HTMLElement = found;

  const idOf = (r: HTMLElement) => G.badgeIdFromHref(r.querySelector<HTMLAnchorElement>('a[href*="/badges/"]')?.href ?? "");
  // "You have 12 of 40": counted from the ownership data the earned-date / dimming code fetched (no request of its own)
  const progress = () => {
    const ids = [...box.querySelectorAll<HTMLElement>(".stack-row.badge-row")].map(idOf).filter((x): x is number => !!x);
    const more = [...box.querySelectorAll<HTMLButtonElement>("button")].some((b) => /more/i.test(b.textContent ?? "") && b.offsetParent !== null);
    const text = G.badgeProgress(awarded, ids, !more);
    let el = box.querySelector<HTMLElement>(".rx-badge-progress");
    if (!text) { el?.remove(); return; }
    if (!el) { el = h("div", { class: "rx-badge-progress", role: "status" }); (box.querySelector(".container-header") ?? box).after(el); }
    el.textContent = text;
  };
  const decorate = async () => {
    const rows = [...box.querySelectorAll<HTMLElement>(".stack-row.badge-row")].filter((r) => !r.dataset.rxDec);
    if (!rows.length || (!s["games.badgeDate"] && !s["games.badgeOwnership"])) return;
    const uid = await userId();
    if (!uid) return;
    await fetchAwarded(uid, [...new Set(rows.map(idOf).filter((x): x is number => !!x))]);
    for (const r of rows) {
      const id = idOf(r);
      if (!id || !awarded.has(id)) continue;
      r.dataset.rxDec = "1";
      const date = awarded.get(id);
      if (s["games.badgeOwnership"]) r.classList.toggle("rx-badge-unowned", date === null);
      if (s["games.badgeDate"] && date) {
        r.querySelector(".rx-badge-earned")?.remove();
        r.querySelector(".badge-data-container")?.append(h("div", { class: "rx-badge-line rx-badge-earned", title: new Date(date).toLocaleString() }, "You earned this: ", h("b", null, fmtDate(date))));
      }
    }
    progress();
  };
  // Roblox appends rows when "show more" is used: decorate those too (one observer on this list only, debounced)
  // Only the earned-date and dimming switches use it; with just the sort on there is nothing to decorate, so nothing to watch.
  if (s["games.badgeDate"] || s["games.badgeOwnership"]) {
    let t = 0;
    const mo = new MutationObserver(() => { clearTimeout(t); t = window.setTimeout(() => void decorate(), 250); });
    mo.observe(box, { childList: true, subtree: true });
    void decorate();
  }

  if (!s["games.badgeSort"]) return;
  const header = box.querySelector<HTMLElement>(".container-header");
  if (!header) return;
  header.classList.add("rx-hdr");
  const list = h("ul", { class: "stack-list rx-sorted-list" });
  const more = h("button", { class: "rx-gx-act", style: { display: "none" } }, "Show more");
  box.append(list, h("div", { class: "rx-bmore" }, more));
  let sort: G.BadgeSort = "default";
  try { const v = localStorage.getItem("rx.badgeSort") as G.BadgeSort | null; if (v && G.BADGE_SORTS.some((x) => x.value === v)) sort = v; } catch { /* ignore */ }
  let all: G.BadgeInfo[] | null = null, sorted: G.BadgeInfo[] = [], shown = 0, token = 0;

  const sel = h("select", { class: "rx-bsort", "aria-label": "Sort badges", title: "Sort badges (Roxtra)", onchange: () => {
    sort = sel.value as G.BadgeSort;
    try { localStorage.setItem("rx.badgeSort", sort); } catch { /* ignore */ }
    void apply();
  } }, G.BADGE_SORTS.map((o) => h("option", { value: o.value, selected: o.value === sort }, o.label)));
  header.append(sel);

  async function apply() {
    const my = ++token;
    if (sort === "default") { box.classList.remove("rx-sorted"); return; }
    try {
      if (!all) {
        const rows: unknown[] = [];
        let cursor = "";
        for (let i = 0; i < 10; i++) {
          const r = await rbx<{ data?: unknown[]; nextPageCursor?: string | null }>(
            `https://badges.roblox.com/v1/universes/${ctx.universeId}/badges?limit=100&sortOrder=Asc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { ttl: 300_000 });
          rows.push(...(r.data ?? []));
          cursor = r.nextPageCursor ?? "";
          if (!cursor) break;
        }
        all = G.normalizeBadges(rows);
      }
    } catch { return; }
    if (my !== token) return;
    sorted = G.sortBadges(all, sort);
    shown = 0; list.replaceChildren();
    box.classList.add("rx-sorted");
    await page(my);
  }
  async function page(my: number) {
    const slice = sorted.slice(shown, shown + 15);
    shown += slice.length;
    more.style.display = shown < sorted.length ? "" : "none";
    const icons = await thumbMap(`https://thumbnails.roblox.com/v1/badges/icons?badgeIds=${slice.map((b) => b.id).join(",")}&size=150x150&format=Webp&isCircular=false`);
    if (my !== token) return;
    const dateField = sort === "updated" ? "updated" : sort === "newest" || sort === "oldest" ? "created" : null;
    for (const b of slice) {
      const stat = (label: string, v: string) => h("li", null, h("div", { class: "text-label" }, label), h("div", { class: "font-header-2 badge-stats-info" }, v));
      list.append(h("li", { class: "stack-row badge-row" },
        h("div", { class: "badge-image" }, h("a", { href: `https://www.roblox.com/badges/${b.id}` }, h("span", { class: "thumbnail-2d-container badge-image-container" }, img(icons.get(b.id))))),
        h("div", { class: "badge-content" },
          h("div", { class: "badge-data-container" }, h("div", { class: "font-header-2 badge-name" }, b.name), h("p", { class: "para-overflow" }, b.description),
            dateField && b[dateField] ? h("div", { class: "rx-badge-line" }, `${dateField === "updated" ? "Updated" : "Created"}: `, h("b", null, fmtDate(b[dateField]))) : null),
          h("ul", { class: "badge-stats-container" }, stat("Rarity", `${b.winRate.toFixed(1)}%`), stat("Won Yesterday", fmtNum(b.pastDay)), stat("Won Ever", fmtNum(b.awarded))))));
    }
  }
  more.addEventListener("click", () => void page(token));
  if (sort !== "default") void apply();
}

// ── 4. Bot / ghost game detector ──────────────────────────────────────────────
const BOT_CACHE_MS = 30 * 60_000;

async function headshots(tokens: string[]): Promise<(string | null)[]> {
  const out: (string | null)[] = new Array(tokens.length).fill(null);
  for (let i = 0; i < tokens.length; i += 100) {
    const chunk = tokens.slice(i, i + 100);
    const r = await rbx<{ data?: { requestId?: string; state?: string; imageUrl?: string | null }[] }>("https://thumbnails.roblox.com/v1/batch", {
      method: "POST", ttl: 0, retry429: false,
      body: chunk.map((token, k) => ({ requestId: String(i + k), token, type: "AvatarHeadshot", size: "48x48", format: "Png", isCircular: false })),
    }).catch(() => null);
    for (const d of r?.data ?? []) {
      const idx = Number(d.requestId);
      if (Number.isInteger(idx) && d.state === "Completed" && d.imageUrl) out[idx] = d.imageUrl;
    }
  }
  return out;
}

let canvas: CanvasRenderingContext2D | null = null;
function hashImage(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    const im = new Image();
    const timer = setTimeout(() => resolve(null), 8000);
    im.crossOrigin = "anonymous";
    im.onload = () => {
      clearTimeout(timer);
      try {
        if (!canvas) { const c = document.createElement("canvas"); c.width = c.height = 8; canvas = c.getContext("2d", { willReadFrequently: true }); }
        canvas!.drawImage(im, 0, 0, 8, 8);
        const d = canvas!.getImageData(0, 0, 8, 8).data;
        const gray: number[] = [];
        for (let i = 0; i < d.length; i += 4) gray.push((d[i] + d[i + 1] + d[i + 2]) / 3);
        resolve(G.aHash(gray));
      } catch { resolve(null); }
    };
    im.onerror = () => { clearTimeout(timer); resolve(null); };
    im.src = url;
  });
}

async function scanBots(): Promise<G.BotScore> {
  const key = `rx.bot.${placeId}`;
  try {
    const hit = JSON.parse(localStorage.getItem(key) ?? "null") as { t: number; s: G.BotScore } | null;
    // "no verdict" (e.g. signed out: no player tokens) is only remembered briefly so signing in is picked up quickly
    if (hit && Date.now() - hit.t < (hit.s.level === "unknown" ? 5 * 60_000 : BOT_CACHE_MS)) return hit.s;
  } catch { /* ignore */ }
  // same URL as the server browser's "most players" call, so api.ts serves both from one request
  const r = (await getServers(placeId, "Desc")) as unknown as { data?: { playerTokens?: string[] }[] };
  const tokens: string[] = [];
  for (const sv of (r.data ?? []).slice(0, 50)) tokens.push(...(sv.playerTokens ?? []).slice(0, 5));
  if (tokens.length < G.BOT_MIN_SAMPLE) return remember(key, { sampled: tokens.length, bots: 0, pct: 0, level: "unknown" });
  const urls = await headshots(tokens);
  const hashes: (string | null)[] = new Array(urls.length).fill(null);
  let next = 0;
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (next < urls.length) { const i = next++; if (urls[i]) hashes[i] = await hashImage(urls[i]!); }
  }));
  return remember(key, G.scoreBots(hashes));
}
function remember(key: string, s: G.BotScore): G.BotScore {
  try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), s })); } catch { /* ignore */ }
  return s;
}

function setupBotChip(strip: HTMLElement) {
  whenVisible(document.getElementById("horizontal-tabs") ?? strip, async () => {
    let s: G.BotScore;
    try { s = await scanBots(); } catch { strip.dataset.rxBot = "error"; return; }
    strip.dataset.rxBot = `${s.level}:${s.sampled}:${Math.round(s.pct)}`;
    if (s.level !== "some" && s.level !== "lots") return;
    addToStrip(strip, 30, h("span", { class: `rx-gx-line warn-${s.level}`, id: "rx-gx-bots",
      title: `Roxtra looked at ${s.sampled} players in the fullest servers and ${s.bots} (${Math.round(s.pct)}%) have an almost identical avatar headshot to another player in the same group. That is a common sign of bots or fake players, but it is only a guess.` },
      s.level === "lots" ? `Lots of possible bots (${Math.round(s.pct)}%)` : `Some possible bots (${Math.round(s.pct)}%)`));
  });
}

// ── 5. Friends who played ─────────────────────────────────────────────────────
function setupFriendsPlayed(strip: HTMLElement, ctx: Ctx) {
  whenVisible(document.getElementById("horizontal-tabs") ?? strip, async () => {
    const uid = await userId();
    if (!uid) return;
    let rows: G.FriendPlayed[];
    try {
      // Through rbx(): cached, deduped, 15 s timeout, shares the 4 request slots. The universe goes in the header (and the cache key).
      rows = G.normalizeFriendsPlayed(await rbx<unknown>(`https://friends.roblox.com/v1/users/${uid}/friendsWhoPlayed`, { ttl: 300_000, retry429: false, headers: { "Roblox-Universe-Id": String(ctx.universeId) } }));
    } catch { return; }
    if (!rows.length) return;
    const n = `${rows.length} friend${rows.length === 1 ? "" : "s"}`;
    const line = h("button", { class: "rx-gx-line", id: "rx-gx-friends", type: "button", title: "See which friends played" }, `${n} played`);
    line.addEventListener("click", async () => {
      const ids = rows.slice(0, 100).map((r) => r.id); // faces and names only once the list is opened
      const [heads, users] = await Promise.all([
        thumbMap(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${ids.join(",")}&size=150x150&format=Webp&isCircular=true`),
        rbx<{ data?: { id: number; name: string; displayName: string }[] }>("https://users.roblox.com/v1/users", { method: "POST", body: { userIds: ids, excludeBannedUsers: false }, ttl: 300_000 }).catch(() => null),
      ]);
      const names = new Map((users?.data ?? []).map((u) => [u.id, u]));
      openModal(`${n} played this`, h("div", null, rows.map((r) => {
        const u = names.get(r.id);
        return h("div", { class: "rx-gx-li" }, img(heads.get(r.id)),
          h("div", { class: "tx" }, h("a", { href: `https://www.roblox.com/users/${r.id}/profile` }, u?.displayName || u?.name || `User ${r.id}`),
            h("small", null, [u ? `@${u.name}` : "", r.lastPlayed ? `Last played ${fmtDate(r.lastPlayed)}` : ""].filter(Boolean).join(" · "))));
      })));
    });
    addToStrip(strip, 20, line);
  });
}

// ── boot ──────────────────────────────────────────────────────────────────────
loadSettings().then(async (s0) => {
  // "Badge extras" (games.badges) is the parent of the badge sort, earned date and dimming switches: off means all three are off
  const s: Settings = s0["games.badges"] === false ? { ...s0, "games.badgeSort": false, "games.badgeDate": false, "games.badgeOwnership": false } : s0;
  if (!placeId) return;
  const any = ["games.subplaces", "games.badgeSort", "games.badgeDate", "games.badgeOwnership", "games.botDetector", "games.friendsPlayed", "games.avatarNote", "games.statTips", "discover.playlists"].some((k) => s[k]);
  if (!any) return;
  injectStyle("roxtra-gameextras", CSS);
  const meta = await waitFor("#game-detail-meta-data", 20000);
  if (!meta) return;
  const ctx = readCtx();
  if (!ctx) return;

  if (s["games.subplaces"]) void setupSubplaces(ctx);
  if (s["games.avatarNote"]) void setupAvatarNote(ctx);
  if (s["games.statTips"]) setupStatTips(ctx);
  if (s["games.badgeSort"] || s["games.badgeDate"] || s["games.badgeOwnership"]) void setupBadges(s, ctx);
  if (s["discover.playlists"]) void getFavs().then((favs) => {
    if (!favs) return;
    ensureStyle();
    void setupPlaylist(favs, ctx);
  });
  if (s["games.subplaces"] || s["games.botDetector"] || s["games.friendsPlayed"]) {
    const strip = await getStrip();
    if (!strip) return;
    if (s["games.subplaces"]) subplaceNotice(strip, ctx);
    if (s["games.friendsPlayed"]) setupFriendsPlayed(strip, ctx);
    if (s["games.botDetector"]) setupBotChip(strip);
  }
});
