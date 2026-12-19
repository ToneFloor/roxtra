// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-244.js:1731-1760 (Dev Games section), 6400-6410 (HomeLayout, HomeFriendsScrollbarOnly), chunk-193.js:3543 (Friends Presence Order), chunk-246.js:275 (HomePinnedFriendsRow); src/main-1.js:148363-148392 + 210694 (Quick Edit), 170790 (Welcome Text)
// Home extras, a lazy ES module (content/homeplus.js) that pages/home.ts imports on /home while one of its settings is on:
//  - "Games you develop" (home.develop, restored: it shipped on 2026-12-15 and was removed with the 2026-12-16 Home rework) with an
//    Edit in Studio button per game (home.quickEdit). A collapsed card under the friends row; nothing is requested until it is opened.
//  - Friends row: order by status (home.friendsOrder), pinned friends in their own row (home.pinnedRow), wheel scrolls the page (home.friendsWheel).
//  - Hide Roblox's Home title (home.hideTitle), Home width (home.width).
// PERF (300 tiles / 190 friends): no :has(), no page-wide observer. Friend tiles get a class (CSS `order`); one childList observer on the
// friends list (no subtree) and one per pinned tile (a handful); presence is one batched POST per 100 friends, shared with home.ts by rbx()'s cache.
import { h, injectStyle, waitFor } from "../shared/dom";
import { icon } from "../shared/icons";
import { sectionHead } from "../shared/sectionHead";
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { rbx } from "../shared/api";
import { viewerId } from "../shared/session";
import { shared } from "../shared/shared";
import { chunk, normalizePins, presenceMap, togglePinned, userIdFromHref, type Presence } from "../shared/home";
import { compact, friendRank, homeWidth, normalizeDevGames, studioUrl, wheelIsVertical } from "../shared/homePlus";
import { ensureMigrated, readMineMany } from "../shared/userData";
import { G_FRIENDS } from "../shared/userStores";
import { scopedKey } from "../shared/userScope";
import { pingWorker } from "../shared/workerPing";

const onHome = () => /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?home(?:\/|$)/i.test(location.pathname);
const CAROUSEL = "#HomeContainer .react-friends-carousel-container";
const LIST = '[class*="friends-carousel-list-container"]';
const TILE = ".friends-carousel-tile";
const PROFILE = 'a.avatar-card-link[href*="/users/"], a[href*="/users/"][href*="/profile"]';
const KEY_PINS = "roxtra.friends.pins"; // the same per-account pins as content/home.ts and the Friends page
const PRESENCE_URL = "https://presence.roblox.com/v1/presence/users";

let s: Settings | null = null;
const on = (k: string) => s?.[k] === true;

const CSS = `
#rx-dev{margin:10px 0;padding:12px 16px;border:1px solid var(--rx-line);border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);font-size:13px}
#rx-dev *{box-sizing:border-box}
#rx-dev>.rx-sec-head{margin:0}
#rx-dev .rx-dv-btn{min-height:28px;cursor:pointer;border:1px solid var(--rx-line);border-radius:var(--rx-r1);background:var(--rx-surface-2);color:inherit;font:inherit;font-size:12px;padding:4px 10px}
#rx-dev .rx-dv-btn:hover{border-color:var(--rx-line-strong);background:var(--rx-hover)}
#rx-dev .rx-dv-note{padding-top:10px;color:var(--rx-text-muted)}
#rx-dev .rx-dv-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;padding-top:10px}
#rx-dev .rx-dv-g{position:relative;display:flex;flex-direction:column;border-radius:var(--rx-r2);overflow:hidden;background:var(--rx-surface-2)}
#rx-dev .rx-dv-g>a:first-child{display:block;text-decoration:none;color:inherit}
#rx-dev .rx-dv-g img,#rx-dev .rx-dv-ph{width:100%;aspect-ratio:1;object-fit:cover;display:block;background:var(--rx-surface-3)}
#rx-dev .rx-dv-t{display:block;padding:6px 8px 0;font-weight:600;color:var(--rx-text-strong);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-dev .rx-dv-v{display:block;padding:0 8px 6px;font-size:12px;color:var(--rx-text-muted)}
#rx-dev .rx-dv-g>.rx-dv-edit{display:flex;align-items:center;justify-content:center;gap:6px;height:30px;margin:0 8px 8px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);
color:var(--rx-text-strong);font:600 13px/1 var(--rx-font);text-decoration:none;background:none}
#rx-dev .rx-dv-edit:hover{background:var(--rx-hover)}
#rx-dev .rx-dv-edit:active{background:var(--rx-press)}
#rx-dev .rx-dv-edit:focus-visible{outline:2px solid var(--rx-brand);outline-offset:2px}
.rx-fo1{order:1}.rx-fo2{order:2}.rx-fo3{order:3}.rx-fo4{order:4}.rx-fo5{order:5}
.rx-pinsep{display:none!important}
#rx-pinrow{margin:0 0 8px;padding:0 12px}
#rx-pinrow>.rx-pr-h{margin:0 0 4px 3px;font:600 14px/1.3 var(--rx-font);color:var(--rx-text-muted)}
#rx-pinrow>.rx-pr-l{display:flex;align-items:flex-start;gap:6px;overflow-x:auto;scrollbar-width:thin}
#rx-pinrow .rx-pr-t{flex:none;position:relative}
#rx-pinrow .rx-pin{opacity:1}
.rx-fwheel{overflow-x:auto!important;overscroll-behavior-x:contain;scrollbar-width:thin}`;

