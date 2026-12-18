// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-153.js:296-345 (subplace presence name) + chunk-244.js:7070-7100 and src/main-1.js:195217-195384 (Accurate Continue / Private Games in Continue)
// Home page upgrades on /home (logged in). Friends row: @usernames, status text, layout, pins;
// quick privacy buttons (STATE-CHANGING, default OFF, click + confirm); a local playtime strip; section order (CSS only).
// Adapted from RoValra (GPL-3.0) content/features/home/friendsCarouselRedesign.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/sitewide/{friendUsernames,pinnedFriends}.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/navigation/privacyToggles/{joinStatus,onlineStatus}.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
//
// Efficiency: nothing is requested before the friends row scrolls into view (one friends list + presence batches of 100,
// once; the Refresh button is the only way to ask again; subplace names add ONE batched place lookup, and only when a friend is
// in a subplace), the Continue row is only touched once it scrolls into view (one recently-visited request, one private-game
// lookup, one icon batch, each only when needed), privacy settings load on the first button click,
// and the playtime strip reads local storage only. One small MutationObserver watches the
// friends row itself (never the page) so tiles Roblox redraws get their labels back.
import { h, injectStyle, waitFor } from "../shared/dom";
import { icon } from "../shared/icons";
import { sectionHead } from "../shared/sectionHead";
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { getFriends, rbx } from "../shared/api";
import { freshViewerId, viewerId } from "../shared/session";
import { shared } from "../shared/shared";
import {
  chunk, lastPlayedDays, mergeContinue, normalizePins, parsePlaceNames, parsePrivacy,
  parsePrivateUniverses, parseRecentlyVisited, pinOrder, planPrivacy, PlaceNames, playtimeSummary, presenceMap, privacyLabel,
  privateCandidates, sameContinue, selectable, settingTitle, statusLine, subNamesByUser, subplaceIds, tileIds, togglePinned, userIdFromHref,
  type CGame, type Presence, type PrivacyKey, type PrivacySetting,
} from "../shared/home";
import { startReveal } from "../shared/revealRun";
import { presenceHref } from "../shared/btrextras";
import { dayKey, formatDuration, mergeMonths, migratePlaytime, monthKeysBack } from "../shared/playtime";
import { ensureMigrated, readMineMany } from "../shared/userData";
import { G_FRIENDS } from "../shared/userStores";
import { scopedKey } from "../shared/userScope";
import { isBest, normalizeCats, titleOf, type CategoryState } from "../shared/usertags";
import { catsKey, loadCats } from "../shared/usertagsApi";
import { pingWorker } from "../shared/workerPing";

// Selectors copied from RoValra (unverified logged-in; see the report for the file each came from).
const HOME = "#HomeContainer";
const CAROUSEL = "#HomeContainer .react-friends-carousel-container";
// Real class is "friends-carousel-list-container-not-full" (probably plain "-container" when the row is full): match by prefix.
const LIST = '[class*="friends-carousel-list-container"]';
const LABELS = '[data-testid="friends-carousel-tile-labels"]';
const TILE = ".friends-carousel-tile";
const PROFILE_LINK = 'a.avatar-card-link[href*="/users/"], a[href*="/users/"][href*="/profile"]';

const KEY_PINS = "roxtra.friends.pins"; // shared with the Friends page tools; stored per account (KEY_PINS@<user id>), see userStores.ts
const STYLE_ID = "rx-home-style";
const HOST_ID = "rx-home";
const PRESENCE_URL = "https://presence.roblox.com/v1/presence/users";
const SETTINGS_URL = "https://apis.roblox.com/user-settings-api/v1/user-settings";
const MAX_FRIENDS = 400;
const PLACES_URL = "https://games.roblox.com/v1/games/multiget-place-details";
const PLACES_PER_CALL = 50; // not verified against Roblox's limit
// Continue row (logged-in SDUI markup, live-selectors.md "/charts LOGGED IN": #collection-carousel-item > .height-full > .sdui-game-tile > a.sdui-game-tile-primary)
const LANDING_URL = "https://apis.roblox.com/search-landing-page-api/v1";
const UNIVERSES_URL = "https://develop.roblox.com/v1/universes/multiget";
const ICONS_URL = "https://thumbnails.roblox.com/v1/games/icons";
const GAMES_BOX = ".game-home-page-container";
const GTILE = ".sdui-game-tile";
const GLINK = "a.sdui-game-tile-primary";
const GNAME = '[data-sdui-text="true"].text-title-medium';
const GITEM = '[id="collection-carousel-item"]';
const SESSION = typeof crypto?.randomUUID === "function" ? crypto.randomUUID() : "00000000-0000-4000-8000-000000000000"; // one per tab: identical URL, so rbx() dedupes and caches it
const placeNames = new PlaceNames(); // per tab: 10 min, 1000 entries

