// Friend categorizing on the native Friends page (/users/friends#!/friends, setting friends.categorize; Titles: friends.titles).
// Roblox's grid (live-selectors.md "/users/friends", logged in 2026-12-16): `div.friends-content.section > ul.hlist.avatar-cards > li#<user id>.avatar-card`.
//  - Each card gets a quiet Organize button (on hover/focus, always on touch) opening a popover: Pin, Best friend, Title, categories,
//    Manage categories. The card shows a star/heart mark, the Title under the name and the category tags.
//  - A filter + sort bar above the grid. Filtering and sorting only set CSS `order` and a hide class on Roblox's own `li`s: the list is never
//    rebuilt or reordered in the DOM, so React keeps owning it. One MutationObserver on the grid only, re-applying cheaply when Roblox redraws;
//    disconnected (and everything undone) when another tab (Following, Followers, Requests) is opened.
//  - Data: the existing per-account stores (pins roxtra.friends.pins@<id>, categories/Best friend/Titles roxtra.tags.cats@<id>). Logged out: nothing.
//  - Network: none, except presence for the Online / In game filters and the Recently online sort: one batched call (100 ids each) the first
//    time one of them is used, for the cards on the page.
import { closeAnimated, h, injectStyle, waitFor } from "./dom";
import { icon } from "./icons";
import { ApiError, getFriends, rbx, unfriend } from "./api";
import { confirmDialog } from "./confirm";
import { EMPTY_TRACKING, dismissGone, forgetFriends, normalizeFriends, resolveSelection, runBulkUnfriend, updateTracking, type Tracking } from "./friends";
import { K_LASTSEEN, cleanLastSeen as cleanSeen, lastSeenText, type LastSeen } from "./notify";
import { freshViewerId, viewerId } from "./session";
import { readMineMany, writeMine } from "./userData";
import { G_FRIENDS } from "./userStores";
import { scopedKey } from "./userScope";
import { presenceMap } from "./home";
import { isPlaceholderSrc, profileId } from "./reveal";
import {
  BEST_ID, BEST_LABEL, CAT_PALETTE, EMPTY_CATS, MAX_CATS, TITLE_MAX, addCategory, categoriesOf, chunk, cleanTitle, deleteCategory, editCategory, isBest,
  setTitle, titleOf, toggleAssign, type CategoryState,
} from "./usertags";
import { catsKey, loadCats, newCatId, updateCats } from "./usertagsApi";
import { TAG_CSS, chip } from "./usertagsUi";
import { SORTS, cleanPins, countAll, isOnline, needsPresence, parseTrusted, plan, validKey, type Card, type FilterKey, type PresenceKind, type SortKey } from "./friendcat";
const justifyByClass = new Map<string, string>(); // caption class list -> the tags row alignment that matches its text-align
import type { Settings } from "./settingsCore";

const KEY_PINS = "roxtra.friends.pins";
const KEY_TRACK = "roxtra.friends.track";
// Trusted friends. UNVERIFIED (Guess): Roblox's own endpoint for the Trusted list was not checked against the live site. The answer is read
// tolerantly (parseTrusted); when the call fails or is not a list the Trusted chip says so and nothing is filtered.
const TRUSTED_URL = (uid: number) => `https://friends.roblox.com/v1/users/${uid}/trusted-friends`;
const GRID = "ul.hlist.avatar-cards";
const PRESENCE_URL = "https://presence.roblox.com/v1/presence/users";
const VIEW_KEY = "rx.fc.view"; // sessionStorage: the filter + sort chosen in this tab
const SW_NAMES = ["Grey", "Blue", "Teal", "Green", "Olive", "Orange", "Rust", "Rose", "Purple", "Indigo"]; // CAT_PALETTE, same order

