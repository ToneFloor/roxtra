// Home page upgrades on /home (logged in). Friends row: @usernames, status text, layout, pins; a "who's playing what" panel;
// quick privacy buttons (STATE-CHANGING, default OFF, click + confirm); "Games you develop"; a local playtime strip.
// Adapted from RoValra (GPL-3.0) content/features/home/friendsCarouselRedesign.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/sitewide/{friendUsernames,pinnedFriends}.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/navigation/privacyToggles/{joinStatus,onlineStatus}.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
//
// Efficiency: nothing is requested before the friends row scrolls into view (one friends list + presence batches of 100,
// once; the Refresh button is the only way to ask again), privacy settings load on the first button click, developer games
// load when the section is opened, and the playtime strip reads local storage only. One small MutationObserver watches the
// friends row itself (never the page) so tiles Roblox redraws get their labels back.
import { h, injectStyle, waitFor } from "../shared/dom";
import { loadSettings, watchSettings, type Settings } from "../shared/settings";
import { getAuthedUserId, getFriends, rbx } from "../shared/api";
import {
  chunk, compact, groupPlaying, normalizeDevGames, normalizePins, parsePrivacy, pinOrder, planPrivacy, playtimeSummary,
  presenceMap, privacyLabel, selectable, settingTitle, statusLine, togglePinned, userIdFromHref,
  type Change, type FriendRef, type PlayingGroup, type Presence, type PrivacyKey, type PrivacySetting,
} from "../shared/home";
import { dayKey, formatDuration, mergeMonths, monthKeysBack } from "../shared/playtime";

// Selectors copied from RoValra (unverified logged-in; see the report for the file each came from).
const HOME = "#HomeContainer";
const CAROUSEL = "#HomeContainer .react-friends-carousel-container";
// Real class is "friends-carousel-list-container-not-full" (probably plain "-container" when the row is full): match by prefix.
const LIST = '[class*="friends-carousel-list-container"]';
const LABELS = '[data-testid="friends-carousel-tile-labels"]';
const NAME = `${LABELS} span.text-truncate-end`;
const TILE = ".friends-carousel-tile";
const PROFILE_LINK = 'a.avatar-card-link[href*="/users/"], a[href*="/users/"][href*="/profile"]';

const KEY_PINS = "roxtra.friends.pins"; // shared with the Friends page tools
const STYLE_ID = "rx-home-style";
const HOST_ID = "rx-home";
const PRESENCE_URL = "https://presence.roblox.com/v1/presence/users";
const SETTINGS_URL = "https://apis.roblox.com/user-settings-api/v1/user-settings";
const MAX_FRIENDS = 400;