const CSS = `
#${HOST_ID}{display:flex;flex-direction:column;gap:10px;margin:10px 0;color:var(--rx-text);font-size:13px}
#${HOST_ID} *{box-sizing:border-box}
#${HOST_ID} .rx-hm-card{border:1px solid var(--rx-line);border-radius:var(--rx-r3);background:var(--rx-surface-1);padding:12px 16px}
#${HOST_ID} .rx-hm-card>.rx-sec-head{margin:0}
#${HOST_ID} button.rx-hm-btn{min-height:28px;cursor:pointer;border:1px solid var(--rx-line);border-radius:var(--rx-r1);background:var(--rx-surface-2);color:inherit;font:inherit;font-size:12px;padding:4px 10px}
#${HOST_ID} button.rx-hm-btn:hover{border-color:var(--rx-emph)}
#${HOST_ID} button.rx-hm-btn[disabled]{opacity:.5;cursor:default}
#${HOST_ID} button.rx-hm-danger{background:var(--rx-primary);border-color:transparent;color:var(--rx-on-primary)}
#${HOST_ID} .rx-hm-muted{opacity:.7}
#${HOST_ID} .rx-hm-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
@media(max-width:640px){#${HOST_ID} .rx-hm-bar{order:1;width:100%}}
#${HOST_ID} .rx-hm-opts{display:flex;flex-direction:column;gap:4px;margin-top:8px}
#${HOST_ID} .rx-hm-opts button{text-align:left}
#${HOST_ID} .rx-hm-opts button.rx-cur{border-color:var(--rx-emph);font-weight:700}
#${HOST_ID} .rx-hm-confirm{margin-top:8px;padding:8px 10px;border-radius:var(--rx-r2);border:1px solid var(--rx-emph)}
#${HOST_ID} .rx-hm-confirm ul{margin:4px 0 8px 18px;padding:0}
#${HOST_ID} .rx-hm-note{margin-top:6px;font-size:12px}
#${HOST_ID} .rx-hm-note.rx-bad{color:var(--rx-neg)}
#${HOST_ID} .rx-hm-pt{display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center}
#${HOST_ID} .rx-hm-pt b{color:var(--rx-text-strong)}
.rx-home-tile{position:relative}
.rx-home-meta{margin-top:2px;max-width:92px;text-align:center;line-height:1.25;font-size:12px}
.rx-home-meta>div{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-home-meta .rx-hm-user{opacity:.7}
.rx-home-meta .rx-hm-status{font-weight:600;white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.rx-home-meta .rx-hm-glink{cursor:pointer;text-decoration:underline;text-decoration-color:color-mix(in srgb,currentColor 40%,transparent);text-underline-offset:2px}
.rx-home-meta .rx-hm-glink:hover{text-decoration-color:currentColor}
.rx-add-tile{order:-1000}
.rx-cont-hide{display:none!important}
.rx-cont-nofoot .sdui-game-tile-footer-row{visibility:hidden}
.rx-home-meta .rx-s-ingame{color:var(--rx-pos)}
.rx-home-meta .rx-s-studio{color:var(--rx-warn)}
.rx-home-meta .rx-s-online{color:var(--rx-emph)}
.rx-home-meta .rx-s-offline{opacity:.6;font-weight:400}
.rx-home-tile .rx-pin{position:absolute;top:0;right:0;z-index:3;width:24px;height:24px;line-height:20px;padding:0;border:0;border-radius:50%;cursor:pointer;font-size:14px;background:var(--rx-surface-3);color:var(--rx-text-strong);opacity:0;transition:opacity var(--rx-dur-1) var(--rx-ease)}
.rx-home-tile:hover .rx-pin,.rx-home-tile .rx-pin:focus-visible,.rx-home-tile .rx-pin.rx-on{opacity:1}
.rx-home-tile .rx-pin.rx-on{color:var(--rx-warn)}
.rx-hm-fc{position:relative}
.rx-hm-best{position:absolute;top:0;left:0;z-index:3;width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;background:var(--rx-surface-3);color:var(--rx-neg);pointer-events:none}
.rx-hm-title{max-width:92px;margin:1px auto 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:center;font-size:12px;line-height:1.25;color:var(--rx-text-muted)}
.rx-rows-2{display:grid!important;grid-auto-flow:column!important;grid-template-rows:repeat(2,auto)!important;grid-auto-columns:max-content!important;overflow-x:auto!important;height:auto!important;max-height:none!important;row-gap:14px!important}
.rx-rows-wrap{display:flex!important;flex-wrap:wrap!important;overflow:visible!important;height:auto!important;max-height:none!important;transform:none!important;gap:14px 6px!important}`;

// ── small helpers ────────────────────────────────────────────────────────────
const posId = (v: unknown): number | null => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : null; };
const httpsOnly = (u: string | undefined | null): string | undefined => (u && /^https:\/\//i.test(u) ? u : undefined);
const onHome = () => /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?home(?:\/|$)/i.test(location.pathname);

/** Signed-in user id: shared/session.ts (meta tag first; one API call per tab, shared by every bundle). */
const userId = viewerId;

function whenVisible(el: Element, fn: () => void): () => void {
  if (!("IntersectionObserver" in window)) { fn(); return () => {}; }
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); } }, { rootMargin: "300px" });
  io.observe(el);
  return () => io.disconnect();
}

// ── state of the current mount ───────────────────────────────────────────────
type Ctx = { names: Map<number, string>; presence: Map<number, Presence>; subs: Map<number, string>; loaded: boolean; at: number; asked: Set<number> };
let gen = 0;
let undo: (() => void)[] = [];
let pins: number[] = [];
let lastKey = "";
let pinListener = false;
const addTiles = new Set<HTMLElement>(); // the "add friends" tile(s) we pinned to the very front
const ordered = new Set<HTMLElement>(); // nodes we gave a CSS order, so unmount can clear them

function unmount() {
  gen++;
  for (const f of undo.splice(0)) { try { f(); } catch { /* ignore */ } }
  document.getElementById(HOST_ID)?.remove();
  document.querySelectorAll(".rx-home-meta,.rx-pin,[data-rx-cont],.rx-hm-best,.rx-hm-title").forEach((n) => n.remove());
  document.querySelectorAll(".rx-hm-fc").forEach((n) => n.classList.remove("rx-hm-fc"));
  fc = null; redecorateFc = null;
  document.querySelectorAll(".rx-cont-hide").forEach((n) => n.classList.remove("rx-cont-hide"));
  document.querySelectorAll<HTMLElement>(".rx-home-tile").forEach((t) => t.classList.remove("rx-home-tile"));
  for (const n of ordered) n.style.removeProperty("order");
  ordered.clear();
  for (const n of addTiles) n.classList.remove("rx-add-tile");
  addTiles.clear();
  document.querySelectorAll(".rx-rows-2,.rx-rows-wrap").forEach((n) => n.classList.remove("rx-rows-2", "rx-rows-wrap"));
}