export const FC_CSS = `
ul.rx-fc-grid{display:flex!important;flex-wrap:wrap}
li.rx-fc-hide{display:none!important}
.rx-fc-av{position:relative}
.rx-fc-btn{position:absolute;top:6px;right:6px;z-index:2;width:28px;height:28px;display:inline-flex;align-items:center;justify-content:center;padding:0;margin:0;border:0;border-radius:50%;cursor:pointer;background:var(--rx-surface-0);color:var(--rx-text-strong);box-shadow:var(--rx-shadow-1),inset 0 0 0 1px var(--rx-line);opacity:0;transition:opacity var(--rx-dur-1) var(--rx-ease),background-color var(--rx-dur-1) var(--rx-ease)}
.rx-fc-btn:hover{background:color-mix(in srgb,var(--rx-text-strong) 8%,var(--rx-surface-0))}
li:hover .rx-fc-btn,li:focus-within .rx-fc-btn,.rx-fc-btn[aria-expanded="true"]{opacity:1}
@media (hover:none){.rx-fc-btn{opacity:1}}
.rx-fc-marks{position:absolute;top:6px;left:6px;z-index:2;display:flex;gap:4px;pointer-events:none}
.rx-fc-mark{width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;background:var(--rx-surface-0);box-shadow:var(--rx-shadow-1),inset 0 0 0 1px var(--rx-line)}
.rx-fc-mark.rx-fc-star{color:var(--rx-warn)}
.rx-fc-mark.rx-fc-heart{color:var(--rx-neg)}
.rx-fc-title{display:block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:inherit;font-size:12px;font-weight:400;line-height:16px;color:var(--rx-text-muted)}
.rx-fc-seen{display:block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:16px;color:var(--rx-text-muted)}
.rx-fc-sel{position:absolute;left:6px;bottom:6px;z-index:3;width:24px;height:24px;margin:0;accent-color:var(--rx-neg);cursor:pointer}
ul.rx-fc-selmode li.avatar-card{cursor:pointer}
.rx-fc-tags{display:flex;flex-wrap:wrap;gap:4px;max-width:100%;margin-top:6px}
.rx-fc-tags .rx-utag{margin:0;font-size:12px;padding:0 8px;max-width:100%;overflow:hidden;text-overflow:ellipsis}
.rx-fc-tags .rx-utag.rx-fc-more{--tg:#59606b}

#rx-fc-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;margin:4px 0 14px;font:14px/1.3 var(--rx-font);color:var(--rx-text)}
#rx-fc-bar *{box-sizing:border-box}
#rx-fc-bar .rx-fc-scope{font-size:12px;color:var(--rx-text-muted);white-space:nowrap}
#rx-fc-bar .rx-fc-chips{display:flex;flex-wrap:wrap;gap:6px;flex:1 1 320px;min-width:0}
#rx-fc-bar .rx-fc-f{min-height:30px;padding:0 12px;margin:0;border:0;border-radius:var(--rx-pill);background:transparent;color:var(--rx-text);box-shadow:inset 0 0 0 1px var(--rx-line);font:inherit;font-size:13px;cursor:pointer;gap:6px}
#rx-fc-bar .rx-fc-f:hover{background:var(--rx-hover)}
#rx-fc-bar .rx-fc-f[aria-pressed="true"]{background:var(--rx-primary);color:var(--rx-on-primary);box-shadow:none}
#rx-fc-bar .rx-fc-f[aria-busy="true"]{opacity:.6;cursor:progress}
#rx-fc-bar .rx-fc-n{font-weight:400;opacity:.75;font-variant-numeric:tabular-nums}
#rx-fc-bar .rx-dot{width:8px;height:8px;border-radius:50%;flex:none}
#rx-fc-bar .rx-fc-sortl{display:inline-flex;align-items:center;gap:8px;margin-left:auto;font-size:13px;color:var(--rx-text-muted)}
#rx-fc-bar select{height:30px;padding:0 8px;margin:0;border-radius:var(--rx-r2);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:var(--rx-text-strong);font:inherit;font-size:13px;cursor:pointer}
#rx-fc-bar .rx-fc-gone{flex-basis:100%;padding:10px 12px;border-radius:var(--rx-r2);box-shadow:inset 0 0 0 1px var(--rx-neg);font-size:13px}
#rx-fc-bar .rx-fc-gone[hidden]{display:none}
#rx-fc-bar .rx-fc-gone .rx-fc-gone-row{display:flex;align-items:center;gap:8px;min-height:28px}
#rx-fc-bar .rx-fc-gone a{color:var(--rx-link);font-weight:600;text-decoration:none}
#rx-fc-bar .rx-fc-gone .rx-fc-gone-at{margin-left:auto;color:var(--rx-text-muted)}
#rx-fc-bar .rx-fc-bulk{display:flex;flex-wrap:wrap;align-items:center;gap:8px;flex-basis:100%}
#rx-fc-bar .rx-fc-bulk button,#rx-fc-bar .rx-fc-gone button{min-height:30px;padding:0 12px;margin:0;border:0;border-radius:var(--rx-r2);background:var(--rx-surface-2);color:var(--rx-text-strong);box-shadow:inset 0 0 0 1px var(--rx-line);font:inherit;font-size:13px;cursor:pointer}
#rx-fc-bar .rx-fc-bulk button[aria-pressed="true"]{background:var(--rx-primary);color:var(--rx-on-primary);box-shadow:none}
#rx-fc-bar .rx-fc-bulk .rx-fc-go{background:var(--rx-neg);color:var(--rx-on-neg);box-shadow:none;font-weight:600}
#rx-fc-bar .rx-fc-bulk button[disabled]{opacity:.45;cursor:default}
#rx-fc-bar .rx-fc-bulk-msg{font-size:13px;color:var(--rx-text-muted)}
#rx-fc-bar .rx-fc-empty{flex-basis:100%;margin:4px 0 0;font-size:13px;color:var(--rx-text-muted)}
#rx-fc-bar .rx-fc-empty[hidden]{display:none}

#rx-fc-pop{position:absolute;z-index:10000;width:272px;padding:6px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);border:1px solid var(--rx-line);box-shadow:var(--rx-shadow-2);font:14px/1.3 var(--rx-font);text-align:left;animation:rx-pop-in var(--rx-dur-2) var(--rx-ease) both}
#rx-fc-pop *{box-sizing:border-box}
#rx-fc-pop .rx-fc-head{display:flex;align-items:center;gap:6px;min-height:34px;padding:0 6px 4px 8px;font-weight:600;color:var(--rx-text-strong)}
#rx-fc-pop .rx-fc-nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-fc-pop .rx-fc-opt{display:flex;align-items:center;gap:10px;width:100%;height:36px;padding:0 10px;margin:0;border:0;border-radius:var(--rx-r2);background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
#rx-fc-pop .rx-fc-opt:hover{background:var(--rx-hover)}
#rx-fc-pop .rx-fc-opt .rx-fc-lbl{flex:1}
#rx-fc-pop .rx-fc-opt .rx-fc-ok{color:var(--rx-text-strong);visibility:hidden}
#rx-fc-pop .rx-fc-opt[aria-pressed="true"] .rx-fc-ok{visibility:visible}
#rx-fc-pop .rx-fc-opt[data-opt="pin"][aria-pressed="true"]>svg:first-child{color:var(--rx-warn)}
#rx-fc-pop .rx-fc-opt[data-opt="best"][aria-pressed="true"]>svg:first-child{color:var(--rx-neg)}
#rx-fc-pop .rx-fc-sep{height:1px;margin:6px 4px;background:var(--rx-line)}
#rx-fc-pop .rx-fc-field{padding:2px 10px 6px}
#rx-fc-pop .rx-fc-field label{display:flex;justify-content:space-between;margin:0 0 4px;font-size:12px;font-weight:400;color:var(--rx-text-muted)}
#rx-fc-pop input[type=text]{width:100%;height:32px;padding:0 10px;margin:0;border-radius:var(--rx-r2);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:var(--rx-text-strong);font:inherit}
#rx-fc-pop .rx-fc-sub{padding:4px 10px 2px;font-size:12px;color:var(--rx-text-muted)}
#rx-fc-pop .rx-fc-cats{max-height:180px;overflow:auto}
#rx-fc-pop .rx-fc-check{display:flex;align-items:center;gap:10px;height:34px;padding:0 10px;margin:0;border-radius:var(--rx-r2);font-weight:400;cursor:pointer}
#rx-fc-pop .rx-fc-check:hover{background:var(--rx-hover)}
#rx-fc-pop .rx-fc-check input{width:16px;height:16px;margin:0;flex:none;accent-color:var(--rx-primary)}
#rx-fc-pop .rx-fc-check span:last-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-fc-pop .rx-dot{width:10px;height:10px;border-radius:50%;flex:none}
#rx-fc-pop .rx-fc-none{padding:6px 10px;font-size:13px;color:var(--rx-text-muted)}
#rx-fc-pop .rx-fc-icon{width:30px;height:30px;flex:none;display:inline-flex;align-items:center;justify-content:center;padding:0;margin:0;border:0;border-radius:var(--rx-r2);background:none;color:var(--rx-text-muted);cursor:pointer}
#rx-fc-pop .rx-fc-icon:hover{background:var(--rx-hover);color:var(--rx-text-strong)}
#rx-fc-pop .rx-fc-mrow{display:flex;align-items:center;gap:6px;padding:3px 4px 3px 8px}
#rx-fc-pop .rx-fc-mrow input[type=text]{flex:1;min-width:0;height:30px}
#rx-fc-pop .rx-fc-sw{width:20px;height:20px;flex:none;padding:0;margin:0;border:0;border-radius:50%;cursor:pointer;box-shadow:inset 0 0 0 1px rgba(0,0,0,.15)}
#rx-fc-pop .rx-fc-del.rx-fc-armed{width:auto;padding:0 10px;font:inherit;font-size:12px;font-weight:600;color:var(--rx-neg);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--rx-neg) 45%,transparent)}
#rx-fc-pop .rx-fc-pal{display:flex;flex-wrap:wrap;gap:6px;padding:4px 10px 8px}
#rx-fc-pop .rx-fc-pal .rx-fc-sw{width:18px;height:18px}
#rx-fc-pop .rx-fc-new .rx-fc-pal{padding:8px 2px 2px}
#rx-fc-pop .rx-fc-pal [role=radio][aria-checked="true"]{box-shadow:0 0 0 2px var(--rx-surface-1),0 0 0 4px var(--rx-text-strong)}
#rx-fc-pop .rx-fc-new{margin-top:6px;padding:8px 8px 4px;border-top:1px solid var(--rx-line)}
#rx-fc-pop .rx-fc-newrow{display:flex;gap:6px}
#rx-fc-pop .rx-fc-newrow input{flex:1;min-width:0}
#rx-fc-pop .rx-fc-add{height:32px;padding:0 14px;margin:0;border:0;border-radius:var(--rx-r2);background:var(--rx-primary);color:var(--rx-on-primary);font:inherit;font-weight:600;cursor:pointer}
#rx-fc-pop .rx-fc-add[disabled]{opacity:.5;cursor:default}
#rx-fc-pop .rx-fc-err{padding:4px 2px 0;font-size:12px;color:var(--rx-neg)}
#rx-fc-pop .rx-fc-err:empty{display:none}
`;