const CSS = `
#${HOST_ID}{display:flex;flex-direction:column;gap:10px;margin:10px 0;color:var(--color-content-default,#393b3d);font-size:13px}
#${HOST_ID} *{box-sizing:border-box}
#${HOST_ID} .rx-hm-card{border:1px solid var(--color-common-divider,rgba(128,128,128,.3));border-radius:8px;background:var(--color-surface-100,rgba(128,128,128,.07));padding:10px 12px}
#${HOST_ID} .rx-hm-head{display:flex;align-items:center;gap:8px}
#${HOST_ID} .rx-hm-head h3{margin:0;font-size:15px;font-weight:700;color:var(--color-content-emphasis,inherit);flex:1}
#${HOST_ID} .rx-hm-count{font-weight:400;opacity:.7;margin-left:6px;font-size:12px}
#${HOST_ID} button.rx-hm-btn{cursor:pointer;border:1px solid var(--color-common-divider,rgba(128,128,128,.4));border-radius:6px;background:var(--color-surface-200,rgba(128,128,128,.14));color:inherit;font:inherit;font-size:12px;padding:4px 10px}
#${HOST_ID} button.rx-hm-btn:hover{border-color:var(--color-system-emphasis,#5b6cff)}
#${HOST_ID} button.rx-hm-btn[disabled]{opacity:.5;cursor:default}
#${HOST_ID} button.rx-hm-danger{background:var(--color-system-emphasis,#335fff);border-color:transparent;color:#fff}
#${HOST_ID} .rx-hm-muted{opacity:.7}
#${HOST_ID} .rx-hm-group{margin-top:10px}
#${HOST_ID} .rx-hm-group>a{font-weight:700;color:var(--color-content-emphasis,inherit);text-decoration:none}
#${HOST_ID} .rx-hm-group>a:hover{text-decoration:underline}
#${HOST_ID} .rx-hm-friends{display:flex;flex-wrap:wrap;gap:6px 10px;margin-top:6px}
#${HOST_ID} .rx-hm-f{display:flex;align-items:center;gap:8px;min-width:230px;max-width:300px;flex:1 1 230px;padding:5px 8px;border-radius:8px;background:var(--color-surface-200,rgba(128,128,128,.12))}
#${HOST_ID} .rx-hm-f img,#${HOST_ID} .rx-hm-f .rx-hm-ph{width:34px;height:34px;border-radius:50%;object-fit:cover;flex:none;background:var(--color-surface-300,rgba(128,128,128,.3));display:flex;align-items:center;justify-content:center;font-weight:700}
#${HOST_ID} .rx-hm-f .rx-hm-n{flex:1;min-width:0;line-height:1.25}
#${HOST_ID} .rx-hm-f .rx-hm-n a{display:block;color:var(--color-content-emphasis,inherit);font-weight:600;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#${HOST_ID} .rx-hm-f .rx-hm-n span{display:block;opacity:.7;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#${HOST_ID} a.rx-join{flex:none;background:#00a86b;color:#fff;border-radius:6px;padding:4px 12px;font-weight:700;font-size:12px;text-decoration:none}
#${HOST_ID} a.rx-join:hover{background:#00945e}
#${HOST_ID} .rx-hm-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
#${HOST_ID} .rx-hm-opts{display:flex;flex-direction:column;gap:4px;margin-top:8px}
#${HOST_ID} .rx-hm-opts button{text-align:left}
#${HOST_ID} .rx-hm-opts button.rx-cur{border-color:var(--color-system-emphasis,#5b6cff);font-weight:700}
#${HOST_ID} .rx-hm-confirm{margin-top:8px;padding:8px 10px;border-radius:8px;border:1px solid var(--color-system-emphasis,#5b6cff)}
#${HOST_ID} .rx-hm-confirm ul{margin:4px 0 8px 18px;padding:0}
#${HOST_ID} .rx-hm-note{margin-top:6px;font-size:12px}
#${HOST_ID} .rx-hm-note.rx-bad{color:#d4382c}
#${HOST_ID} .rx-hm-pt{display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center}
#${HOST_ID} .rx-hm-pt b{color:var(--color-content-emphasis,inherit)}
#${HOST_ID} .rx-hm-dev{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px;margin-top:10px}
#${HOST_ID} .rx-hm-dev a{display:block;text-decoration:none;color:inherit;border-radius:8px;overflow:hidden;background:var(--color-surface-200,rgba(128,128,128,.12))}
#${HOST_ID} .rx-hm-dev img,#${HOST_ID} .rx-hm-dev .rx-hm-ph{width:100%;aspect-ratio:1;object-fit:cover;display:block;background:var(--color-surface-300,rgba(128,128,128,.3))}
#${HOST_ID} .rx-hm-dev span{display:block;padding:4px 8px}
#${HOST_ID} .rx-hm-dev .rx-t{font-weight:600;color:var(--color-content-emphasis,inherit);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#${HOST_ID} .rx-hm-dev .rx-v{font-size:11px;opacity:.7;padding-top:0}
.rx-home-tile{position:relative}
.rx-home-meta{margin-top:2px;max-width:92px;text-align:center;line-height:1.25;font-size:11px}
.rx-home-meta>div{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-home-meta .rx-hm-user{opacity:.7}
.rx-home-meta .rx-hm-status{font-weight:600;white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.rx-add-tile{order:-1000}
.rx-home-meta .rx-s-ingame{color:var(--color-system-success,#1fa463)}
.rx-home-meta .rx-s-studio{color:var(--color-system-warning,#d98a00)}
.rx-home-meta .rx-s-online{color:var(--color-system-emphasis,#335fff)}
.rx-home-meta .rx-s-offline{opacity:.6;font-weight:400}
.rx-home-tile .rx-pin{position:absolute;top:0;right:0;z-index:3;width:22px;height:22px;line-height:20px;padding:0;border:0;border-radius:50%;cursor:pointer;font-size:14px;background:var(--color-surface-300,rgba(0,0,0,.55));color:#fff;opacity:0}
.rx-home-tile:hover .rx-pin,.rx-home-tile .rx-pin:focus-visible,.rx-home-tile .rx-pin.rx-on{opacity:1}
.rx-home-tile .rx-pin.rx-on{color:#f5b301}
.rx-rows-2{display:grid!important;grid-auto-flow:column!important;grid-template-rows:repeat(2,auto)!important;grid-auto-columns:max-content!important;overflow-x:auto!important;height:auto!important;max-height:none!important;row-gap:14px!important}
.rx-rows-wrap{display:flex!important;flex-wrap:wrap!important;overflow:visible!important;height:auto!important;max-height:none!important;transform:none!important;gap:14px 6px!important}`;