// ── friends row ──────────────────────────────────────────────────────────────
function tileId(tile: Element): number | null {
  const a = tile.querySelector<HTMLAnchorElement>(PROFILE_LINK);
  return a ? userIdFromHref(a.getAttribute("href") ?? "") : null;
}
/** Roblox wraps each tile in an unnamed div that is the real flex item, so CSS `order` goes on that wrapper (found by walking up to the first node whose parent is flex/grid); never on a node that wraps several tiles. */
const flexParents = new WeakSet<Element>(); // containers already seen to be flex/grid: every later tile of the row finds its wrapper by structure, with no style read
function orderTarget(tile: HTMLElement, sel = TILE): HTMLElement | null {
  let node: HTMLElement = tile;
  for (let depth = 0; node.parentElement && depth < 4; depth++) { // pass 1: no style reads
    if (flexParents.has(node.parentElement)) return node.querySelectorAll(sel).length > 1 ? null : node;
    node = node.parentElement;
  }
  node = tile;
  for (let depth = 0; node.parentElement && depth < 4; depth++) { // pass 2: the first tile of a container reads its parents' display once
    const d = getComputedStyle(node.parentElement).display;
    if (d.includes("flex") || d.includes("grid")) { flexParents.add(node.parentElement); return node.querySelectorAll(sel).length > 1 ? null : node; }
    node = node.parentElement;
  }
  return null;
}

function applyPin(tile: HTMLElement, id: number) {
  const isPinned = pins.includes(id);
  let btn = tile.querySelector<HTMLButtonElement>(":scope .rx-pin");
  if (!btn) {
    btn = h("button", { type: "button", class: "rx-pin" }, icon("star-filled", 14));
    btn.addEventListener("click", (e) => {
      e.preventDefault(); e.stopPropagation();
      const current = tileId(tile);
      if (current) void flipPin(current);
    });
    tile.append(btn);
  }
  btn.classList.toggle("rx-on", isPinned);
  btn.title = isPinned ? "Unpin from the front of the row" : "Pin to the front of the row";
  btn.setAttribute("aria-label", btn.title);
  btn.setAttribute("aria-pressed", String(isPinned));
  const target = orderTarget(tile) ?? tile;
  if (isPinned) { target.style.order = String(pinOrder(pins, id)); ordered.add(target); } else target.style.removeProperty("order");
}

async function flipPin(id: number) {
  const uid = await userId();
  const k = scopedKey(KEY_PINS, uid);
  if (!k) return; // logged out: pins belong to an account, nothing is saved
  await ensureMigrated(G_FRIENDS, uid);
  const got = await chrome.storage.local.get(k); // re-read: the Friends page tools may have changed it
  pins = togglePinned(normalizePins(got[k]), id);
  await chrome.storage.local.set({ [k]: pins });
  pingWorker([k]); // friend notifications watch pinned friends
  document.querySelectorAll<HTMLElement>(`${CAROUSEL} ${TILE}`).forEach((t) => { const i = tileId(t); if (i) applyPin(t, i); });
}

/** Friend categorizing (friends.categorize / friends.titles): a heart on Best friends and the Title under the name. Data: the per-account
 *  categories store shared with the Friends page and profiles (no request). Idempotent; adds nothing to a tile that has neither. */
let fc: { cats: CategoryState; titles: boolean } | null = null;
function decorateFc(tile: HTMLElement) {
  const id = tileId(tile);
  const best = !!id && !!fc && isBest(fc.cats, id), t = id && fc?.titles ? titleOf(fc.cats, id) : "";
  const heart = tile.querySelector<HTMLElement>(":scope > .rx-hm-best");
  if (best && !heart) { tile.classList.add("rx-hm-fc"); tile.append(h("span", { class: "rx-hm-best", role: "img", "aria-label": "Best friend", title: "Best friend" }, icon("heart-filled", 12))); }
  else if (!best && heart) { heart.remove(); tile.classList.remove("rx-hm-fc"); }
  let te = tile.querySelector<HTMLElement>(".rx-hm-title");
  if (!t) { te?.remove(); return; }
  if (!te) te = h("div", { class: "rx-hm-title" });
  if (te.textContent !== t) { te.textContent = t; te.title = t; }
  const labels = tile.querySelector(LABELS);
  if (labels?.parentElement) { if (labels.nextElementSibling !== te) labels.after(te); } else if (!te.isConnected) tile.append(te);
}
let redecorateFc: (() => void) | null = null;

function buildMeta(id: number, ctx: Ctx, s: Settings): HTMLElement | null {
  const name = ctx.names.get(id);
  const kids: (Node | null)[] = [];
  if (name) kids.push(h("div", { class: "rx-hm-user", title: `@${name}` }, `@${name}`));
  if (s["home.status"] === true) {
    const st = statusLine(ctx.presence.get(id), ctx.at, ctx.subs.get(id) ?? "");
    const href = s["home.presenceLinks"] === true ? presenceHref(ctx.presence.get(id)) : null;
    if (st.text && href) {
      // the tile is Roblox's <button>, so a real <a> would be invalid inside it: a link-like span that opens the game page (never joins)
      const go = (e: MouseEvent | KeyboardEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.ctrlKey || e.metaKey || ("button" in e && e.button === 1)) window.open(href, "_blank", "noopener");
        else location.assign(href);
      };
      const stop = (e: Event) => e.stopPropagation();
      kids.push(h("div", { class: `rx-hm-status rx-s-${st.kind}`, title: `${st.text}: open the game page` },
        h("span", {
          class: "rx-hm-glink", role: "link", tabindex: 0, "data-href": href, onclick: go,
          onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter") go(e); },
          onauxclick: (e: MouseEvent) => { if (e.button === 1) go(e); },
          onmousedown: stop, onpointerdown: stop,
        }, st.text)));
    } else if (st.text) kids.push(h("div", { class: `rx-hm-status rx-s-${st.kind}`, title: st.text }, st.text));
  }
  return kids.length ? h("div", { class: "rx-home-meta", "data-rx-uid": id }, ...kids) : null;
}