function pageCss(): string {
  const out: string[] = [];
  if (on("home.hideTitle")) out.push("#HomeContainer>.section>h1,#HomeContainer>div>h1{display:none!important}");
  const w = homeWidth(s?.["home.width"]);
  if (w) out.push(`body.rbx-body .content{max-width:${w}!important}`);
  return out.join("\n");
}

// ── Games you develop ────────────────────────────────────────────────────────
function buildDevelop(): HTMLElement {
  const body = h("div");
  const toggle = h("button", { type: "button", class: "rx-dv-btn", "aria-expanded": "false" }, "Show");
  let state: "closed" | "loading" | "done" = "closed", open = false;
  const co = h("div", { class: "rx-co", hidden: true }, h("div", { class: "rx-co-in" }, body)); // slides open/shut (theme.ts); built collapsed
  const el = h("section", { id: "rx-dev" }, sectionHead("Games you develop", "Games you develop", [toggle]), co);
  toggle.addEventListener("click", async () => {
    open = !open;
    toggle.textContent = open ? "Hide" : "Show";
    toggle.setAttribute("aria-expanded", String(open));
    co.hidden = !open;
    if (!open || state !== "closed") return;
    state = "loading";
    body.replaceChildren(h("div", { class: "rx-dv-note" }, "Loading..."));
    try {
      const uid = await viewerId();
      if (!uid) throw new Error("no user");
      const r = await rbx<{ data: unknown[] }>(`https://games.roblox.com/v2/users/${uid}/games?accessFilter=2&limit=50&sortOrder=Desc`, { ttl: 120_000 });
      const games = normalizeDevGames(r.data);
      if (!games.length) { body.replaceChildren(h("div", { class: "rx-dv-note" }, "No public experiences of yours were found.")); state = "done"; return; }
      const icons = new Map<number, string>();
      const ic = await rbx<{ data: { targetId: number; state: string; imageUrl: string | null }[] }>(
        `https://thumbnails.roblox.com/v1/games/icons?universeIds=${games.map((g) => g.universeId).join(",")}&returnPolicy=PlaceHolder&size=150x150&format=Webp&isCircular=false`, { ttl: 300_000 }).catch(() => ({ data: [] }));
      for (const d of ic.data) if (d.state === "Completed" && /^https:\/\//i.test(d.imageUrl ?? "")) icons.set(d.targetId, d.imageUrl!);
      const quick = on("home.quickEdit");
      body.replaceChildren(h("div", { class: "rx-dv-grid" }, games.map((g) => {
        const edit = quick ? studioUrl(g.placeId, g.universeId) : null;
        return h("div", { class: "rx-dv-g" },
          h("a", { href: g.placeId ? `/games/${g.placeId}` : `/games/refer?UniverseId=${g.universeId}`, title: g.name },
            icons.has(g.universeId) ? h("img", { src: icons.get(g.universeId), alt: "", loading: "lazy" }) : h("div", { class: "rx-dv-ph" }),
            h("span", { class: "rx-dv-t" }, g.name), h("span", { class: "rx-dv-v" }, `${compact(g.visits)} visits`)),
          edit ? h("a", { class: "rx-dv-edit", href: edit, title: `Edit ${g.name} in Roblox Studio`, "aria-label": `Edit ${g.name} in Roblox Studio` }, icon("external", 14), "Edit in Studio") : null);
      })));
      state = "done";
    } catch {
      body.replaceChildren(h("div", { class: "rx-dv-note" }, "Could not load your experiences."));
      state = "closed";
    }
  });
  return el;
}

async function mountDevelop(): Promise<void> {
  const want = on("home.develop") && !!(await viewerId());
  const have = document.getElementById("rx-dev");
  if (!want) { have?.remove(); return; }
  if (have?.isConnected) return;
  const friends = await waitFor<HTMLElement>("#HomeContainer .game-home-page-container .friend-carousel-container", 25000);
  if (!friends || !on("home.develop") || document.getElementById("rx-dev")) return;
  // right under the friends row (after ROXTRA's own panels when they are there); a direct child of the sections wrapper, so
  // Customize Home can move or hide it (key "develop", shared/homeLayout.ts)
  const after = friends.nextElementSibling?.id === "rx-home" ? friends.nextElementSibling : friends;
  after.after(buildDevelop());
}

// ── Friends row ──────────────────────────────────────────────────────────────
const tileId = (t: Element): number | null => { const a = t.querySelector<HTMLAnchorElement>(PROFILE); return a ? userIdFromHref(a.getAttribute("href") ?? "") : null; };
/** The list's direct child holding this tile (Roblox wraps each tile in an unnamed div: that wrapper is the flex item). */
const wrapOf = (t: Element): HTMLElement | null => t.closest<HTMLElement>(`${LIST} > *`);

let listEl: HTMLElement | null = null, listObs: MutationObserver | null = null, listTimer = 0;
const presence = new Map<number, Presence>();
const asked = new Set<number>();

async function askPresence(ids: number[]): Promise<void> {
  const fresh = ids.filter((i) => !asked.has(i) && !presence.has(i)).slice(0, 400);
  if (!fresh.length) return;
  for (const i of fresh) asked.add(i);
  // home.ts may have the answer already (friends status text): reuse it when it is less than a minute old
  const fp = shared().friendPresence as { at: number; map: Map<number, Presence> } | undefined;
  if (fp && Date.now() - fp.at < 60_000) for (const [id, p] of fp.map) presence.set(id, p);
  const need = fresh.filter((i) => !presence.has(i));
  const replies = await Promise.all(chunk(need, 100).map((c) =>
    rbx<unknown>(PRESENCE_URL, { method: "POST", body: { userIds: c }, private: true, ttl: 20_000, retry429: false }).catch(() => null)));
  for (const [id, p] of presenceMap(replies)) presence.set(id, p);
}

function orderTiles(list: HTMLElement): void {
  const order = s?.["home.friendsOrder"];
  for (const t of list.querySelectorAll(TILE)) {
    const w = wrapOf(t);
    if (!w) continue;
    const id = tileId(t);
    const r = id ? friendRank(order, presence.get(id)?.kind) : 0;
    const cls = r ? `rx-fo${r}` : "";
    if (w.dataset.rxFo === cls) continue;
    if (w.dataset.rxFo) w.classList.remove(w.dataset.rxFo);
    if (cls) { w.classList.add(cls); w.dataset.rxFo = cls; } else delete w.dataset.rxFo;
  }
}

// pinned friends in their own row
let pins: number[] = [];
let pinKey: string | null = null;
const pinObs: MutationObserver[] = [];
async function loadPins(): Promise<void> {
  const uid = await viewerId();
  pinKey = scopedKey(KEY_PINS, uid);
  pins = normalizePins((await readMineMany(G_FRIENDS, [KEY_PINS]))[KEY_PINS]);
}
async function flipPin(id: number): Promise<void> {
  const uid = await viewerId();
  const k = scopedKey(KEY_PINS, uid);
  if (!k) return;
  await ensureMigrated(G_FRIENDS, uid);
  const got = await chrome.storage.local.get(k); // re-read: home.ts or the Friends page may have changed it
  await chrome.storage.local.set({ [k]: togglePinned(normalizePins(got[k]), id) });
  pingWorker([k]);
}
function clearPinRow(): void {
  for (const o of pinObs.splice(0)) o.disconnect();
  document.getElementById("rx-pinrow")?.remove();
  document.querySelectorAll(".rx-pinsep").forEach((n) => n.classList.remove("rx-pinsep"));
}
function buildPinRow(list: HTMLElement): void {
  for (const o of pinObs.splice(0)) o.disconnect();
  const want = on("home.pinnedRow") && on("home.pins") && pins.length > 0;
  const byId = new Map<number, HTMLElement>();
  for (const t of list.querySelectorAll<HTMLElement>(TILE)) { const id = tileId(t); if (id) byId.set(id, t); }
  const shownPins = want ? pins.filter((id) => byId.has(id)) : [];
  if (!shownPins.length) { clearPinRow(); return; }
  const anchor = list.closest(".friends-carousel-container") ?? list;
  let row = document.getElementById("rx-pinrow");
  if (!row) { row = h("div", { id: "rx-pinrow" }); anchor.before(row); }
  const line = h("div", { class: "rx-pr-l", role: "list", "aria-label": "Pinned friends" });
  row.replaceChildren(h("div", { class: "rx-pr-h", "aria-hidden": "true" }, "Pinned"), line);
  document.querySelectorAll(".rx-pinsep").forEach((n) => n.classList.remove("rx-pinsep"));
  for (const id of shownPins) {
    const t = byId.get(id)!;
    const c = t.cloneNode(true) as HTMLElement;
    c.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id")); // Roblox's tile button has a fixed id
    const box = h("div", { class: "rx-pr-t", role: "listitem", "data-rx-uid": id }, c);
    line.append(box);
    wrapOf(t)?.classList.add("rx-pinsep");
    // the original tile keeps getting Roblox's and home.ts's updates (status text, picture): copy them over, debounced
    let tm = 0;
    const o = new MutationObserver(() => { clearTimeout(tm); tm = window.setTimeout(() => { const fresh = t.cloneNode(true) as HTMLElement; fresh.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id")); box.replaceChildren(fresh); }, 250); });
    o.observe(t, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["src", "class"] });
    pinObs.push(o);
  }
}

function refreshFriends(): void {
  const list = listEl;
  if (!list?.isConnected) return;
  if (s?.["home.friendsOrder"]) {
    const ids = [...list.querySelectorAll(TILE)].flatMap((t) => { const i = tileId(t); return i ? [i] : []; });
    void askPresence(ids).then(() => orderTiles(list));
    orderTiles(list);
  } else orderTiles(list);
  buildPinRow(list);
  list.classList.toggle("rx-fwheel", on("home.friendsWheel"));
}

async function mountFriends(): Promise<void> {
  const want = !!s?.["home.friendsOrder"] || on("home.pinnedRow") || on("home.friendsWheel");
  if (!want) {
    listObs?.disconnect(); listObs = null;
    if (listEl) { orderTiles(listEl); listEl.classList.remove("rx-fwheel"); }
    clearPinRow();
    return;
  }
  const car = await waitFor<HTMLElement>(CAROUSEL, 20000);
  const list = car && (car.querySelector<HTMLElement>(LIST) ?? await waitFor<HTMLElement>(`${CAROUSEL} ${LIST}`, 8000));
  if (!list) return;
  if (on("home.pinnedRow")) await loadPins();
  if (list !== listEl) { listObs?.disconnect(); listObs = null; listEl = list; }
  if (!listObs) {
    // the list's own children only: friends loading in or Roblox redrawing the row
    listObs = new MutationObserver(() => { clearTimeout(listTimer); listTimer = window.setTimeout(refreshFriends, 300); });
    listObs.observe(list, { childList: true });
  }
  refreshFriends();
}

// The wheel over the friends row scrolls the page (the row moves with its scrollbar or arrows): stop the event before Roblox's
// React handlers can turn it sideways. Capture on window runs before React's root; the page still scrolls (no preventDefault).
let wheelHooked = false;
function hookWheel(): void {
  if (wheelHooked) return;
  wheelHooked = true;
  addEventListener("wheel", (e) => {
    if (!on("home.friendsWheel") || !wheelIsVertical(e.deltaX, e.deltaY)) return;
    if ((e.target as Element | null)?.closest?.(CAROUSEL)) e.stopPropagation();
  }, { capture: true, passive: true });
}

// clicks on a pinned-row copy: the star unpins (same store as home.ts); everything else is the tile's own links
document.addEventListener("click", (e) => {
  const pin = (e.target as Element | null)?.closest?.("#rx-pinrow .rx-pin");
  if (!pin) return;
  e.preventDefault(); e.stopPropagation();
  const id = Number(pin.closest<HTMLElement>(".rx-pr-t")?.dataset.rxUid);
  if (id > 0) void flipPin(id);
}, true);

function apply(next: Settings): void {
  s = next;
  injectStyle("rx-hp-page", pageCss());
  const any = on("home.develop") || !!s["home.friendsOrder"] || on("home.pinnedRow") || on("home.friendsWheel");
  if (any) injectStyle("rx-hp-style", CSS);
  void mountDevelop();
  void mountFriends();
  if (on("home.friendsWheel")) hookWheel();
}

if (onHome()) {
  void loadSettings().then(apply);
  watchSettings(apply);
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== "local" || !pinKey || !c[pinKey]) return;
    pins = normalizePins(c[pinKey].newValue);
    if (listEl) buildPinRow(listEl);
  });
}