// ── small helpers ────────────────────────────────────────────────────────────
const posId = (v: unknown): number | null => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : null; };
const httpsOnly = (u: string | undefined | null): string | undefined => (u && /^https:\/\//i.test(u) ? u : undefined);
const onHome = () => /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?home(?:\/|$)/i.test(location.pathname);

let uidP: Promise<number | null> | undefined;
/** Signed-in user id: the page's own <meta name="user-data"> first, the API only if the page has no such tag. */
function userId(): Promise<number | null> {
  uidP ??= (async () => {
    const meta = document.querySelector<HTMLElement>('meta[name="user-data"]');
    if (meta) return posId(meta.dataset.userid);
    try { return posId(await getAuthedUserId()); } catch { return null; }
  })();
  return uidP;
}

function whenVisible(el: Element, fn: () => void): () => void {
  if (!("IntersectionObserver" in window)) { fn(); return () => {}; }
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); } }, { rootMargin: "300px" });
  io.observe(el);
  return () => io.disconnect();
}

// ── state of the current mount ───────────────────────────────────────────────
type Ctx = { friends: Map<number, FriendRef>; presence: Map<number, Presence>; loaded: boolean; at: number };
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
  document.querySelectorAll(".rx-home-meta,.rx-pin").forEach((n) => n.remove());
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
function orderTarget(tile: HTMLElement): HTMLElement | null {
  let node: HTMLElement = tile;
  for (let depth = 0; node.parentElement && depth < 4; depth++) {
    const d = getComputedStyle(node.parentElement).display;
    if (d.includes("flex") || d.includes("grid")) return node.querySelectorAll(TILE).length > 1 ? null : node;
    node = node.parentElement;
  }
  return null;
}

function applyPin(tile: HTMLElement, id: number) {
  const isPinned = pins.includes(id);
  let btn = tile.querySelector<HTMLButtonElement>(":scope .rx-pin");
  if (!btn) {
    btn = h("button", { type: "button", class: "rx-pin" }, "★");
    btn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); void flipPin(id); });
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
  const got = await chrome.storage.local.get(KEY_PINS); // re-read: the Friends page tools may have changed it
  pins = togglePinned(normalizePins(got[KEY_PINS]), id);
  await chrome.storage.local.set({ [KEY_PINS]: pins });
  document.querySelectorAll<HTMLElement>(`${CAROUSEL} ${TILE}`).forEach((t) => { const i = tileId(t); if (i) applyPin(t, i); });
}

function buildMeta(id: number, ctx: Ctx, s: Settings): HTMLElement | null {
  const f = ctx.friends.get(id);
  const kids: (Node | null)[] = [];
  if (s["home.usernames"] === true && f?.name) kids.push(h("div", { class: "rx-hm-user", title: `@${f.name}` }, `@${f.name}`));
  if (s["home.status"] === true) {
    const st = statusLine(ctx.presence.get(id), ctx.at);
    if (st.text) kids.push(h("div", { class: `rx-hm-status rx-s-${st.kind}`, title: st.text }, st.text));
  }
  return kids.length ? h("div", { class: "rx-home-meta", "data-rx-uid": id }, ...kids) : null;
}