function decorate(tile: HTMLElement, ctx: Ctx, s: Settings, force: boolean) {
  const id = tileId(tile);
  if (!id) { // the "add friends" tile has no profile link; with pins on it stays in front of them
    tile.querySelectorAll(".rx-home-meta,.rx-pin").forEach(el => el.remove());
    if (s["home.pins"] === true && tile.querySelector(".add-friends-icon-container")) { const t = orderTarget(tile) ?? tile; t.classList.add("rx-add-tile"); addTiles.add(t); }
    return;
  }
  tile.classList.add("rx-home-tile");
  if (s["home.pins"] === true) applyPin(tile, id);
  if (!ctx.loaded) return;
  const have = tile.querySelector<HTMLElement>(".rx-home-meta");
  if (have && have.dataset.rxUid === String(id) && !force) return;
  have?.remove();
  const meta = buildMeta(id, ctx, s);
  if (!meta) return;
  // inside the tile button's flex column, right after the name link, so it lays out with the name and never wraps the click target
  const labels = tile.querySelector(LABELS);
  const after = tile.querySelector(".rx-rv-meta") ?? tile.querySelector(".rx-hm-title") ?? labels; // name, Title, a banned friend's chip (reveal), then this
  if (after?.parentElement) after.after(meta); else tile.append(meta);
}

// ── data (one friends list + presence batches; only when the row is in view or Refresh is clicked) ───────────────
/** Names of the subplaces friends are in: ONE batched lookup of only the ids not fresh in the 10 minute cache, none at all when nobody is in a subplace. A failed lookup is simply not cached (the next Refresh asks again). */
async function loadSubplaces(ctx: Ctx, on: boolean): Promise<void> {
  ctx.subs = new Map();
  if (!on) return;
  const need = placeNames.missing(subplaceIds(ctx.presence), Date.now());
  await Promise.all(chunk(need, PLACES_PER_CALL).map(async (ids) => {
    try {
      const r = await rbx<unknown>(`${PLACES_URL}?${ids.map((i) => `placeIds=${i}`).join("&")}`, { ttl: 60_000, retry429: false });
      placeNames.put(ids, parsePlaceNames(r), Date.now());
    } catch { /* names are a nicety: keep the plain status */ }
  }));
  ctx.subs = subNamesByUser(ctx.presence, placeNames, Date.now());
}

/** Presence (and subplace names) for the ids not asked yet. Ids are marked asked first, so one id is never sent twice. */
async function askPresence(ctx: Ctx, ids: number[], subplace: boolean): Promise<boolean> {
  const fresh = [...new Set(ids)].filter((i) => !ctx.asked.has(i)).slice(0, MAX_FRIENDS);
  if (!fresh.length) return false;
  for (const i of fresh) ctx.asked.add(i);
  const replies = await Promise.all(chunk(fresh, 100).map((c) =>
    rbx<unknown>(PRESENCE_URL, { method: "POST", body: { userIds: c }, private: true, ttl: 20_000, retry429: false }).catch(() => null)));
  for (const [id, p] of presenceMap(replies)) ctx.presence.set(id, p);
  // the game tile hover buttons (content/tileButtons.ts) show friends in a game from this answer instead of asking again
  void userId().then((uid) => { if (uid) shared().friendPresence = { at: Date.now(), uid, map: ctx.presence, names: ctx.names }; });
  await loadSubplaces(ctx, subplace);
  return true;
}

// ── Continue row (accurate order + private games) ────────────────────────────
type RowGame = CGame & { wrap: HTMLElement };

/** The Continue section: the H2 "Continue" inside the Home sections container and its SDUI tiles, or null while the row is not on the page. */
function findContinue(): { head: HTMLElement; tiles: HTMLElement[] } | null {
  const box = document.querySelector(`${HOME} ${GAMES_BOX}`);
  if (!box) return null;
  for (const head of box.querySelectorAll<HTMLElement>("h2")) {
    if (!/^continue$/i.test(head.textContent?.trim() ?? "")) continue;
    for (let a = head.parentElement; a && a !== box; a = a.parentElement) { // the smallest wrapper that holds this heading alone
      if (a.querySelectorAll("h2").length !== 1) break;
      const t = a.querySelectorAll<HTMLElement>(GTILE);
      if (t.length) return { head, tiles: [...t] };
    }
    for (let n: Element = head; n !== box && n.parentElement; n = n.parentElement) { // flat layout: siblings up to the next heading
      const t: HTMLElement[] = [];
      for (let sib = n.nextElementSibling; sib && !sib.matches("h2") && !sib.querySelector("h2"); sib = sib.nextElementSibling) {
        if (sib.matches(GTILE)) t.push(sib as HTMLElement); else t.push(...sib.querySelectorAll<HTMLElement>(GTILE));
      }
      if (t.length) return { head, tiles: t };
    }
  }
  return null;
}