// ── card reading ─────────────────────────────────────────────────────────────
const cardId = (li: HTMLElement): number | null =>
  (/^[1-9]\d{0,14}$/.test(li.id) ? Number(li.id) : profileId(li.querySelector("a.avatar-card-link")?.getAttribute("href")));
const nameEl = (li: HTMLElement) => li.querySelector<HTMLElement>("a.rx-rv-link") ?? li.querySelector<HTMLElement>("a.avatar-name") ?? li.querySelector<HTMLElement>(".avatar-name");
const nameOf = (li: HTMLElement): string => nameEl(li)?.textContent?.trim() || `User ${li.id}`;
const isBannedCard = (li: HTMLElement): boolean =>
  li.hasAttribute("data-rx-rv") || !!li.querySelector(".avatar-card-container.disabled, .icon-blocked, [data-rx-rv-unclass]")
  || [...li.querySelectorAll("img")].some((i) => isPlaceholderSrc(i.getAttribute("src")));
const bulkWanted = (s: Settings): boolean => !!s["friends.bulkUnfriend"];
const noticeWanted = (s: Settings): boolean => !!s["friends.unfriendNotice"];
const onFriendsTab = (): boolean => { const x = location.hash; return x === "" || x === "#" || /^#!\/friends(?:[/?]|$)/i.test(x); };

type St = {
  viewer: number; pins: number[]; cats: CategoryState; presence: Map<number, PresenceKind> | null; trusted: Set<number> | null; key: FilterKey; sort: SortKey; titles: boolean;
  lastSeen: LastSeen; seenOn: boolean;
};

export async function startCategorize(s: Settings): Promise<void> {
  const viewer = await viewerId();
  if (!viewer) return; // per account: logged out there is nothing to show and nothing is saved
  injectStyle("roxtra-tags", TAG_CSS);
  injectStyle("rx-fc-style", FC_CSS);
  const st: St = { viewer, pins: [], cats: EMPTY_CATS, presence: null, trusted: null, key: "all", sort: "pinned", titles: s["friends.titles"] !== false, lastSeen: {}, seenOn: s["friends.lastSeen"] !== false };
  // Bulk unfriend and the "no longer friends" notice live on this grid now (they used to be tabs of the floating panel). Same stores, same confirm.
  const bulkOn = bulkWanted(s), noticeOn = noticeWanted(s);
  try { const v = JSON.parse(sessionStorage.getItem(VIEW_KEY) ?? "null"); if (v) { st.key = v.key; st.sort = SORTS.some((x) => x.key === v.sort) ? v.sort : "pinned"; } } catch { /* no view saved */ }
  const lsk = scopedKey(K_LASTSEEN, viewer);
  const [mine, cats, seenGot] = await Promise.all([readMineMany(G_FRIENDS, [KEY_PINS, KEY_TRACK]), loadCats(viewer), st.seenOn && lsk ? chrome.storage.local.get(lsk) : Promise.resolve({} as Record<string, unknown>)]);
  st.pins = cleanPins(mine[KEY_PINS]); st.cats = cats; st.key = validKey(st.key, st.cats);
  let tracking: Tracking = (mine[KEY_TRACK] as Tracking | undefined) ?? EMPTY_TRACKING;
  if (lsk) st.lastSeen = cleanSeen(seenGot[lsk]);
  const bulk = { on: false, sel: new Set<number>(), busy: 0, removed: new Set<number>(), msg: "" };
  let friendsList: ReturnType<typeof normalizeFriends> | null = null;
  const cardNames = new Map<number, string>();
  let note = ""; // one line under the bar (Trusted could not load...)
  const saveView = () => { try { sessionStorage.setItem(VIEW_KEY, JSON.stringify({ key: st.key, sort: st.sort })); } catch { /* storage blocked */ } };

  // other tabs, the Home row and profiles write the same stores: follow them (no request)
  const pk = scopedKey(KEY_PINS, viewer), ck = catsKey(viewer);
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local") return;
    if (pk && ch[pk]) st.pins = cleanPins(ch[pk].newValue);
    if (lsk && ch[lsk]) { st.lastSeen = cleanSeen(ch[lsk].newValue); schedule(); }
    if (ck && ch[ck]) void loadCats(viewer).then((c) => { st.cats = c; schedule(); refreshPop(); });
    if ((pk && ch[pk]) || (ck && ch[ck])) { schedule(); refreshPop(); }
  });

  // ── presence: only for Online / In game / Recently online, one batched call per 100 unknown ids ──
  const asked = new Set<number>();
  async function ensurePresence(ids: number[]): Promise<void> {
    const need = ids.filter((i) => !asked.has(i));
    if (!need.length) return;
    need.forEach((i) => asked.add(i));
    const replies = await Promise.all(chunk(need, 100).map((b) =>
      rbx<unknown>(PRESENCE_URL, { method: "POST", body: { userIds: b }, ttl: 20_000, retry429: false }).catch(() => { b.forEach((i) => asked.delete(i)); return null; })));
    const next = new Map(st.presence ?? []);
    for (const [id, p] of presenceMap(replies)) next.set(id, p.kind);
    st.presence = next;
  }

  /** Trusted friends: one call, the first time the Trusted filter is used. False when it could not be read (nothing is filtered then). */
  async function ensureTrusted(): Promise<boolean> {
    if (st.trusted) return true;
    try { st.trusted = parseTrusted(await rbx<unknown>(TRUSTED_URL(st.viewer), { private: true, ttl: 60_000, retry429: false })); } catch { st.trusted = null; }
    return !!st.trusted;
  }

  // ── grid: attach / detach / apply ──
  let cur: { ul: HTMLElement; mo: MutationObserver; bar: HTMLElement; flexed: boolean; onPick: (e: MouseEvent) => void } | null = null;
  let attempt = 0, frame = 0;
  const schedule = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; apply(); }); };
  const mine_ = (n: Node) => n.nodeType === 1 && [...(n as Element).classList].some((c) => c.startsWith("rx-"));
  const ours = (r: MutationRecord) => (r.target instanceof Element && !!r.target.closest(".rx-fc-tags,.rx-fc-marks,.rx-fc-title,.rx-fc-seen,.rx-fc-sel,.rx-fc-btn,.rx-rv-meta"))
    || (r.type === "childList" && [...r.addedNodes, ...r.removedNodes].every(mine_));

  async function route() {
    if (!onFriendsTab()) { detach(); return; }
    if (cur?.ul.isConnected) { schedule(); return; }
    detach();
    const my = ++attempt;
    const ul = await waitFor<HTMLElement>(GRID, 20000);
    if (!ul || my !== attempt || !onFriendsTab() || cur) return;
    attach(ul);
  }

  function attach(ul: HTMLElement) {
    const d = getComputedStyle(ul).display;
    const flexed = !d.includes("flex") && !d.includes("grid"); // CSS order needs a flex/grid list
    if (flexed) ul.classList.add("rx-fc-grid");
    const bar = buildBar();
    ul.before(bar);
    // Roblox can mount or remove its filter header without touching the grid.
    const mo = new MutationObserver((recs) => {
      if (recs.some((r) => ul.contains(r.target) ? !ours(r) : !bar.contains(r.target))) schedule();
    });
    mo.observe(ul.closest(".friends-content") ?? ul, {
      childList: true, subtree: true, characterData: true, attributeFilter: ["aria-pressed", "hidden", "disabled", "id", "href"],
    });
    // while "Select friends" is on, a click on a card ticks it instead of opening the profile
    const onPick = (e: MouseEvent) => {
      const tg = e.target as Element | null;
      const li = bulk.on ? tg?.closest<HTMLElement>("li.avatar-card") : null;
      if (!li || tg?.closest(".rx-fc-btn,.rx-fc-sel")) return;
      const id = cardId(li);
      if (!id) return;
      e.preventDefault(); e.stopPropagation();
      if (bulk.sel.has(id)) bulk.sel.delete(id); else bulk.sel.add(id);
      apply();
    };
    ul.addEventListener("click", onPick, true);
    cur = { ul, mo, bar, flexed, onPick };
    apply();
    void loadTracking();
  }

  function detach() {
    attempt++;
    closePop(false);
    if (!cur) return;
    const { ul, mo, bar, onPick } = cur;
    ul.removeEventListener("click", onPick, true);
    cur = null;
    mo.disconnect();
    bar.remove();
    ul.classList.remove("rx-fc-grid");
    ul.querySelectorAll<HTMLElement>(":scope > li").forEach((li) => { li.style.removeProperty("order"); li.classList.remove("rx-fc-hide"); });
    ul.classList.remove("rx-fc-selmode");
    bulk.on = false; bulk.sel.clear();
    ul.querySelectorAll(".rx-fc-btn,.rx-fc-marks,.rx-fc-title,.rx-fc-seen,.rx-fc-sel,.rx-fc-tags").forEach((n) => n.remove());
    ul.querySelectorAll(".rx-fc-av").forEach((n) => n.classList.remove("rx-fc-av"));
  }

  const data = () => ({ pins: st.pins, cats: st.cats, presence: st.presence, trusted: st.trusted });

  function apply() {
    if (!cur) return;
    if (!cur.ul.isConnected) { void route(); return; }
    const content = cur.ul.closest(".friends-content");
    const nativeTrusted = [...content?.querySelectorAll<HTMLButtonElement>(".container-header > .chip-filters-container > button[aria-pressed]:enabled") ?? []]
      .find((b) => b.textContent?.trim() === "Trusted" && b.checkVisibility({ visibilityProperty: true }));
    if (nativeTrusted) {
      if (document.activeElement === barChips.querySelector('[data-key="trusted"]')) nativeTrusted.focus();
      note = "";
      if (st.key === "trusted") { st.key = "all"; saveView(); }
    }
    const lis = [...cur.ul.querySelectorAll<HTMLElement>(":scope > li.avatar-card")];
    const cards: Card[] = [];
    const byId = new Map<number, HTMLElement>();
    lis.forEach((li, idx) => {
      const id = cardId(li);
      if (!id || byId.has(id)) return;
      byId.set(id, li);
      const name = nameOf(li);
      cardNames.set(id, name);
      cards.push({ id, name, idx, banned: isBannedCard(li) });
      decorate(li, id, name);
    });
    st.key = validKey(st.key, st.cats);
    if (st.key === "trusted" && !st.trusted) st.key = "all"; // a Trusted view restored from this tab's memory waits for its one call
    if (needsPresence(st.key, st.sort) && cards.some((c) => !asked.has(c.id))) void ensurePresence(cards.map((c) => c.id)).then(schedule);
    const p = plan(cards, data(), st.key, st.sort);
    for (const [id, li] of byId) {
      const o = String(p.order.get(id) ?? 0);
      if (li.style.order !== o) li.style.order = o;
      const hide = p.hidden.has(id) || bulk.removed.has(id);
      if (li.classList.contains("rx-fc-hide") !== hide) li.classList.toggle("rx-fc-hide", hide);
    }
    updateBar(cards, cards.filter((c) => !p.hidden.has(c.id) && !bulk.removed.has(c.id)).length, !!nativeTrusted);
    updateBulk();
  }

  // ── one card ──
  function decorate(li: HTMLElement, id: number, name: string) {
    const av = li.querySelector<HTMLElement>(".avatar-card-fullbody, .avatar") ?? li.querySelector<HTMLElement>(".avatar-card-container") ?? li;
    if (!av.classList.contains("rx-fc-av")) av.classList.add("rx-fc-av");
    if (pop && pop.id !== id && li.contains(pop.anchor)) closePop(false);
    let btn = av.querySelector<HTMLButtonElement>(":scope > .rx-fc-btn");
    if (!btn) {
      btn = h("button", { type: "button", class: "rx-fc-btn", "aria-haspopup": "dialog", "aria-expanded": "false", "data-id": id }, icon("tag", 16));
      const b = btn;
      b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); openPop(b, Number(b.dataset.id)); });
      av.append(btn);
    }
    if (btn.dataset.id !== String(id)) btn.dataset.id = String(id);
    const lbl = `Organize ${name}: pin, best friend, title, categories`;
    if (btn.getAttribute("aria-label") !== lbl) { btn.setAttribute("aria-label", lbl); btn.title = "Organize"; }

    // star / heart marks
    const pinned = st.pins.includes(id), best = isBest(st.cats, id);
    const mk = `${pinned ? "p" : ""}${best ? "b" : ""}`;
    let marks = av.querySelector<HTMLElement>(":scope > .rx-fc-marks");
    if (!mk) marks?.remove();
    else if (marks?.dataset.k !== mk) {
      const next = h("div", { class: "rx-fc-marks", "data-k": mk },
        pinned ? h("span", { class: "rx-fc-mark rx-fc-star", title: "Pinned" }, icon("star-filled", 12)) : null,
        best ? h("span", { class: "rx-fc-mark rx-fc-heart", title: BEST_LABEL }, icon("heart-filled", 12)) : null);
      if (marks) marks.replaceWith(next); else av.append(next);
      marks = next;
    }

    // Title under the name (plain text)
    const t = st.titles ? titleOf(st.cats, id) : "";
    let te = li.querySelector<HTMLElement>(".rx-fc-title");
    if (!t) te?.remove();
    else {
      if (!te) te = h("div", { class: "rx-fc-title" });
      if (te.textContent !== t) { te.textContent = t; te.title = t; }
      const n = li.querySelector<HTMLElement>(".avatar-name-container") ?? li.querySelector<HTMLElement>(".avatar-name:not(.rx-rv-link)") ?? nameEl(li);
      let after: Element | null = n;
      if (after?.nextElementSibling?.matches("a.rx-rv-link")) after = after.nextElementSibling;
      if (after && after.nextElementSibling !== te) after.after(te);
      else if (!after && !te.isConnected) (li.querySelector(".avatar-card-caption") ?? li).append(te);
    }

    // category tags after the labels (at most 2 + "+N")
    const cs = categoriesOf(st.cats, id);
    const tk = cs.map((c) => `${c.id}:${c.name}:${c.color}`).join("|");
    let tags = li.querySelector<HTMLElement>(".rx-fc-tags");
    if (!cs.length) tags?.remove();
    else {
      if (!tags || tags.dataset.k !== tk) {
        const shown = cs.slice(0, 2), rest = cs.slice(2);
        const next = h("div", { class: "rx-fc-tags", "data-k": tk },
          ...shown.map((c) => chip({ key: `cat:${c.id}`, label: c.name, color: c.color, tooltip: `Your category: ${c.name}` })),
          rest.length ? h("span", { class: "rx-utag rx-fc-more", title: rest.map((c) => c.name).join(", ") }, `+${rest.length}`) : null);
        if (tags) tags.replaceWith(next);
        tags = next;
      }
      const labs = [...li.querySelectorAll<HTMLElement>(".avatar-card-label")].filter((l) => ![...l.classList].some((c) => c.startsWith("rx-")) && !l.closest(".rx-rv-meta"));
      let after: Element | null = labs[labs.length - 1] ?? li.querySelector(".rx-fc-title") ?? nameEl(li);
      while (after?.nextElementSibling?.matches(".rx-rv-meta")) after = after.nextElementSibling;
      if (after && after.nextElementSibling !== tags) after.after(tags);
      else if (!after && !tags.isConnected) (li.querySelector(".avatar-card-caption") ?? li).append(tags);
      // line the tags up like Roblox's own caption text (left or centred), measured once per rebuilt row
      if (!tags.style.justifyContent && tags.parentElement) {
        const cls = tags.parentElement.className; // every card's caption has the same classes, so the style is read once per kind of parent, not once per card
        let j = justifyByClass.get(cls);
        if (!j) {
          const ta = getComputedStyle(tags.parentElement).textAlign;
          j = /center/.test(ta) ? "center" : /right|end/.test(ta) ? "flex-end" : "flex-start";
          justifyByClass.set(cls, j);
        }
        tags.style.justifyContent = j;
      }
    }

    // "Seen 3 h ago": recorded by the Notifications presence check for watched friends (pinned ones too); shown unless they are online right now
    let se = li.querySelector<HTMLElement>(".rx-fc-seen");
    const txt = st.seenOn && !(st.presence && isOnline(st.presence.get(id))) ? lastSeenText(st.lastSeen[String(id)], Date.now()) : "";
    if (!txt) se?.remove();
    else {
      if (!se) se = h("div", { class: "rx-fc-seen" });
      if (se.textContent !== txt) { se.textContent = txt; se.title = "From the last time the Notifications check saw them online"; }
      const after: Element | null = li.querySelector(".rx-fc-title") ?? (() => {
        const n = li.querySelector<HTMLElement>(".avatar-name-container") ?? li.querySelector<HTMLElement>(".avatar-name:not(.rx-rv-link)") ?? nameEl(li);
        return n?.nextElementSibling?.matches("a.rx-rv-link") ? n.nextElementSibling : n;
      })();
      if (after && after.nextElementSibling !== se) after.after(se);
      else if (!after && !se.isConnected) (li.querySelector(".avatar-card-caption") ?? li).append(se);
    }

    // bulk unfriend: a checkbox on the card while "Select friends" is on
    let cb = av.querySelector<HTMLInputElement>(":scope > .rx-fc-sel");
    if (!bulk.on) cb?.remove();
    else {
      if (!cb) {
        cb = h("input", { type: "checkbox", class: "rx-fc-sel" });
        const c = cb;
        c.addEventListener("click", (e) => e.stopPropagation());
        c.addEventListener("change", () => { const n = Number(c.dataset.id); if (c.checked) bulk.sel.add(n); else bulk.sel.delete(n); updateBulk(); });
        av.append(c);
      }
      if (cb.dataset.id !== String(id)) cb.dataset.id = String(id);
      cb.setAttribute("aria-label", `Select ${name}`);
      if (cb.checked !== bulk.sel.has(id)) cb.checked = bulk.sel.has(id);
    }
  }

  // ── filter + sort bar ──
  let barSig = "";
  let barChips: HTMLElement, barEmpty: HTMLElement, barSort: HTMLSelectElement;
  function buildBar(): HTMLElement {
    barSig = "";
    barChips = h("div", { class: "rx-fc-chips", role: "group", "aria-label": "Show" });
    barSort = h("select", { class: "rx-fc-sort", "aria-label": "Sort friends" }, ...SORTS.map((x) => h("option", { value: x.key, selected: st.sort === x.key }, x.label)));
    barSort.addEventListener("change", () => { void choose(st.key, barSort.value as SortKey); });
    barEmpty = h("div", { class: "rx-fc-empty", role: "status", hidden: true });
    barGone = h("div", { class: "rx-fc-gone", hidden: true, role: "status" });
    barBulk = h("div", { class: "rx-fc-bulk", hidden: true });
    if (bulkOn) {
      selBtn = h("button", { type: "button", class: "rx-fc-selbtn", "aria-pressed": "false", onclick: () => toggleBulk() }, "Select friends to remove");
      goBtn = h("button", { type: "button", class: "rx-fc-go", disabled: true, onclick: () => void confirmBulk() }, "Unfriend selected");
      clrBtn = h("button", { type: "button", class: "rx-fc-clear", onclick: () => { bulk.sel.clear(); apply(); } }, "Clear");
      bulkMsg = h("span", { class: "rx-fc-bulk-msg", role: "status" });
      barBulk.append(selBtn, goBtn, clrBtn, bulkMsg);
      barBulk.hidden = false;
    }
    // Roblox lists friends a page at a time and the chips count the cards on the page, not the header's total (owner 2026-12-19)
    return h("div", { id: "rx-fc-bar" }, barGone, h("span", { class: "rx-fc-scope" }, "On this page"), barChips, h("label", { class: "rx-fc-sortl" }, "Sort", barSort), barBulk, barEmpty);
  }

  // ── "no longer friends": the saved list from your last visits, shown above the bar ──
  let barGone: HTMLElement, barBulk: HTMLElement, selBtn: HTMLButtonElement, goBtn: HTMLButtonElement, clrBtn: HTMLButtonElement, bulkMsg: HTMLElement;
  let trackLoaded = false;
  const saveTracking = () => writeMine(KEY_TRACK, tracking).catch(() => false);
  function renderGone() {
    if (!barGone) return;
    if (!noticeOn || !tracking.gone.length) { barGone.hidden = true; barGone.replaceChildren(); return; }
    barGone.hidden = false;
    barGone.replaceChildren(h("strong", null, "No longer friends"), ...tracking.gone.map((g) => h("div", { class: "rx-fc-gone-row" },
      h("a", { href: `/users/${g.id}/profile`, target: "_blank" }, g.name || `User ${g.id}`),
      h("span", { class: "rx-fc-gone-at" }, new Date(g.at).toLocaleDateString()),
      h("button", { type: "button", title: "Dismiss", onclick: async () => { tracking = dismissGone(tracking, g.id); await saveTracking(); renderGone(); } }, "Dismiss"))));
  }
  /** One friends-list request per page visit (the same call the old panel made when opened); compares it with the saved snapshot. */
  async function loadTracking() {
    if (!noticeOn && !bulkOn) return;
    renderGone();
    if (trackLoaded) return;
    trackLoaded = true;
    try {
      friendsList = normalizeFriends((await getFriends(st.viewer)).data ?? []);
      if (noticeOn) { tracking = updateTracking(tracking, friendsList, Date.now()); await saveTracking(); renderGone(); }
    } catch { trackLoaded = false; /* try again on the next visit to the tab */ }
  }

  // ── bulk unfriend: select cards, confirm exactly who, then one at a time (runBulkUnfriend: spaced calls, 429 back-off, stops on 401) ──
  function toggleBulk() {
    bulk.on = !bulk.on;
    if (!bulk.on) bulk.sel.clear();
    bulk.msg = "";
    cur?.ul.classList.toggle("rx-fc-selmode", bulk.on);
    apply();
  }
  function updateBulk() {
    if (!bulkOn || !selBtn) return;
    selBtn.setAttribute("aria-pressed", String(bulk.on));
    selBtn.textContent = bulk.on ? "Done selecting" : "Select friends to remove";
    goBtn.hidden = clrBtn.hidden = !bulk.on;
    goBtn.disabled = bulk.sel.size === 0 || bulk.busy > 0;
    goBtn.textContent = bulk.sel.size ? `Unfriend selected (${bulk.sel.size})` : "Unfriend selected";
    if (bulkMsg.textContent !== bulk.msg) bulkMsg.textContent = bulk.msg;
  }
  async function confirmBulk() {
    if (!bulk.sel.size || bulk.busy) return;
    try { friendsList ??= normalizeFriends((await getFriends(st.viewer)).data ?? []); } catch { bulk.msg = "Could not load your friends list. Try again."; updateBulk(); return; }
    const who = resolveSelection(friendsList, bulk.sel); // only people who really are on your friends list, in list order
    if (!who.length) { bulk.msg = "Nobody selected is on your friends list."; updateBulk(); return; }
    const nameFor = (f: { id: number; name: string; displayName: string }) => cardNames.get(f.id) ?? (f.displayName && f.displayName !== f.name ? `${f.displayName} (@${f.name})` : f.displayName || f.name || `User ${f.id}`);
    const ok = await confirmDialog({
      title: `Remove ${who.length} friend${who.length === 1 ? "" : "s"}?`, confirm: `Yes, unfriend ${who.length}`, danger: true,
      body: [`This cannot be undone from here. You would have to send a new friend request to each person.`, h("ul", null, ...who.map((f) => h("li", null, nameFor(f))))],
    });
    if (!ok) return;
    bulk.busy++;
    bulk.msg = `Unfriending 0/${who.length}…`; updateBulk();
    const res = await runBulkUnfriend(who.map((f) => f.id), async (id) => {
      if (await freshViewerId() !== st.viewer || !cur) throw new ApiError(401, "Account or page changed");
      return unfriend(id, st.viewer);
    }, {
      onProgress: (d, n) => { bulk.msg = `Unfriending ${d}/${n}…`; updateBulk(); },
      stopped: () => !cur,   // leaving the Friends tab stops the run
    });
    bulk.busy = Math.max(0, bulk.busy - 1);
    const gone = new Set(res.done);
    friendsList = friendsList.filter((f) => !gone.has(f.id));
    res.done.forEach((id) => { bulk.sel.delete(id); bulk.removed.add(id); });
    tracking = forgetFriends(tracking, res.done);
    if (noticeOn) await saveTracking();
    bulk.msg = `Removed ${res.done.length}.` + (res.failed.length ? ` Failed: ${res.failed.length}.` : "") + (res.skipped.length ? ` Skipped: ${res.skipped.length} (stopped).` : "") + (res.done.length ? " Reload the page to refresh Roblox's list." : "");
    renderGone(); apply();
  }

  /** Switches filter/sort. A presence filter or sort waits for its one presence call, so the grid never flashes empty. */
  async function choose(key: FilterKey, sort: SortKey, btn?: HTMLElement) {
    if (needsPresence(key, sort) && cur) {
      const ids = [...cur.ul.querySelectorAll<HTMLElement>(":scope > li.avatar-card")].map(cardId).filter((x): x is number => !!x);
      if (ids.some((i) => !asked.has(i))) {
        btn?.setAttribute("aria-busy", "true"); barSort.disabled = true;
        await ensurePresence(ids);
        btn?.removeAttribute("aria-busy"); barSort.disabled = false;
      }
    }
    note = "";
    if (key === "trusted" && !st.trusted) {
      btn?.setAttribute("aria-busy", "true");
      const ok = await ensureTrusted();
      btn?.removeAttribute("aria-busy");
      if (!ok) { note = "Could not load your Trusted friends from Roblox."; key = st.key === "trusted" ? "all" : st.key; }
    }
    st.key = key; st.sort = sort; saveView();
    if (barSort.value !== sort) barSort.value = sort;
    apply();
  }

  function updateBar(cards: Card[], shown: number, nativeTrusted: boolean) {
    const n = countAll(cards, data());
    const items: { key: FilterKey; label: string; ic?: "star" | "heart"; dot?: string; show: boolean }[] = [
      { key: "all", label: "All", show: true },
      { key: "pinned", label: "Pinned", ic: "star", show: true },
      { key: "best", label: "Best friends", ic: "heart", show: true },
      ...st.cats.defs.map((d) => ({ key: `cat:${d.id}` as FilterKey, label: d.name, dot: d.color, show: true })),
      { key: "trusted", label: "Trusted", show: !nativeTrusted },
      { key: "online", label: "Online", show: true },
      { key: "ingame", label: "In game", show: true },
      { key: "banned", label: "Banned", show: !!n.banned || st.key === "banned" },
    ];
    const sig = JSON.stringify([st.key, items.filter((i) => i.show).map((i) => [i.key, i.label, i.dot, n[i.key]])]);
    if (sig !== barSig) {
      barSig = sig;
      const had = (document.activeElement as HTMLElement | null)?.closest?.(".rx-fc-f")?.getAttribute("data-key");
      barChips.replaceChildren(...items.filter((i) => i.show).map((i) => {
        const b = h("button", { type: "button", class: "rx-chip rx-fc-f", "data-key": i.key, "aria-pressed": String(st.key === i.key) },
          i.ic ? icon(i.ic, 14) : i.dot ? h("span", { class: "rx-dot", style: { background: i.dot } }) : null,
          h("span", { class: "rx-fc-fl" }, i.label),
          n[i.key] !== undefined ? h("span", { class: "rx-fc-n" }, String(n[i.key])) : null);
        b.addEventListener("click", () => { void choose(i.key, st.sort, b); });
        return b;
      }));
      if (had) barChips.querySelector<HTMLElement>(`[data-key="${CSS.escape(had)}"]`)?.focus();
    }
    const msg = note ? note : cards.length && !shown ? (st.key === "online" || st.key === "ingame") && !st.presence ? "Checking who is online…" : "No friends on this page match this filter." : "";
    if (barEmpty.textContent !== msg) barEmpty.textContent = msg;
    barEmpty.hidden = !msg;
  }

  // ── saving ──
  async function flipPin(id: number) {
    const fresh = cleanPins((await readMineMany(G_FRIENDS, [KEY_PINS]))[KEY_PINS]); // re-read: Home or another tab may have changed it
    const next = fresh.includes(id) ? fresh.filter((p) => p !== id) : [...fresh, id];
    if (await writeMine(KEY_PINS, next)) st.pins = next;
    apply();
  }
  async function editCats(fn: (c: CategoryState) => CategoryState) {
    const next = await updateCats(viewer, fn);
    if (next) st.cats = next;
    apply();
  }

  // ── popover ──
  let pop: { el: HTMLElement; anchor: HTMLElement; id: number; view: "main" | "manage"; cleanup: () => void; commit: () => void } | null = null;

  function closePop(focusBack: boolean) {
    if (!pop) return;
    const p = pop;
    pop = null;
    p.commit();
    p.cleanup();
    p.anchor.setAttribute("aria-expanded", "false");
    closeAnimated(p.el, { remove: true });
    if (focusBack && p.anchor.isConnected) p.anchor.focus();
  }
  function refreshPop() { if (pop && !pop.el.contains(document.activeElement)) render(); else if (pop) syncPressed(); }

  function openPop(anchor: HTMLElement, id: number) {
    if (pop && pop.id === id && pop.anchor === anchor) { closePop(true); return; }
    closePop(false);
    const li = anchor.closest<HTMLElement>("li");
    const el = h("div", { id: "rx-fc-pop", role: "dialog", "aria-label": `Organize ${li ? nameOf(li) : "friend"}` });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closePop(true); return; }
      if (e.key !== "Tab") return;
      const f = [...el.querySelectorAll<HTMLElement>("button:not([disabled]),input:not([disabled])")].filter((x) => x.offsetParent !== null && x.tabIndex >= 0);
      if (!f.length) return;
      const i = f.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    };
    const onDown = (e: Event) => { const t = e.target as Node; if (pop && !pop.el.contains(t) && !pop.anchor.contains(t)) closePop(false); };
    const onResize = () => closePop(false);
    el.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("resize", onResize);
    pop = {
      el, anchor, id, view: "main", commit: () => {},
      cleanup: () => { document.removeEventListener("pointerdown", onDown, true); window.removeEventListener("resize", onResize); },
    };
    anchor.setAttribute("aria-expanded", "true");
    render();
    document.body.append(el);
    place(el, anchor);
    el.querySelector<HTMLElement>("button, input")?.focus();
  }

  function place(el: HTMLElement, anchor: HTMLElement) {
    const r = anchor.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight;
    const w = el.offsetWidth, hh = el.offsetHeight;
    const left = Math.max(8, Math.min(r.right - w, vw - w - 8));
    let top = r.bottom + 6, up = false;
    if (top + hh > vh - 8 && r.top - hh - 6 > 8) { top = r.top - hh - 6; up = true; }
    el.style.left = `${Math.round(window.scrollX + left)}px`;
    el.style.top = `${Math.round(window.scrollY + top)}px`;
    el.style.transformOrigin = `${Math.round(r.right - left - r.width / 2)}px ${up ? "100%" : "0"}`;
  }

  function syncPressed() {
    if (!pop) return;
    const id = pop.id;
    const set = (k: string, on: boolean) => { const b = pop!.el.querySelector<HTMLElement>(`[data-opt="${k}"]`); if (!b) return; b.setAttribute("aria-pressed", String(on)); b.querySelector("svg")?.replaceWith(icon(k === "pin" ? (on ? "star-filled" : "star") : on ? "heart-filled" : "heart", 18)); };
    set("pin", st.pins.includes(id)); set("best", isBest(st.cats, id));
    for (const cb of pop.el.querySelectorAll<HTMLInputElement>("input[data-cat]")) cb.checked = (st.cats.assign[id] ?? []).includes(cb.dataset.cat!);
  }

  function render() {
    if (!pop) return;
    const p = pop;
    if (p.view === "manage") return renderManage();
    const id = p.id;
    const li = p.anchor.closest<HTMLElement>("li");
    const name = li ? nameOf(li) : "Friend";
    const opt = (k: "pin" | "best", text: string, fn: () => Promise<void>) => {
      const b = h("button", { type: "button", class: "rx-fc-opt", "data-opt": k, "aria-pressed": "false" },
        icon(k === "pin" ? "star" : "heart", 18), h("span", { class: "rx-fc-lbl" }, text), icon("check", 16, { cls: "rx-fc-ok" }));
      b.addEventListener("click", () => { void fn().then(syncPressed); });
      return b;
    };
    let field: HTMLElement | null = null;
    p.commit = () => {};
    if (st.titles) {
      const count = h("span", { "aria-hidden": "true" });
      const inp = h("input", { type: "text", id: "rx-fc-title-in", maxlength: TITLE_MAX * 2, placeholder: "e.g. brother, duo partner", autocomplete: "off", spellcheck: "false", value: titleOf(st.cats, id) });
      const showCount = () => { count.textContent = `${[...cleanTitle(inp.value)].length}/${TITLE_MAX}`; };
      let saved = titleOf(st.cats, id);
      const save = () => {
        const t = cleanTitle(inp.value);
        if (t === saved) return;
        saved = t;
        void editCats((c) => setTitle(c, id, t));
      };
      inp.addEventListener("input", () => { if ([...inp.value].length > TITLE_MAX) inp.value = [...inp.value].slice(0, TITLE_MAX).join(""); showCount(); });
      inp.addEventListener("change", () => { inp.value = cleanTitle(inp.value); showCount(); save(); });
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); inp.value = cleanTitle(inp.value); showCount(); save(); } });
      p.commit = save;
      showCount();
      field = h("div", { class: "rx-fc-field" }, h("label", { for: "rx-fc-title-in" }, h("span", null, "Title"), count), inp);
    }
    const have = new Set(st.cats.assign[id] ?? []);
    const cats = st.cats.defs.length
      ? st.cats.defs.map((d) => {
        const cb = h("input", { type: "checkbox", "data-cat": d.id, checked: have.has(d.id) });
        cb.addEventListener("change", () => { void editCats((c) => toggleAssign(c, id, d.id)).then(syncPressed); });
        return h("label", { class: "rx-fc-check" }, cb, h("span", { class: "rx-dot", style: { background: d.color } }), h("span", null, d.name));
      })
      : [h("div", { class: "rx-fc-none" }, "No categories yet.")];
    const manage = h("button", { type: "button", class: "rx-fc-opt rx-fc-manage" }, icon("tag", 18), h("span", { class: "rx-fc-lbl" }, "Manage categories…"));
    manage.addEventListener("click", () => { p.commit(); p.view = "manage"; render(); place(p.el, p.anchor); p.el.querySelector<HTMLElement>(".rx-fc-back")?.focus(); });
    p.el.replaceChildren(
      h("div", { class: "rx-fc-head" }, h("span", { class: "rx-fc-nm", title: name }, name)),
      opt("pin", "Pin to top", () => flipPin(id)),
      opt("best", BEST_LABEL, () => editCats((c) => toggleAssign(c, id, BEST_ID))),
      ...(field ? [h("div", { class: "rx-fc-sep" }), field] : []),
      h("div", { class: "rx-fc-sep" }),
      h("div", { class: "rx-fc-sub", id: "rx-fc-cats-h" }, "Categories"),
      h("div", { class: "rx-fc-cats", role: "group", "aria-labelledby": "rx-fc-cats-h" }, ...cats),
      h("div", { class: "rx-fc-sep" }),
      manage);
    syncPressed();
  }

  /** Manage categories: rename, recolour from the palette, delete (asks once), add. */
  function renderManage() {
    if (!pop) return;
    const p = pop;
    p.commit = () => {};
    const err = h("div", { class: "rx-fc-err", role: "status" });
    let openPal: string | null = null;
    const palette = (current: string, label: string, pick: (c: string) => void) => {
      const g = h("div", { class: "rx-fc-pal", role: "radiogroup", "aria-label": label });
      CAT_PALETTE.forEach((c, i) => {
        const b = h("button", { type: "button", class: "rx-fc-sw", role: "radio", "aria-checked": String(c === current), "aria-label": SW_NAMES[i], title: SW_NAMES[i], "data-color": c, style: { background: c }, tabindex: c === current ? "0" : "-1" });
        b.addEventListener("click", () => pick(c));
        g.append(b);
      });
      if (!g.querySelector('[tabindex="0"]')) g.firstElementChild?.setAttribute("tabindex", "0");
      // arrow keys move between swatches (one tab stop for the group)
      g.addEventListener("keydown", (e) => {
        if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(e.key)) return;
        e.preventDefault();
        const all = [...g.querySelectorAll<HTMLElement>("[role=radio]")];
        const i = all.indexOf(document.activeElement as HTMLElement);
        const n = all[(i + (e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length];
        all.forEach((x) => x.setAttribute("tabindex", x === n ? "0" : "-1"));
        n.focus();
      });
      return g;
    };
    const draw = (focus?: string) => {
      const rows = st.cats.defs.map((d) => {
        const sw = h("button", { type: "button", class: "rx-fc-sw", "data-focus": `sw:${d.id}`, "aria-label": `Colour of ${d.name}`, "aria-expanded": String(openPal === d.id), style: { background: d.color } });
        sw.addEventListener("click", () => { openPal = openPal === d.id ? null : d.id; draw(openPal ? `pal:${d.id}` : `sw:${d.id}`); });
        const nm = h("input", { type: "text", maxlength: 24, value: d.name, "aria-label": `Name of ${d.name}`, "data-focus": `nm:${d.id}` });
        nm.addEventListener("change", () => {
          const v = nm.value;
          void editCats((c) => editCategory(c, d.id, { name: v })).then(() => {
            const now = st.cats.defs.find((x) => x.id === d.id)?.name ?? d.name;
            err.textContent = now.toLowerCase() === v.replace(/\s+/g, " ").trim().toLowerCase() ? "" : "That name is empty, taken or reserved.";
            nm.value = now;
          });
        });
        nm.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); nm.dispatchEvent(new Event("change")); } });
        const count = Object.values(st.cats.assign).filter((l) => l.includes(d.id)).length;
        const del = h("button", { type: "button", class: "rx-fc-icon rx-fc-del", "data-focus": `del:${d.id}`, "aria-label": `Delete ${d.name}`, title: "Delete" }, icon("trash", 16));
        del.addEventListener("click", () => {
          if (!del.classList.contains("rx-fc-armed")) {
            del.classList.add("rx-fc-armed");
            del.replaceChildren(count ? `Delete (${count})?` : "Delete?");
            del.setAttribute("aria-label", `Confirm: delete ${d.name}${count ? `, used by ${count}` : ""}`);
            return;
          }
          void editCats((c) => deleteCategory(c, d.id)).then(() => draw("new"));
        });
        const row = h("div", { class: "rx-fc-mrow", "data-cat": d.id }, sw, nm, del);
        return openPal === d.id
          ? [row, palette(d.color, `Colour of ${d.name}`, (c) => { openPal = null; void editCats((s) => editCategory(s, d.id, { color: c })).then(() => draw(`sw:${d.id}`)); })]
          : [row];
      }).flat();
      const used = new Set(st.cats.defs.map((d) => d.color));
      let pick: string = CAT_PALETTE.find((c) => !used.has(c)) ?? CAT_PALETTE[0];
      const name = h("input", { type: "text", maxlength: 24, placeholder: "New category", "aria-label": "New category name", "data-focus": "new" });
      const add = h("button", { type: "button", class: "rx-fc-add", disabled: st.cats.defs.length >= MAX_CATS }, "Add");
      const pal = palette(pick, "Colour for the new category", (c) => {
        pick = c;
        pal.querySelectorAll("[role=radio]").forEach((x) => { const on = x.getAttribute("data-color") === c; x.setAttribute("aria-checked", String(on)); x.setAttribute("tabindex", on ? "0" : "-1"); });
      });
      const doAdd = () => {
        const nid = newCatId();
        const v = name.value;
        void (async () => {
          let ok = false;
          await editCats((c) => { const r = addCategory(c, v, pick, nid); ok = !!r.id; return r.state; });
          if (!ok) { err.textContent = !v.trim() ? "Type a name first." : "That name is taken or reserved (Best friend is built in)."; name.focus(); return; }
          err.textContent = "";
          draw("new");
        })();
      };
      add.addEventListener("click", doAdd);
      name.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); doAdd(); } });
      const back = h("button", { type: "button", class: "rx-fc-icon rx-fc-back", "aria-label": "Back" }, icon("arrow-left", 18));
      back.addEventListener("click", () => { p.view = "main"; render(); place(p.el, p.anchor); p.el.querySelector<HTMLElement>(".rx-fc-manage")?.focus(); });
      p.el.replaceChildren(
        h("div", { class: "rx-fc-head" }, back, h("span", { class: "rx-fc-nm" }, "Categories")),
        ...(rows.length ? rows : [h("div", { class: "rx-fc-none" }, "No categories yet. Add one below.")]),
        h("div", { class: "rx-fc-new" }, h("div", { class: "rx-fc-newrow" }, name, add), pal, err));
      place(p.el, p.anchor);
      if (focus?.startsWith("pal:")) p.el.querySelector<HTMLElement>(".rx-fc-pal [aria-checked=true]")?.focus();
      else if (focus) p.el.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focus)}"]`)?.focus();
    };
    draw();
  }

  // ── start ──
  window.addEventListener("hashchange", () => { void route(); });
  document.addEventListener("click", (e) => { // a Roblox redraw that swaps the whole list (pagination): look again a moment later
    if (!cur || !(e.target as Element)?.closest?.("#content")) return;
    window.setTimeout(() => { if (cur && !cur.ul.isConnected) { detach(); void route(); } }, 700);
  }, { passive: true, capture: true });
  void route();
}