function decorate(tile: HTMLElement, ctx: Ctx, s: Settings, force: boolean) {
  const id = tileId(tile);
  if (!id) { // the "add friends" tile has no profile link; with pins on it stays in front of them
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
  if (labels?.parentElement) labels.after(meta); else tile.append(meta);
}

// ── data (one friends list + presence batches; only when the row is in view or Refresh is clicked) ───────────────
async function loadData(ctx: Ctx): Promise<void> {
  const uid = await userId();
  let friends: FriendRef[] = [];
  if (uid) {
    const r = await getFriends(uid).catch(() => null);
    friends = (r?.data ?? []).filter((f) => posId(f?.id)).map((f) => ({ id: f.id, name: String(f.name ?? ""), displayName: String(f.displayName || f.name || "") }));
  }
  if (!friends.length) { // friends list unavailable: fall back to the tiles on screen (no @usernames then)
    friends = [...document.querySelectorAll<HTMLElement>(`${CAROUSEL} ${TILE}`)].flatMap((t) => {
      const id = tileId(t);
      return id ? [{ id, name: "", displayName: t.querySelector(NAME)?.textContent?.trim() ?? "" }] : [];
    });
  }
  friends = friends.slice(0, MAX_FRIENDS);
  const replies = await Promise.all(chunk(friends.map((f) => f.id), 100).map((ids) =>
    rbx<unknown>(PRESENCE_URL, { method: "POST", body: { userIds: ids }, ttl: 20_000, retry429: false }).catch(() => null)));
  ctx.friends = new Map(friends.map((f) => [f.id, f]));
  ctx.presence = presenceMap(replies);
  ctx.at = Date.now();
  ctx.loaded = true;
}

// ── "who's playing what" ─────────────────────────────────────────────────────
function avatarFor(id: number, name: string): HTMLElement {
  const src = httpsOnly(document.querySelector<HTMLElement>(`${CAROUSEL} ${TILE} a[href*="/users/${id}/"] img`)?.getAttribute("src"));
  return src ? h("img", { src, alt: "", loading: "lazy" }) : h("div", { class: "rx-hm-ph" }, (name[0] ?? "?").toUpperCase());
}
function playingBody(groups: PlayingGroup[]): Node[] {
  if (!groups.length) return [h("div", { class: "rx-hm-muted rx-hm-note" }, "No friends are in a game right now.")];
  return groups.map((g) => h("div", { class: "rx-hm-group" },
    g.gameUrl ? h("a", { href: g.gameUrl }, g.name) : h("a", { href: "#", onclick: (e: Event) => e.preventDefault() }, g.name),
    h("div", { class: "rx-hm-friends" }, g.friends.map((f) => h("div", { class: "rx-hm-f" },
      avatarFor(f.id, f.displayName),
      h("div", { class: "rx-hm-n" }, h("a", { href: `/users/${f.id}/profile` }, f.displayName), f.name && h("span", null, `@${f.name}`)),
      f.join ? h("a", { class: "rx-join", href: f.join, title: "Open the Roblox app on this friend's server" }, "Join")
        : h("span", { class: "rx-hm-muted", title: "This friend's server is private or Roblox did not share it" }, "No join info"))))));
}

function buildPlaying(ctx: Ctx, refresh: () => Promise<void>): { el: HTMLElement; update: () => void } {
  const count = h("span", { class: "rx-hm-count" });
  const body = h("div");
  const btn = h("button", { type: "button", class: "rx-hm-btn" }, "Refresh");
  btn.addEventListener("click", async () => { btn.disabled = true; btn.textContent = "Refreshing..."; await refresh().catch(() => {}); btn.disabled = false; btn.textContent = "Refresh"; });
  const el = h("section", { class: "rx-hm-card", "data-rx": "playing", hidden: true },
    h("div", { class: "rx-hm-head" }, h("h3", null, "Friends playing now", count), btn), body);
  const update = () => {
    const groups = groupPlaying([...ctx.friends.values()], ctx.presence);
    const n = groups.reduce((a, g) => a + g.friends.length, 0);
    count.textContent = n ? `${n} in ${groups.length} game${groups.length === 1 ? "" : "s"}` : "";
    body.replaceChildren(...playingBody(groups));
    el.hidden = false;
  };
  return { el, update };
}

// ── quick privacy (STATE-CHANGING) ───────────────────────────────────────────
function buildPrivacy(): HTMLElement {
  let all: PrivacySetting[] | null = null;
  let openKey: PrivacyKey | null = null;
  const panel = h("div");
  const bar = h("div", { class: "rx-hm-bar" });
  const note = (text: string, bad = false) => h("div", { class: `rx-hm-note${bad ? " rx-bad" : ""}` }, text);
  const btns = new Map<PrivacyKey, HTMLButtonElement>();

  async function load(force = false) {
    if (all && !force) return all;
    const res = await rbx<unknown>(`${SETTINGS_URL}/settings-and-options`, { ttl: 0, retry429: false });
    all = parsePrivacy(res);
    return all;
  }
  function labels() {
    for (const [k, b] of btns) {
      const cur = all?.find((s) => s.key === k)?.current;
      b.textContent = `${k === "whoCanJoinMeInExperiences" ? "Who can join me" : "Who sees me online"}${cur ? `: ${privacyLabel(cur)}` : ""}`;
    }
  }
  async function show(key: PrivacyKey) {
    if (openKey === key) { openKey = null; panel.replaceChildren(); return; }
    openKey = key;
    panel.replaceChildren(note("Loading your current setting..."));
    let settings: PrivacySetting[];
    try { settings = await load(true); } catch { panel.replaceChildren(note("Could not read your privacy settings (are you logged in?). Nothing was changed.", true)); return; }
    labels();
    const me = settings.find((s) => s.key === key);
    if (!me) { panel.replaceChildren(note("Roblox did not return this setting. Nothing was changed.", true)); return; }
    const other = settings.find((s) => s.key !== key);
    const opts = selectable(me, other);
    panel.replaceChildren(
      h("div", { class: "rx-hm-note" }, `${settingTitle(key)} (now: ${privacyLabel(me.current)}). Pick an option; you will be asked to confirm before anything changes.`),
      h("div", { class: "rx-hm-opts" }, opts.map((o) => h("button", {
        type: "button", class: `rx-hm-btn${o.value === me.current ? " rx-cur" : ""}`, disabled: o.value === me.current,
        onclick: () => confirmChange(key, o.value),
      }, o.label + (o.value === me.current ? " (current)" : "")))));
  }
  function confirmChange(key: PrivacyKey, to: string) {
    const plan = planPrivacy(key, to, all ?? []);
    if (!plan.length) return;
    const yes = h("button", { type: "button", class: "rx-hm-btn rx-hm-danger" }, "Change my Roblox setting");
    const no = h("button", { type: "button", class: "rx-hm-btn" }, "Cancel");
    const box = h("div", { class: "rx-hm-confirm", role: "alertdialog", "aria-label": "Confirm privacy change" },
      h("div", null, "This changes your Roblox account:"),
      h("ul", null, plan.map((c) => h("li", null, `${settingTitle(c.key)}: ${privacyLabel(c.from)} → ${privacyLabel(c.to)}`))),
      yes, " ", no);
    no.addEventListener("click", () => { box.remove(); });
    yes.addEventListener("click", async () => {
      yes.disabled = no.disabled = true;
      try { await apply(plan); box.replaceChildren(note("Saved.")); openKey = null; labels(); }
      catch (e) { box.replaceChildren(note(`Roblox refused the change (${(e as { status?: number })?.status ?? "network error"}). Some of it may have applied; check your Roblox privacy settings.`, true)); void load(true).then(labels).catch(() => {}); }
    });
    panel.querySelector(".rx-hm-confirm")?.remove();
    panel.append(box);
    yes.focus();
  }
  async function apply(plan: Change[]) {
    for (const c of plan) { // STATE-CHANGING: only ever reached from the confirm button above
      await rbx<unknown>(SETTINGS_URL, { method: "POST", body: { [c.key]: c.to }, ttl: 0, retry429: false });
      const s = all?.find((x) => x.key === c.key);
      if (s) s.current = c.to;
    }
  }
  for (const [key, label] of [["whoCanJoinMeInExperiences", "Who can join me"], ["whoCanSeeMyOnlineStatus", "Who sees me online"]] as [PrivacyKey, string][]) {
    const b = h("button", { type: "button", class: "rx-hm-btn", "aria-expanded": "false", onclick: () => { void show(key).then(() => btns.forEach((x, k) => x.setAttribute("aria-expanded", String(openKey === k)))); } }, label);
    btns.set(key, b);
    bar.append(b);
  }
  return h("section", { class: "rx-hm-card", "data-rx": "privacy" }, h("div", { class: "rx-hm-head" }, h("h3", null, "Quick privacy"), bar), panel);
}

// ── games you develop ────────────────────────────────────────────────────────
function buildDevelop(): HTMLElement {
  const body = h("div");
  const toggle = h("button", { type: "button", class: "rx-hm-btn", "aria-expanded": "false" }, "Show");
  let state: "closed" | "loading" | "done" = "closed";
  let open = false;
  const el = h("section", { class: "rx-hm-card", "data-rx": "develop" }, h("div", { class: "rx-hm-head" }, h("h3", null, "Games you develop"), toggle), body);
  toggle.addEventListener("click", async () => {
    open = !open;
    toggle.textContent = open ? "Hide" : "Show";
    toggle.setAttribute("aria-expanded", String(open));
    body.hidden = !open;
    if (!open || state !== "closed") return;
    state = "loading";
    body.replaceChildren(h("div", { class: "rx-hm-note rx-hm-muted" }, "Loading..."));
    try {
      const uid = await userId();
      if (!uid) throw new Error("no user");
      const r = await rbx<{ data: unknown[] }>(`https://games.roblox.com/v2/users/${uid}/games?accessFilter=2&limit=50&sortOrder=Desc`, { ttl: 120_000 });
      const games = normalizeDevGames(r.data);
      if (!games.length) { body.replaceChildren(h("div", { class: "rx-hm-note rx-hm-muted" }, "No public experiences of yours were found.")); state = "done"; return; }
      const icons = new Map<number, string>();
      const ic = await rbx<{ data: { targetId: number; state: string; imageUrl: string | null }[] }>(
        `https://thumbnails.roblox.com/v1/games/icons?universeIds=${games.map((g) => g.universeId).join(",")}&returnPolicy=PlaceHolder&size=150x150&format=Webp&isCircular=false`, { ttl: 300_000 }).catch(() => ({ data: [] }));
      for (const d of ic.data) if (d.state === "Completed" && httpsOnly(d.imageUrl)) icons.set(d.targetId, d.imageUrl!);
      body.replaceChildren(h("div", { class: "rx-hm-dev" }, games.map((g) => h("a", { href: g.placeId ? `/games/${g.placeId}` : "#", title: g.name },
        icons.has(g.universeId) ? h("img", { src: icons.get(g.universeId), alt: "", loading: "lazy" }) : h("div", { class: "rx-hm-ph" }),
        h("span", { class: "rx-t" }, g.name), h("span", { class: "rx-v" }, `${compact(g.visits)} visits`)))));
      state = "done";
    } catch {
      body.replaceChildren(h("div", { class: "rx-hm-note rx-bad" }, "Could not load your experiences."));
      state = "closed";
    }
  });
  body.hidden = true; // collapsed by default
  return el;
}

// ── playtime strip (local data) ──────────────────────────────────────────────
async function buildPlaytime(): Promise<HTMLElement | null> {
  const today = dayKey(Date.now());
  const store = await chrome.storage.local.get(monthKeysBack(today)); // read-only
  const sum = playtimeSummary(mergeMonths(store), today);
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
const keyOf = (s: Settings) => JSON.stringify(Object.entries(s).filter(([k]) => k.startsWith("home.")));

async function mount(s: Settings) {
  unmount();
  const my = gen;
  if (!onHome()) return;
  const wantRow = s["home.usernames"] === true || s["home.status"] === true || s["home.pins"] === true || s["home.rows"] !== "1";
  const wantHost = s["home.playing"] === true || s["home.privacy"] === true || s["home.develop"] === true || s["home.playtime"] === true;
  if (!wantRow && !wantHost) return;
  injectStyle(STYLE_ID, CSS);

  const home = await waitFor<HTMLElement>(HOME, 20000);
  if (!home || my !== gen) return;
  const carousel = await waitFor<HTMLElement>(CAROUSEL, 12000);
  if (my !== gen) return;

  const ctx: Ctx = { friends: new Map(), presence: new Map(), loaded: false, at: Date.now() };
  const ctxHost = { playing: null as null | { el: HTMLElement; update: () => void } };

  // layout + pins need no network
  const list = carousel?.querySelector<HTMLElement>(LIST) ?? null;
  if (list && (s["home.rows"] === "2" || s["home.rows"] === "wrap")) list.classList.add(s["home.rows"] === "2" ? "rx-rows-2" : "rx-rows-wrap");
  if (s["home.pins"] === true) {
    const got = await chrome.storage.local.get(KEY_PINS);
    pins = normalizePins(got[KEY_PINS]);
    if (my !== gen) return;
  }
  const tiles = () => (carousel ? [...carousel.querySelectorAll<HTMLElement>(TILE)] : []);
  const decorateAll = (force = false) => tiles().forEach((t) => decorate(t, ctx, s, force));
  decorateAll();

  // one small observer on the friends row only: tiles Roblox redraws get their labels back (debounced, cached data, no network)
  if (carousel && wantRow) {
    let t: number | undefined;
    const mo = new MutationObserver(() => { clearTimeout(t); t = window.setTimeout(() => decorateAll(), 300); });
    mo.observe(carousel, { childList: true, subtree: true });
    undo.push(() => { mo.disconnect(); clearTimeout(t); });
  }

  // host panels
  let host: HTMLElement | null = null;
  if (wantHost) {
    host = h("div", { id: HOST_ID });
    const section = carousel?.closest(".friend-carousel-container") ?? carousel;
    if (section) section.insertAdjacentElement("afterend", host); else (home.querySelector(".game-home-page-container") ?? home).prepend(host);
    if (s["home.privacy"] === true) host.append(buildPrivacy());
    const refresh = async () => { await loadData(ctx); if (my !== gen) return; decorateAll(true); ctxHost.playing?.update(); };
    if (s["home.playing"] === true) { ctxHost.playing = buildPlaying(ctx, refresh); host.append(ctxHost.playing.el); }
    if (s["home.playtime"] === true) void buildPlaytime().then((el) => { if (el && my === gen && host) host.insertBefore(el, host.querySelector('[data-rx="develop"]')); }).catch(() => {});
    if (s["home.develop"] === true) host.append(buildDevelop());
  }

  // data: once, when the friends row (or the panel when there is no row) is in view
  const needData = s["home.usernames"] === true || s["home.status"] === true || s["home.playing"] === true;
  const anchor = carousel ?? host;
  if (needData && anchor) {
    undo.push(whenVisible(anchor, () => {
      void loadData(ctx).then(() => { if (my !== gen) return; decorateAll(true); ctxHost.playing?.update(); }).catch(() => {});
    }));
  }
}

async function boot() {
  const s = await loadSettings();
  lastKey = keyOf(s);
  await mount(s);
  if (!pinListener) {
    pinListener = true;
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !changes[KEY_PINS]) return;
      pins = normalizePins(changes[KEY_PINS].newValue);
      document.querySelectorAll<HTMLElement>(`${CAROUSEL} ${TILE}.rx-home-tile`).forEach((t) => { const i = tileId(t); if (i && t.querySelector(".rx-pin")) applyPin(t, i); });
    });
  }
}

void boot();
watchSettings((s) => { const k = keyOf(s); if (k !== lastKey) { lastKey = k; void mount(s); } });