/** Waits (bounded, one observer on the Home sections box only, gone as soon as the row shows or after 20 s) for the Continue row. */
function waitContinue(my: number, home: HTMLElement): Promise<ReturnType<typeof findContinue>> {
  const now = findContinue();
  if (now) return Promise.resolve(now);
  return new Promise((resolve) => {
    let t: number | undefined;
    const end = (v: ReturnType<typeof findContinue>) => { mo.disconnect(); clearTimeout(t); clearTimeout(cap); resolve(v); };
    const mo = new MutationObserver(() => { clearTimeout(t); t = window.setTimeout(() => { const f = findContinue(); if (f || my !== gen) end(f); }, 250); });
    const cap = window.setTimeout(() => end(null), 20_000);
    mo.observe(home, { childList: true, subtree: true });
    undo.push(() => end(null));
  });
}

function rowGames(tiles: HTMLElement[]): RowGame[] | null {
  const out: RowGame[] = [];
  for (const tile of tiles) {
    const link = tile.querySelector<HTMLAnchorElement>(GLINK);
    const base = tile.closest<HTMLElement>(GITEM) ?? tile;
    const wrap = link ? orderTarget(base, GTILE) : null;
    if (!link || !wrap) return null; // a layout we cannot reorder (no flex/grid parent): leave the row alone
    const { universeId, placeId } = tileIds(link.getAttribute("href") ?? "");
    out.push({ universeId, placeId, name: tile.querySelector(GNAME)?.textContent?.trim() ?? "", wrap });
  }
  return out.length && out.every((g) => g.wrap.parentElement === out[0].wrap.parentElement) ? out : null;
}

function buildContinueTile(tpl: HTMLElement, g: CGame, icon: string | undefined, isPrivate: boolean): HTMLElement {
  const c = tpl.cloneNode(true) as HTMLElement; // React keeps its handlers off the nodes, so the copy is a plain link
  c.removeAttribute("style"); c.classList.remove("rx-cont-hide");
  c.setAttribute("data-rx-cont", String(g.universeId));
  // The hovered template may still have the source game's Play target and count.
  c.querySelectorAll(".rx-qp,.rx-pc,.rx-tb").forEach(el => el.remove()); // .rx-tb: the tile hover buttons (tileButtons.ts)
  for (const e of [c, ...c.querySelectorAll("[data-rx-qp],[data-rx-tb]")]) { e.removeAttribute("data-rx-qp"); e.removeAttribute("data-rx-tb"); }
  const a = c.querySelector<HTMLAnchorElement>(GLINK);
  if (a) { a.href = `https://www.roblox.com/games/${g.placeId}?placeId=${g.placeId}&universeId=${g.universeId}`; if (isPrivate) a.title = "Private experience"; }
  const name = c.querySelector(GNAME);
  if (name) name.textContent = g.name || "Experience";
  const img = c.querySelector<HTMLImageElement>("img");
  if (img) { img.removeAttribute("srcset"); if (icon) img.src = icon; else img.removeAttribute("src"); img.alt = ""; }
  c.classList.add("rx-cont-nofoot"); // like/player counts are not known for these, keep the tile height
  c.querySelectorAll('[data-sdui-text="true"]').forEach((n) => { if (n !== name) n.textContent = ""; });
  return c;
}

async function runContinue(my: number, s: Settings, found: NonNullable<ReturnType<typeof findContinue>>): Promise<void> {
  const row = rowGames(found.tiles);
  if (!row) return;
  const accurate = s["home.continueAccurate"] === true, wantPriv = s["home.continuePrivate"] === true;
  const today = dayKey(Date.now());
  const uid = wantPriv ? await userId() : null; // playtime is stored per account: only the signed-in account's own days count
  if (uid) await migratePlaytime(chrome.storage.local, uid, Date.now()).catch(() => false);
  const [recent, days] = await Promise.all([
    accurate ? rbx<unknown>(`${LANDING_URL}?sessionId=${SESSION}`, { private: true, ttl: 300_000, retry429: false }).then(parseRecentlyVisited, () => null) : null,
    wantPriv && uid ? chrome.storage.local.get(monthKeysBack(today, 31, uid)).then((st) => mergeMonths(st, uid), () => ({})) : null,
  ]);
  if (my !== gen) return;
  const last = days ? lastPlayedDays(days, today) : new Map<number, string>();
  let priv: CGame[] | null = null;
  if (wantPriv && last.size) {
    const shown = new Set([...row, ...(recent ?? [])].map((g) => g.universeId));
    const cand = privateCandidates(last, shown);
    if (cand.length) {
      priv = await rbx<unknown>(`${UNIVERSES_URL}?${cand.map((u) => `ids=${u}`).join("&")}`, { ttl: 300_000, retry429: false })
        .then((r) => parsePrivateUniverses(r, cand), () => null);
      if (my !== gen) return;
    }
  }
  const merged = mergeContinue(row, recent, priv, last);
  if (sameContinue(row, merged)) return;
  const privIds = new Set((priv ?? []).map((g) => g.universeId));
  const extra = merged.filter((g) => !("wrap" in g));
  const icons = new Map<number, string>();
  if (extra.length) {
    const ic = await rbx<{ data: { targetId: number; state: string; imageUrl: string | null }[] }>(
      `${ICONS_URL}?universeIds=${extra.map((g) => g.universeId).join(",")}&returnPolicy=PlaceHolder&size=150x150&format=Webp&isCircular=false`, { ttl: 300_000 }).catch(() => ({ data: [] }));
    for (const d of ic.data) if (d.state === "Completed" && httpsOnly(d.imageUrl)) icons.set(d.targetId, d.imageUrl!);
    if (my !== gen) return;
  }
  const kept = new Set<HTMLElement>();
  let after = row[row.length - 1].wrap;
  merged.forEach((g, i) => {
    let wrap = "wrap" in g ? (g as RowGame).wrap : null;
    if (!wrap) { wrap = buildContinueTile(row[0].wrap, g, icons.get(g.universeId), privIds.has(g.universeId)); after.after(wrap); after = wrap; }
    wrap.style.order = String(i);
    ordered.add(wrap); kept.add(wrap);
  });
  for (const g of row) if (!kept.has(g.wrap)) g.wrap.classList.add("rx-cont-hide"); // pushed out of the row's length, like RoGold
}

async function startContinue(my: number, s: Settings, home: HTMLElement): Promise<void> {
  const found = await waitContinue(my, home);
  if (!found || my !== gen) return;
  undo.push(whenVisible(found.head, () => { void runContinue(my, s, found).catch(() => {}); }));
}

// ── quick privacy (STATE-CHANGING) ───────────────────────────────────────────
function buildPrivacy(): HTMLElement {
  let all: PrivacySetting[] = [];
  let openKey: PrivacyKey | null = null;
  const panel = h("div");
  const bar = h("div", { class: "rx-hm-bar" });
  const note = (text: string, bad = false) => h("div", { class: `rx-hm-note${bad ? " rx-bad" : ""}` }, text);
  const btns = new Map<PrivacyKey, HTMLButtonElement>();

  function labels() {
    for (const [k, b] of btns) {
      b.setAttribute("aria-expanded", String(openKey === k));
      const cur = all.find((s) => s.key === k)?.current;
      b.textContent = `${k === "whoCanJoinMeInExperiences" ? "Who can join me" : "Who sees me online"}${cur ? `: ${privacyLabel(cur)}` : ""}`;
    }
  }
  async function show(key: PrivacyKey) {
    openKey = openKey === key ? null : key;
    labels();
    if (!openKey) { panel.replaceChildren(); return; }
    const loading = note("Loading your current setting...");
    panel.replaceChildren(loading);
    const viewer = await userId();
    if (!loading.isConnected) return;
    const res = viewer && await rbx<unknown>(`${SETTINGS_URL}/settings-and-options`, { fresh: true, retry429: false }).catch(() => null);
    if (!loading.isConnected) return;
    if (!viewer || !res) { panel.replaceChildren(note("Could not read your privacy settings. Nothing was changed.", true)); return; }
    all = parsePrivacy(res);
    labels();
    const me = all.find((s) => s.key === key);
    if (!me) { panel.replaceChildren(note("Roblox did not return this setting. Nothing was changed.", true)); return; }
    const other = all.find((s) => s.key !== key);
    const opts = selectable(me, other);
    panel.replaceChildren(
      h("div", { class: "rx-hm-note" }, `${settingTitle(key)} (now: ${privacyLabel(me.current)}). Choose an option, then confirm.`),
      h("div", { class: "rx-hm-opts" }, opts.map((o) => h("button", {
        type: "button", class: `rx-hm-btn${o.value === me.current ? " rx-cur" : ""}`, disabled: o.value === me.current,
        onclick: (e: Event) => confirmChange(key, o.value, viewer, e.currentTarget as HTMLButtonElement),
      }, o.label + (o.value === me.current ? " (current)" : "")))));
  }
  function confirmChange(key: PrivacyKey, to: string, viewer: number, option: HTMLButtonElement) {
    const plan = planPrivacy(key, to, all);
    if (!plan.length) return;
    const yes = h("button", { type: "button", class: "rx-hm-btn rx-hm-danger" }, "Change my Roblox setting");
    const no = h("button", { type: "button", class: "rx-hm-btn" }, "Cancel");
    const box = h("div", { class: "rx-hm-confirm", role: "alertdialog", "aria-label": "Confirm privacy change" },
      h("div", null, "This changes your Roblox account:"),
      h("ul", null, plan.map((c) => h("li", null, `${settingTitle(c.key)}: ${privacyLabel(c.from)} → ${privacyLabel(c.to)}`))),
      yes, " ", no);
    no.addEventListener("click", () => { box.remove(); option.focus(); });
    yes.addEventListener("click", async (e) => {
      if (!e.isTrusted || !box.isConnected) return;
      panel.replaceChildren(box);
      yes.disabled = no.disabled = true;
      btns.forEach(b => b.disabled = true);
      try {
        for (const c of plan) {
          // The online setting may also narrow joins. Check the account again before each write.
          const current = await freshViewerId();
          if (!box.isConnected) return;
          if (current !== viewer) {
            all = [];
            box.replaceChildren(note("Could not verify the same account. Stopped. Reload and check your privacy settings.", true));
            return;
          }
          await rbx(SETTINGS_URL, { expectedViewer: viewer, method: "POST", body: { [c.key]: c.to }, ttl: 0, retry429: false });
          all.find(x => x.key === c.key)!.current = c.to;
        }
        box.replaceChildren(note("Saved."));
        openKey = null;
      } catch {
        all = [];
        box.replaceChildren(note("Roblox refused the change. Some settings may have changed. Check your privacy settings.", true));
      } finally {
        btns.forEach(b => b.disabled = false);
        labels();
        btns.get(key)?.focus();
      }
    });
    panel.querySelector(".rx-hm-confirm")?.remove();
    panel.append(box);
    no.focus();
  }
  for (const [key, label] of [["whoCanJoinMeInExperiences", "Who can join me"], ["whoCanSeeMyOnlineStatus", "Who sees me online"]] as [PrivacyKey, string][]) {
    const b = h("button", { type: "button", class: "rx-hm-btn", "aria-expanded": "false", onclick: () => void show(key) }, label);
    btns.set(key, b);
    bar.append(b);
  }
  return h("section", { class: "rx-hm-card", "data-rx": "privacy" }, sectionHead("Quick privacy", "Quick privacy", [bar]), panel);
}

// ── playtime strip (local data) ──────────────────────────────────────────────
async function buildPlaytime(): Promise<HTMLElement | null> {
  const uid = await userId();
  if (!uid) return null; // logged out: there is no account whose playtime this could be
  await migratePlaytime(chrome.storage.local, uid, Date.now()).catch(() => false);
  const today = dayKey(Date.now());
  const store = await chrome.storage.local.get(monthKeysBack(today, undefined, uid)); // read-only, this account's shards only
  const sum = playtimeSummary(mergeMonths(store, uid), today);
  if (!sum) return null;
  const topEl = h("span", { class: "rx-hm-muted" });
  const strip = h("section", { class: "rx-hm-card", "data-rx": "playtime" }, h("div", { class: "rx-hm-pt" },
    h("b", null, "Your playtime"),
    h("span", null, "Today ", h("b", null, formatDuration(sum.today))),
    h("span", null, "7 days ", h("b", null, formatDuration(sum.week))),
    h("span", null, "30 days ", h("b", null, formatDuration(sum.month))),
    topEl,
    h("button", { type: "button", class: "rx-hm-btn", onclick: () => { void chrome.runtime.sendMessage({ type: "rx-open-playtime" }); } }, "Open Playtime")));
  if (sum.top.length) {
    void rbx<{ data: { id: number; name: string }[] }>(`https://games.roblox.com/v1/games?universeIds=${sum.top.map((t) => t.u).join(",")}`, { ttl: 300_000 })
      .then((r) => {
        const names = new Map(r.data.map((d) => [String(d.id), d.name]));
        const parts = sum.top.flatMap((t) => (names.get(t.u) ? [`${names.get(t.u)} ${formatDuration(t.minutes)}`] : []));
        if (parts.length) topEl.textContent = `Top (30 days): ${parts.join(", ")}`;
      }).catch(() => {});
  }
  return strip;
}

// ── mount ────────────────────────────────────────────────────────────────────
const keyOf = (s: Settings) => JSON.stringify(Object.entries(s).filter(([k]) => k.startsWith("home.") || k === "friends.revealBanned" || k === "friends.categorize" || k === "friends.titles"));

async function mount(s: Settings) {
  unmount();
  const my = gen;
  if (!onHome()) return;
  const wantRow = s["home.usernames"] === true || s["home.status"] === true || s["home.pins"] === true || s["home.rows"] !== "1";
  const wantContinue = s["home.continueAccurate"] === true || s["home.continuePrivate"] === true;
  const wantHost = s["home.privacy"] === true || s["home.playtime"] === true;
  const wantReveal = s["friends.revealBanned"] !== false; // banned friends' real names + pictures (shared/revealRun.ts)
  const wantFc = s["friends.categorize"] !== false;      // Best friend heart + Title on tiles (shared with the Friends page)
  if (!wantRow && !wantHost && !wantContinue && !wantReveal && !wantFc) return;
  injectStyle(STYLE_ID, CSS);

  const home = await waitFor<HTMLElement>(HOME, 20000);
  if (!home || my !== gen) return;
  if (wantContinue) void startContinue(my, s, home);
  const carousel = await waitFor<HTMLElement>(CAROUSEL, 12000);
  if (my !== gen) return;

  // banned friends: DOM check only until a tile reads "Account Deleted" / shows the blocked picture; then one users batch (see revealRun.ts)
  if (carousel && wantReveal) undo.push(startReveal(carousel).stop);
  const base = wantRow || wantHost || wantContinue;
  if (wantFc && carousel) {
    const uid = await userId();
    if (my !== gen) return;
    if (uid) { const cats = await loadCats(uid); if (my !== gen) return; fc = { cats, titles: s["friends.titles"] !== false }; }
  }
  if (!base && !fc) return; // only the banned-friends reveal is on: leave the row and tiles alone

  const ctx: Ctx = { names: new Map(), presence: new Map(), subs: new Map(), loaded: false, at: Date.now(), asked: new Set() };
  const subOn = s["home.subplace"] === true;
  const status = s["home.status"] === true;

  // layout + pins need no network
  const list = carousel?.querySelector<HTMLElement>(LIST) ?? null;
  if (list && (s["home.rows"] === "2" || s["home.rows"] === "wrap")) list.classList.add(s["home.rows"] === "2" ? "rx-rows-2" : "rx-rows-wrap");
  if (s["home.pins"] === true) {
    pins = normalizePins((await readMineMany(G_FRIENDS, [KEY_PINS]))[KEY_PINS]); // [] while logged out
    if (my !== gen) return;
  }
  const tiles = () => (carousel ? [...carousel.querySelectorAll<HTMLElement>(TILE)] : []);
  const decorateAll = (force = false) => tiles().forEach((t) => { if (base) decorate(t, ctx, s, force); if (fc) decorateFc(t); });
  decorateAll();
  redecorateFc = () => { if (my === gen && fc) tiles().forEach(decorateFc); };

  const askMore = () => {
    if (!ctx.loaded || !status) return;
    void askPresence(ctx, tiles().flatMap((x) => { const i = tileId(x); return i ? [i] : []; }), subOn).then((asked) => { if (asked && my === gen) decorateAll(true); }).catch(() => {});
  };

  // one small observer on the friends row only: tiles Roblox redraws get their labels back (debounced, cached data, no network)
  if (carousel && (wantRow || fc)) {
    let t: number | undefined;
    const mo = new MutationObserver(() => { clearTimeout(t); t = window.setTimeout(() => {
      decorateAll();
      // friends that scrolled or loaded into the row after the first lookup: ask for just those
      askMore();
    }, 300); });
    mo.observe(carousel, { childList: true, subtree: true, attributeFilter: ["href"] });
    undo.push(() => { mo.disconnect(); clearTimeout(t); });
  }
  if (!base) return;

  // host panels
  let host: HTMLElement | null = null;
  if (wantHost) {
    host = h("div", { id: HOST_ID });
    const section = carousel?.closest(".friend-carousel-container") ?? carousel;
    if (section) section.insertAdjacentElement("afterend", host); else (home.querySelector(".game-home-page-container") ?? home).prepend(host);
    if (s["home.privacy"] === true) host.append(buildPrivacy());
    if (s["home.playtime"] === true) void buildPlaytime().then((el) => { if (el && my === gen && host) host.append(el); }).catch(() => {});
  }

  // data: once, when the friends row is in view
  if ((s["home.usernames"] || status) && carousel) {
    undo.push(whenVisible(carousel, async () => {
      ctx.at = Date.now();
      ctx.loaded = true;
      askMore();
      if (!s["home.usernames"]) return;
      const uid = await userId();
      if (!uid || my !== gen) return;
      const friends = await getFriends(uid).catch(() => null);
      if (my !== gen || !friends) return;
      for (const f of friends.data ?? []) if (posId(f?.id) && f.name) ctx.names.set(f.id, f.name);
      decorateAll(true);
    }));
  }
}

async function boot() {
  const s = await loadSettings();
  lastKey = keyOf(s);
  applyOrder(s);
  await mount(s);
  if (!pinListener) {
    pinListener = true;
    const uid = await userId();
    const pinKey = scopedKey(KEY_PINS, uid); // only this account's pins matter (null while logged out)
    const ck = catsKey(uid);                 // Best friend / Titles changed on the Friends page or a profile
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && ck && changes[ck] && fc) { fc.cats = normalizeCats(changes[ck].newValue); redecorateFc?.(); }
      if (area !== "local" || !pinKey || !changes[pinKey]) return;
      pins = normalizePins(changes[pinKey].newValue);
      document.querySelectorAll<HTMLElement>(`${CAROUSEL} ${TILE}.rx-home-tile`).forEach((t) => { const i = tileId(t); if (i && t.querySelector(".rx-pin")) applyPin(t, i); });
    });
  }
}

// Section order and the Event banner. Roblox's sections are siblings under one wrapper (the one that holds the friends row).
// The wrapper and its sections are TAGGED here (data-rx-ho / data-rx-hs) and the CSS matches only those tags. An earlier
// version used `:has()` selectors over the whole Home container; on an account with a big Home (hundreds of tiles) every
// DOM change made the browser re-run them and the tab froze (found live 2026-12-17). Tagging is O(sections), and the
// watcher sees only the wrapper's own children (no subtree), so Roblox's re-renders are re-tagged cheaply.
const ORDER_ID = "rx-home-order";
const W = "[data-rx-ho]";
let orderWrap: HTMLElement | null = null;
let orderMo: MutationObserver | null = null;
let orderTimer = 0;
function sectionKind(sec: Element): string {
  if (sec.matches(".friend-carousel-container") || sec.id === HOST_ID) return "top";
  if (sec.matches(".sdui-feed-item-container") && sec.querySelector('[data-testid="hero-unit"]')) return "event";
  if (sec.matches(".game-sort-carousel-wrapper")) {
    const head = sec.querySelector('[data-testid="section-header-title-subtitle-container"]');
    const href = head?.getAttribute("href") ?? "", label = head?.getAttribute("aria-label") ?? "";
    if (/\/charts\/v2\/Continue(?:[/?#]|$)/.test(href) || label === "Continue") return "continue";
    if (/\/charts\/v2\/Favorites(?:[/?#]|$)/.test(href) || label === "Favorites") return "favorites";
  }
  return "";
}
function tagSections(wrap: HTMLElement) {
  for (const c of wrap.children) {
    const k = sectionKind(c);
    if (k) { if ((c as HTMLElement).dataset.rxHs !== k) (c as HTMLElement).dataset.rxHs = k; }
    else if ((c as HTMLElement).dataset.rxHs) delete (c as HTMLElement).dataset.rxHs;
  }
}
async function findOrderWrap(): Promise<HTMLElement | null> {
  const fr = await waitFor<HTMLElement>(".game-home-page-container .friend-carousel-container", 25000);
  // same scope as the old `.game-home-page-container :has(>.friend-carousel-container)`: an inner wrapper, never the container itself
  const w = fr?.parentElement ?? null;
  return w && !w.matches(".game-home-page-container") && w.closest(".game-home-page-container") ? w : null;
}
async function applyOrder(s: Settings) {
  if (!onHome()) return;
  const order = s["home.order"] !== false, hideEvent = s["home.hideEvent"] !== false;
  injectStyle(ORDER_ID, [
    order && `${W}{display:flex;flex-direction:column}${W}>*{order:3}${W}>[data-rx-hs="top"]{order:0}${W}>[data-rx-hs="continue"]{order:1}${W}>[data-rx-hs="favorites"]{order:2}`,
    hideEvent && `${W}>[data-rx-hs="event"]{display:none}`,
  ].filter(Boolean).join("\n"));
  if (!order && !hideEvent) { orderMo?.disconnect(); orderMo = null; if (orderWrap) delete orderWrap.dataset.rxHo; return; }
  const wrap = orderWrap?.isConnected ? orderWrap : await findOrderWrap();
  if (!wrap) return;
  if (wrap !== orderWrap) { orderMo?.disconnect(); orderMo = null; orderWrap = wrap; }
  wrap.dataset.rxHo = "";
  tagSections(wrap);
  if (!orderMo) {
    // childList only on the wrapper itself; a section filling in its header later is caught by the short re-check
    orderMo = new MutationObserver(() => { clearTimeout(orderTimer); orderTimer = window.setTimeout(() => { if (wrap.isConnected) tagSections(wrap); else void applyOrder(s); }, 120); });
    orderMo.observe(wrap, { childList: true });
    for (const ms of [800, 2500, 6000]) setTimeout(() => wrap.isConnected && tagSections(wrap), ms);
  }
}

void boot();
watchSettings((s) => { void applyOrder(s); const k = keyOf(s); if (k !== lastKey) { lastKey = k; void mount(s); } });
