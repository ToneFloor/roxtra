// Friend tools on /users/friends: sort/filter inbound requests, local pinned friends,
// "no longer friends" notice and confirmed bulk unfriend, plus tags (Staff, Video Star, Verified, Plus, New account...)
// and your own local categories to filter/group both lists. Lazy: nothing is requested until the panel
// (or a tab inside it) is opened, and tags are looked up only for the people on screen (batched, cached a day).
// The only state-changing call is unfriend, and only after the confirm step.
import { loadSettings } from "../shared/settingsCore";
import { me, myKey, readMineMany, writeMine } from "../shared/userData";
import { G_FRIENDS } from "../shared/userStores";
import { h, injectStyle, closeAnimated } from "../shared/dom";
import { icon } from "../shared/icons";
import { deferToRoGold } from "../shared/coexist";
import { ApiError, getAuthedUserId, getFriendRequests, getFriends, unfriend } from "../shared/api";
import { waitFor } from "../shared/dom";
import { looksDeleted, profileId } from "../shared/reveal";
import { lookupIdentities, revealImage } from "../shared/revealApi";
import { startReveal } from "../shared/revealRun";
import { REVEAL_CSS, listRoot } from "../shared/revealDom";
import { startCategorize } from "../shared/friendcatUi";
import {
  EMPTY_TRACKING, PRIORITY_KEYS, countTags, dismissGone, filterByTag, filterFriends, filterRequests, forgetFriends, groupByTag,
  normalizeFriends, normalizeRequests, orderFriends, priorityRank, resolveSelection, runBulkUnfriend, sortRequests, togglePin, updateTracking,
  type Friend, type FriendRequest, type RequestSort, type TagIndex, type Tracking,
} from "../shared/friends";
import { TAG_KINDS, computeTags, deleteCategory, editCategory, addCategory, normalizeCats, type Cache, type CategoryState, type Facts, type Tag, type TagKind, type TagToggles } from "../shared/usertags";
import { factsOf, loadCache, loadCats, newCatId, resolveFacts, saveCats, type Want } from "../shared/usertagsApi";
import { TAG_CSS, categoryMenu, chip } from "../shared/usertagsUi";

const CSS = `
#rx-friends{position:fixed;right:16px;bottom:16px;z-index:9999;font:13px var(--rx-font);color:var(--rx-text)}
#rx-friends *{box-sizing:border-box}
#rx-friends .rx-pill{cursor:pointer;font-weight:700;padding:9px 16px;border-radius:99px;border:0;background:var(--rx-primary);color:var(--rx-on-primary);box-shadow:var(--rx-shadow-2)}
#rx-friends .rx-panel{width:min(440px,calc(100vw - 32px));max-height:75vh;overflow:auto;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:var(--rx-shadow-2);padding:12px;border:1px solid var(--rx-line);transform-origin:100% 100%;animation:rx-pop-in var(--rx-dur-2) var(--rx-ease) both}
#rx-friends h3{margin:0 0 8px;font-size:16px;display:flex;align-items:center;gap:8px;color:var(--rx-text-strong)}
#rx-friends h4{margin:10px 0 4px;font-size:12px;color:var(--rx-text-muted)}
#rx-friends .rx-x{margin-left:auto;cursor:pointer;border:0;background:none;color:inherit;font-size:18px}
#rx-friends .rx-tabs{display:flex;gap:6px;margin-bottom:8px}
#rx-friends .rx-tab,#rx-friends .rx-btn{cursor:pointer;border:1px solid var(--rx-line);background:var(--rx-surface-2);color:inherit;border-radius:var(--rx-r2);padding:5px 10px;font:inherit}
#rx-friends .rx-tab.rx-on{background:var(--rx-primary);border-color:transparent;color:var(--rx-on-primary);font-weight:700}
#rx-friends .rx-btn.rx-danger{background:var(--rx-neg);border-color:transparent;color:var(--rx-on-neg);font-weight:700}
#rx-friends .rx-btn[disabled]{opacity:.45;cursor:default}
#rx-friends .rx-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:6px}
#rx-friends input[type=text],#rx-friends select{font:inherit;padding:4px 8px;border-radius:var(--rx-r2);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:inherit}
#rx-friends input[type=text]{flex:1;min-width:120px}
#rx-friends .rx-r{display:flex;align-items:center;gap:8px;border-top:1px solid var(--rx-line);padding:6px 0}
#rx-friends .rx-r a{color:var(--rx-link);font-weight:700;text-decoration:none}
#rx-friends .rx-sub{font-size:12px;color:var(--rx-text-muted)}
#rx-friends .rx-num{margin-left:auto;font-size:12px;text-align:right;white-space:nowrap}
#rx-friends .rx-pin{cursor:pointer;border:0;background:none;color:inherit;font-size:16px;line-height:1;opacity:.55}
#rx-friends .rx-pin.rx-on{opacity:1;color:var(--rx-warn)}
#rx-friends .rx-msg{padding:8px 0;opacity:.8}
#rx-friends .rx-gone{border:1px solid var(--rx-neg);border-radius:var(--rx-r2);padding:6px 10px;margin-bottom:8px}
#rx-friends .rx-confirm{border:2px solid var(--rx-neg);border-radius:var(--rx-r2);padding:10px;margin:6px 0}
#rx-friends .rx-confirm ul{margin:6px 0;padding-left:18px;max-height:30vh;overflow:auto}
#rx-friends .rx-tags{display:flex;flex-wrap:wrap;gap:3px;margin-top:3px}
#rx-friends .rx-who{min-width:0;flex:1}
#rx-friends .rx-catbar{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0 6px}
#rx-friends .rx-cat{cursor:pointer;border:1px solid var(--rx-line);background:var(--rx-surface-2);color:inherit;border-radius:99px;padding:2px 9px;font:inherit;font-size:12px;display:inline-flex;align-items:center;gap:5px}
#rx-friends .rx-cat .rx-dot{width:9px;height:9px;border-radius:50%;flex:none}
#rx-friends .rx-cat.rx-on{background:var(--rx-primary);border-color:transparent;color:var(--rx-on-primary);font-weight:700}
#rx-friends .rx-sec{margin:10px 0 2px;font-size:12px;font-weight:700;display:flex;align-items:center;gap:6px}
#rx-friends .rx-more{width:100%;margin-top:6px}
#rx-friends .rx-defrow{display:flex;gap:6px;align-items:center;border-top:1px solid var(--rx-line);padding:6px 0}
#rx-friends .rx-defrow input[type=color]{width:28px;height:26px;padding:0;border:0;background:none}
#rx-friends .rx-note{font-size:12px;color:var(--rx-text-muted);margin:2px 0 6px}
#rx-friends img.rx-rv-av{width:32px;height:32px;border-radius:50%;flex:none;object-fit:cover;background:var(--rx-surface-3)}
#rx-friends .rx-rv-chip{margin-left:6px;vertical-align:middle}
${REVEAL_CSS}
`;

const KEY_PINS = "roxtra.friends.pins";
const KEY_TRACK = "roxtra.friends.track";
// Pins and the unfriend-notice tracking are per Roblox account (key@<user id>, see userStores.ts): nothing is read or saved while logged out.
const saveMine = (k: string, v: unknown) => writeMine(k, v).catch(() => false);
// Roblox's friends list can come without usernames (name ""): then only the display name is shown, never an empty "(@)".
const label = (f: { name: string; displayName?: string }) => (!f.name ? (f.displayName || "Unknown user") : f.displayName && f.displayName !== f.name ? `${f.displayName} (@${f.name})` : `@${f.name}`);
const KINDS: TagKind[] = ["staff", "star", "verified", "plus", "banned", "new", "veteran", "friend", "mutual", "custom"];
const nz = <T,>(...a: (T | null)[]): T[] => a.filter((x): x is T => x !== null);
const PAGE = 60; // friends drawn at a time (tags are looked up only for the rows drawn)

/** The native friends list (Roblox's own page, not the ROXTRA panel): banned friends get their real name + picture. The real grid
 *  (live-selectors.md "/users/friends", logged in 2026-12-16) is `ul.hlist.avatar-cards > li#<id>.avatar-card`, and a banned card there has no
 *  link at all, so the grid itself is the root; other layouts fall back to the generic card search around the first profile link. */
const GRID = "ul.hlist.avatar-cards";
async function revealNative() {
  const scope = await waitFor<HTMLElement>("#content", 15000);
  if (!scope) return;
  const first = await waitFor<HTMLElement>(`#content ${GRID}, #content a[href*="/users/"][href*="/profile"]`, 20000);
  if (!first) return;
  const make = () => {
    const grid = scope.querySelector<HTMLElement>(GRID);
    if (grid) return { root: grid as Element, run: startReveal(grid) };
    const a = [...scope.querySelectorAll<HTMLElement>('a[href*="/users/"]')].find((x) => profileId(x.getAttribute("href")) !== null) ?? (first.matches("a") ? first : null);
    if (!a) return { root: scope as Element, run: startReveal(scope) };
    const root = listRoot(a, scope);
    return { root, run: startReveal(root) };
  };
  let cur = make();
  // a tab switch (Friends / Following / Followers) swaps the list: after a click in the page look again, and re-attach when the list element is gone
  const recheck = () => {
    window.setTimeout(() => { if (!cur.root.isConnected || (cur.root === scope && scope.querySelector(GRID))) { cur.run.stop(); cur = make(); } else cur.run.rescan(); }, 700);
  };
  scope.addEventListener("click", recheck, { passive: true });
  window.addEventListener("hashchange", recheck);
}

async function main() {
  const s = await loadSettings();
  const revealOn = s["friends.revealBanned"] !== false;
  if (revealOn) void revealNative();
  // pins, Best friend, Titles and categories on Roblox's own grid (your own friends page only, not someone else's /users/<id>/friends)
  if (s["friends.categorize"] !== false && /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?users\/friends(?:\/|$)/i.test(location.pathname)) void startCategorize(s);
  if (!s["friends.tools"]) return;
  if (await deferToRoGold(s)) return;
  const bulkOn = !!s["friends.bulkUnfriend"], noticeOn = !!s["friends.unfriendNotice"];
  const tagsOn = s["tags.panel"] !== false;
  const on: TagToggles = Object.fromEntries(KINDS.map((k) => [k, s[`tags.${k}`] !== false]));
  const want: Want = { profile: !!(on.verified || on.plus), groups: !!(on.staff || on.star), account: on.new || on.veteran ? "insights" : false };
  const needsLookup = want.profile || want.groups || want.account;
  injectStyle("roxtra-friends", CSS);
  if (tagsOn) injectStyle("roxtra-tags", TAG_CSS);

  let pins: number[] = [];
  let tracking: Tracking = EMPTY_TRACKING;
  let myId: number | null = null;
  let friends: Friend[] | null = null;
  const selected = new Set<number>();
  let requests: FriendRequest[] | null = null;
  const rq = { query: "", sort: "newest" as RequestSort, minMutual: 0, hideBanned: false };
  let fq = "";
  // tags
  let cache: Cache = {};
  let cats: CategoryState = { defs: [], assign: {} };
  const checked = new Set<number>();
  let note = "";                                // e.g. "Staff / Video Star lookup failed"
  const view = { fkey: "all", rkey: "all", group: false, limit: PAGE };
  const reqExtra = new Map<number, FriendRequest>();
  // the card popover on Roblox's grid, Home and profiles write the same stores: keep this panel's copies current so a save here never undoes them
  void Promise.all([myKey(KEY_PINS), myKey("roxtra.tags.cats")]).then(([pk, ck]) => chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local") return;
    if (pk && ch[pk]) pins = Array.isArray(ch[pk].newValue) ? (ch[pk].newValue as number[]) : [];
    if (ck && ch[ck]) { cats = normalizeCats(ch[ck].newValue); if (body.isConnected) refreshChips(); }
  }));
  // banned friends found in the list (real name + chip + rebuilt picture); see revealFriends
  const bannedIds = new Set<number>();
  const pics = new Map<number, string>();
  const picIo = typeof IntersectionObserver === "function"
    ? new IntersectionObserver((es) => {
      for (const e of es) {
        if (!e.isIntersecting) continue;
        picIo?.unobserve(e.target);
        const id = Number((e.target as HTMLElement).dataset.id);
        void revealImage(id).then((u) => { if (!u) return; pics.set(id, u); body.querySelectorAll<HTMLImageElement>(`img.rx-rv-av[data-id="${id}"]`).forEach((i) => { i.src = u; }); });
      }
    })
    : null;
  const picFor = (id: number): HTMLElement => {
    const img = h("img", { class: "rx-rv-av", alt: "", "data-id": id });
    const u = pics.get(id);
    if (u) img.src = u; else picIo?.observe(img);
    return img;
  };
  /** Friends whose row has no usable name: one users batch; those Roblox knows get their real name, a Banned chip and a picture (only while on screen, one render at a time). */
  async function revealFriends(list: Friend[]) {
    const cand = list.filter(looksDeleted);
    if (!cand.length) return; // nothing to ask: no request at all
    const r = await lookupIdentities(cand.map((f) => f.id));
    for (const f of cand) { const v = r.found.get(f.id); if (v) { f.name = v.name; f.displayName = v.displayName; bannedIds.add(f.id); } }
    if (bannedIds.size && tab === "friends" && friends === list) drawFriends?.();
  }

  const root = h("div", { id: "rx-friends" });
  const pill = h("button", { class: "rx-pill", onclick: open }, "Friend tools");
  root.append(pill);
  document.body.append(root);

  const panel = h("div", { class: "rx-panel" });
  const body = h("div", null);
  type Tab = "requests" | "friends" | "categories";
  let tab: Tab = "friends";
  let closes = 0; // a bulk run started before a close must stop, even if the panel is open again by its next step
  const tabBtn = (id: Tab, text: string) =>
    h("button", { class: "rx-tab", "data-tab": id, onclick: () => show(id) }, text);
  const tabs = h("div", { class: "rx-tabs" }, tabBtn("friends", "Friends"), tabBtn("requests", "Requests"), tagsOn && on.custom ? tabBtn("categories", "Categories") : null);
  panel.append(h("h3", null, "Friend tools", h("button", { class: "rx-x", title: "Close", onclick: () => { closes++; closeAnimated(panel, { remove: true, done: () => root.append(pill) }); } }, icon("close", 18))), tabs, body);

  async function open() {
    pill.remove();
    root.append(panel);
    const mine = await readMineMany(G_FRIENDS, [KEY_PINS, KEY_TRACK]);
    pins = (mine[KEY_PINS] as number[] | undefined) ?? [];
    tracking = (mine[KEY_TRACK] as Tracking | undefined) ?? EMPTY_TRACKING;
    if (tagsOn) [cache, cats] = await Promise.all([loadCache(), on.custom ? loadCats(await me()) : Promise.resolve(cats)]);
    show(location.hash.includes("friend-requests") ? "requests" : "friends");
  }

  function show(t: Tab) {
    tab = t;
    tabs.querySelectorAll<HTMLElement>(".rx-tab").forEach((b) => b.classList.toggle("rx-on", b.dataset.tab === t));
    body.replaceChildren();
    if (t === "requests") void loadRequests(); else if (t === "categories") renderCategories(); else void loadFriends();
  }

  const failMsg = (e: unknown, what: string) =>
    e instanceof ApiError && (e.status === 401 || e.status === 403) ? "Log in to Roblox to use this." : `Could not load ${what}.`;

  // ── Tags ───────────────────────────────────────────────────────────────────
  /** Facts known right now for one person; the request row itself already says verified / banned / mutual friends. */
  function tagsFor(id: number): Tag[] {
    const f: Facts = { ...factsOf(cache, id) };
    const r = reqExtra.get(id);
    if (r) { if (r.verified) f.verified = true; if (r.banned) f.banned = true; f.mutual = r.mutual.length; }
    return computeTags(f, { now: Date.now(), on, cats });
  }
  const indexOf = (list: { id: number }[]): TagIndex => new Map(list.map((x) => [x.id, tagsFor(x.id).map((t) => t.key)]));

  /** Look up tags for these people (skips anyone already checked or cached). Redraws chips as each stage lands. */
  async function ensureTags(ids: number[]) {
    if (!tagsOn || !needsLookup) return;
    const todo = ids.filter((id) => !checked.has(id));
    if (!todo.length) return;
    todo.forEach((id) => checked.add(id));
    try {
      const info = await resolveFacts(todo, want, () => refreshChips());
      note = info.failed.length ? "Some tag lookups failed (rate limit or logged out); those people show fewer tags." : "";
      if (info.failed.length) todo.forEach((id) => checked.delete(id)); // allow a retry on the next draw
    } catch { note = "Tag lookup failed."; todo.forEach((id) => checked.delete(id)); }
    refreshChips();
  }

  /** Redraw every chip row and the category counts without rebuilding the lists (keeps scroll and typing). */
  function refreshChips() {
    body.querySelectorAll<HTMLElement>(".rx-tags").forEach((el) => {
      const id = Number(el.dataset.id);
      el.replaceChildren(...tagsFor(id).map(chip));
    });
    redrawCats?.();
  }
  let redrawCats: (() => void) | null = null;

  const tagLabel = (key: string) => key === "other" ? "Everyone else" : key.startsWith("cat:") ? (cats.defs.find((d) => `cat:${d.id}` === key)?.name ?? key) : (TAG_KINDS.find((t) => t.kind === key)?.label ?? key);
  const tagColor = (key: string) => key.startsWith("cat:") ? (cats.defs.find((d) => `cat:${d.id}` === key)?.color ?? "#59606b") : (TAG_KINDS.find((t) => t.kind === key)?.color ?? "#59606b");
  const sectionOrder = () => [...PRIORITY_KEYS, ...cats.defs.map((d) => `cat:${d.id}`), "new", "veteran", "friend", "mutual", "banned"];

  /** The filter chips ("All 120", "Verified 8", "Family 3"...). Counts cover the people already checked; `checkAll` finishes the rest. */
  function catBar(getList: () => { id: number }[], get: () => string, set: (k: string) => void, checkAll: () => Promise<void>): HTMLElement {
    const bar = h("div", { class: "rx-catbar" });
    const info = h("div", { class: "rx-note" });
    const wrap = h("div", null, bar, info);
    redrawCats = () => {
      const list = getList();
      const idx = indexOf(list);
      const counts = countTags(list, idx);
      const keys = [...TAG_KINDS.filter((t) => on[t.kind] !== false && counts[t.kind]).map((t) => t.kind as string), ...cats.defs.map((d) => `cat:${d.id}`)];
      const done = list.filter((x) => checked.has(x.id)).length;
      const mk = (key: string, text: string, n: number, dot?: string) => h("button", { class: `rx-cat${get() === key ? " rx-on" : ""}`, "data-key": key, onclick: () => set(key) },
        dot ? h("span", { class: "rx-dot", style: { background: dot } }) : null, `${text} ${n}`);
      bar.replaceChildren(mk("all", "All", list.length), ...keys.map((k) => mk(k, tagLabel(k), counts[k] ?? 0, tagColor(k))));
      const missing = list.length - done;
      info.replaceChildren(...nz(
        needsLookup && missing > 0 ? h("span", null, `Tags known for ${done} of ${list.length}. `, h("a", { href: "#", class: "rx-checkall", onclick: (e: Event) => { e.preventDefault(); void checkAll(); } }, "Check everyone")) : null,
        note ? h("span", null, ` ${note}`) : null));
    };
    redrawCats();
    return wrap;
  }

  const chipRow = (id: number) => h("div", { class: "rx-tags", "data-id": id }, ...(tagsOn ? tagsFor(id).map(chip) : []));
  const tagBtn = (id: number) => tagsOn && on.custom
    ? h("button", { class: "rx-btn rx-tagbtn", title: "Put in one of your categories", onclick: (ev: Event) => categoryMenu(ev.currentTarget as HTMLElement, id, () => cats, (n) => { cats = n; void me().then((u) => saveCats(u, n)); afterCatChange(); }) }, "Tag")
    : null;
  function afterCatChange() { refreshChips(); if (view.group || view.fkey !== "all" || view.rkey !== "all") (tab === "requests" ? drawRequests : drawFriends)?.(); }
  let drawRequests: (() => void) | null = null, drawFriends: (() => void) | null = null;

  function sections<T extends { id: number }>(list: T[], idx: TagIndex, row: (x: T) => HTMLElement): HTMLElement[] {
    if (!view.group) return list.map(row);
    return groupByTag(list, idx, sectionOrder()).flatMap((sec) => [
      h("div", { class: "rx-sec" }, h("span", { class: "rx-dot", style: { background: tagColor(sec.key), width: "9px", height: "9px", borderRadius: "50%" } }), `${tagLabel(sec.key)} (${sec.items.length})`),
      ...sec.items.map(row)]);
  }
  const groupBox = (redraw: () => void) => !tagsOn ? null : h("label", { class: "rx-groupby" },
    h("input", { type: "checkbox", class: "rx-group", checked: view.group, onchange: (e: Event) => { view.group = (e.target as HTMLInputElement).checked; redraw(); } }), " Group by category");

  // ── Requests ───────────────────────────────────────────────────────────────
  async function loadRequests() {
    if (requests) return renderRequests();
    const msg = h("div", { class: "rx-msg" }, "Loading friend requests…");
    body.append(msg);
    try {
      const all: FriendRequest[] = [];
      let cursor = "";
      for (let page = 0; page < 10; page++) {
        const r = await getFriendRequests(cursor);
        all.push(...normalizeRequests(r.data ?? []));
        msg.textContent = `Loading friend requests… ${all.length}`;
        if (!r.nextPageCursor) break;
        cursor = r.nextPageCursor;
      }
      requests = all;
      all.forEach((r) => reqExtra.set(r.id, r));
      if (tab === "requests") renderRequests();
      void ensureTags(all.map((r) => r.id)); // the whole list: requests are few, and the filters below need everyone
    } catch (e) { msg.textContent = failMsg(e, "friend requests"); }
  }

  function renderRequests() {
    body.replaceChildren();
    if (!requests?.length) { body.append(h("div", { class: "rx-msg" }, "No inbound friend requests.")); return; }
    const list = h("div", { class: "rx-list" });
    const redraw = () => {
      const base = filterRequests(requests!, { query: rq.query, minMutual: rq.minMutual, hideBanned: rq.hideBanned });
      const idx = indexOf(base);
      const rank = (id: number) => priorityRank(idx.get(id) ?? indexOf([{ id }]).get(id));
      const shown = sortRequests(filterByTag(base, idx, view.rkey), rq.sort, rank);
      count.textContent = `${shown.length} of ${requests!.length} requests`;
      list.replaceChildren(...sections(shown, idx, (r) => h("div", { class: "rx-r rx-req" },
        h("div", { class: "rx-who" },
          h("a", { href: `/users/${r.id}/profile`, target: "_blank" }, r.displayName || r.name),
          h("div", { class: "rx-sub" }, `@${r.name}${r.banned ? " (banned)" : ""}`),
          tagsOn ? chipRow(r.id) : null),
        tagBtn(r.id),
        h("div", { class: "rx-num", title: r.mutual.join(", ") },
          h("div", null, r.mutual.length ? `${r.mutual.length} mutual` : "no mutual"),
          h("div", { class: "rx-sub" }, r.sentAt ? new Date(r.sentAt).toLocaleDateString() : "date unknown")))));
    };
    drawRequests = redraw;
    const count = h("div", { class: "rx-sub rx-count" });
    const q = h("input", { type: "text", placeholder: "Search requests", value: rq.query, oninput: () => { rq.query = q.value; redraw(); } });
    const sort = h("select", { onchange: () => { rq.sort = sort.value as RequestSort; redraw(); } },
      ...([["newest", "Newest first"], ["oldest", "Oldest first"], ["name", "Name A-Z"], ["mutual", "Most mutual friends"], ...(tagsOn ? [["priority", "Notable first (staff, stars, verified)"]] : [])] as const)
        .map(([v, t]) => h("option", { value: v, selected: rq.sort === v }, t)));
    const mutual = h("input", { type: "checkbox", checked: rq.minMutual > 0, onchange: () => { rq.minMutual = mutual.checked ? 1 : 0; redraw(); } });
    const ban = h("input", { type: "checkbox", checked: rq.hideBanned, onchange: () => { rq.hideBanned = ban.checked; redraw(); } });
    const bar = tagsOn ? catBar(() => requests!, () => view.rkey, (k) => { view.rkey = k; redraw(); refreshChips(); }, () => ensureTags(requests!.map((r) => r.id))) : null;
    body.append(...nz(
      h("div", { class: "rx-bar" }, q, sort),
      h("div", { class: "rx-bar" }, h("label", null, mutual, " Has mutual friends"), h("label", null, ban, " Hide banned")),
      bar, h("div", null, groupBox(redraw)), count, list));
    redraw();
  }

  // ── Friends ────────────────────────────────────────────────────────────────
  async function loadFriends() {
    if (friends) return renderFriends();
    const msg = h("div", { class: "rx-msg" }, "Loading your friends…");
    body.append(msg);
    if (noticeOn && tracking.gone.length) renderFriendsShell(msg); // show saved "no longer friends" right away
    try {
      myId ??= await getAuthedUserId();
      const r = await getFriends(myId);
      friends = normalizeFriends(r.data ?? []);
      if (revealOn) void revealFriends(friends);
      if (noticeOn) { tracking = updateTracking(tracking, friends, Date.now()); await saveMine(KEY_TRACK, tracking); }
      if (tab === "friends") renderFriends();
    } catch (e) { msg.textContent = failMsg(e, "your friends"); }
  }

  function goneBox(): HTMLElement | null {
    if (!noticeOn || !tracking.gone.length) return null;
    return h("div", { class: "rx-gone" },
      h("strong", null, "No longer friends"),
      ...tracking.gone.map((g) => h("div", { class: "rx-r rx-goneitem" },
        h("a", { href: `/users/${g.id}/profile`, target: "_blank" }, g.name),
        h("span", { class: "rx-num" }, new Date(g.at).toLocaleDateString()),
        h("button", { class: "rx-btn", title: "Dismiss", onclick: async () => { tracking = dismissGone(tracking, g.id); await saveMine(KEY_TRACK, tracking); if (friends) renderFriends(); else body.replaceChildren(); } }, "Dismiss"))));
  }
  function renderFriendsShell(msg: HTMLElement) { const g = goneBox(); if (g) body.insertBefore(g, msg); }

  function renderFriends() {
    body.replaceChildren();
    const g = goneBox();
    if (g) body.append(g);
    if (!friends?.length) { body.append(h("div", { class: "rx-msg" }, "No friends found.")); return; }
    const list = h("div", { class: "rx-list" });
    const bulkBtn = h("button", { class: "rx-btn rx-danger rx-bulk", disabled: true, onclick: () => confirmView() }, "Unfriend selected");
    const updateBulk = () => { bulkBtn.disabled = selected.size === 0; bulkBtn.textContent = `Unfriend selected (${selected.size})`; };
    const rowEl = (f: Friend, pinned: boolean) => h("div", { class: "rx-r rx-fr", "data-id": f.id },
      bulkOn ? h("input", { type: "checkbox", class: "rx-sel", checked: selected.has(f.id), onchange: (ev: Event) => { (ev.target as HTMLInputElement).checked ? selected.add(f.id) : selected.delete(f.id); updateBulk(); } }) : null,
      bannedIds.has(f.id) ? picFor(f.id) : null,
      h("div", { class: "rx-who" }, h("a", { href: `/users/${f.id}/profile`, target: "_blank" }, label(f), bannedIds.has(f.id) ? h("span", { class: "rx-rv-chip", title: "Roblox shows this account as deleted; it is banned" }, "Banned") : null), tagsOn ? chipRow(f.id) : null),
      tagBtn(f.id),
      h("button", { class: `rx-pin${pinned ? " rx-on" : ""}`, title: pinned ? "Unpin" : "Pin to top", onclick: async () => { pins = togglePin(pins, f.id); await saveMine(KEY_PINS, pins); redraw(); } }, icon(pinned ? "star-filled" : "star", 16)));
    const redraw = () => {
      const o = orderFriends(friends!, pins);
      const filtered = (l: Friend[]) => filterByTag(filterFriends(l, fq), indexOf(l), view.fkey);
      const pinned = filtered(o.pinned), rest = filtered(o.rest);
      const visibleRest = rest.slice(0, view.limit);
      void ensureTags([...pinned, ...visibleRest].map((f) => f.id));   // lazy: only the rows drawn
      const idx = indexOf(visibleRest);
      list.replaceChildren(
        ...(pinned.length ? [h("h4", null, "Pinned"), ...pinned.map((f) => rowEl(f, true)), ...(rest.length ? [h("h4", null, "All friends")] : [])] : []),
        ...sections(visibleRest, idx, (f) => rowEl(f, false)));
      if (rest.length > visibleRest.length) list.append(h("button", { class: "rx-btn rx-more", onclick: () => { view.limit += PAGE; redraw(); } }, `Show ${Math.min(PAGE, rest.length - visibleRest.length)} more (${rest.length - visibleRest.length} left)`));
      if (!pinned.length && !rest.length) list.append(h("div", { class: "rx-msg" }, "No matches."));
    };
    drawFriends = redraw;
    const checkAll = async () => { await ensureTags(friends!.map((f) => f.id)); redraw(); };
    const pick = async (k: string) => {
      view.fkey = k; view.limit = PAGE;
      const apiKind = k !== "all" && !k.startsWith("cat:");
      if (apiKind) { cs.textContent = "Checking everyone for this tag…"; await checkAll(); cs.textContent = ""; }
      redraw(); refreshChips();
    };
    const cs = h("div", { class: "rx-note" });
    const q = h("input", { type: "text", placeholder: `Search ${friends.length} friends`, value: fq, oninput: () => { fq = q.value; view.limit = PAGE; redraw(); } });
    body.append(...nz(h("div", { class: "rx-bar" }, ...nz<HTMLElement>(q, bulkOn ? bulkBtn : null,
      bulkOn ? h("button", { class: "rx-btn rx-clear", onclick: () => { selected.clear(); renderFriends(); } }, "Clear") : null)),
      tagsOn ? catBar(() => friends!, () => view.fkey, (k) => { void pick(k); }, checkAll) : null, cs, h("div", null, groupBox(redraw)), list));
    updateBulk(); redraw();
  }

  // ── Categories (your own tags): create, rename, recolour, delete ───────────
  function renderCategories() {
    body.replaceChildren();
    const draw = () => {
      body.replaceChildren();
      const counts = new Map<string, number>();
      for (const ids of Object.values(cats.assign)) for (const c of ids) counts.set(c, (counts.get(c) ?? 0) + 1);
      const save = async (n: CategoryState) => { cats = n; await saveCats(await me(), n); };
      const name = h("input", { type: "text", placeholder: "New category, e.g. Family", maxlength: 24 });
      const color = h("input", { type: "color", value: "#59606b" });
      const add = async () => { const r = addCategory(cats, name.value, color.value, newCatId()); if (!r.id) { name.style.outline = "1px solid var(--rx-neg)"; return; } await save(r.state); draw(); };
      name.addEventListener("keydown", (e) => { if (e.key === "Enter") void add(); });
      body.append(
        h("div", { class: "rx-note" }, "Your own tags. Stored on this device only, never sent anywhere. Give a category to a friend or a request with the Tag button, or on their profile."),
        h("div", { class: "rx-bar" }, name, color, h("button", { class: "rx-btn rx-addcat", onclick: () => void add() }, "Add")),
        ...(cats.defs.length ? cats.defs.map((d) => {
          const nm = h("input", { type: "text", value: d.name, maxlength: 24, onchange: async () => { await save(editCategory(cats, d.id, { name: nm.value })); draw(); } });
          const col = h("input", { type: "color", value: d.color, onchange: async () => { await save(editCategory(cats, d.id, { color: col.value })); } });
          const del = h("button", { class: "rx-btn rx-danger rx-delcat", onclick: () => {
            del.textContent = `Delete (removes it from ${counts.get(d.id) ?? 0})?`;
            del.onclick = async () => { await save(deleteCategory(cats, d.id)); draw(); };
          } }, "Delete");
          return h("div", { class: "rx-defrow", "data-cat": d.id }, col, nm, h("span", { class: "rx-sub" }, `${counts.get(d.id) ?? 0}`), del);
        }) : [h("div", { class: "rx-msg" }, "No categories yet.")]));
    };
    draw();
  }

  // ── Bulk unfriend: confirm exactly who, then one at a time ─────────────────
  function confirmView() {
    const who = resolveSelection(friends ?? [], selected);
    if (!who.length) return;
    body.replaceChildren(h("div", { class: "rx-confirm" },
      h("strong", null, `Remove ${who.length} friend${who.length === 1 ? "" : "s"}? This cannot be undone from here.`),
      h("ul", null, ...who.map((f) => h("li", null, label(f)))),
      h("div", { class: "rx-bar" },
        h("button", { class: "rx-btn rx-danger rx-confirm-yes", onclick: () => run(who) }, `Yes, unfriend ${who.length}`),
        h("button", { class: "rx-btn rx-confirm-no", onclick: () => renderFriends() }, "Cancel"))));
  }

  async function run(who: Friend[]) {
    const status = h("div", { class: "rx-msg rx-progress" }, `Unfriending 0/${who.length}…`);
    body.replaceChildren(status);
    const opened = closes;
    const res = await runBulkUnfriend(who.map((f) => f.id), (id) => unfriend(id), {
      onProgress: (d, t) => { status.textContent = `Unfriending ${d}/${t}…`; },
      stopped: () => closes !== opened,
    });
    const gone = new Set(res.done);
    friends = (friends ?? []).filter((f) => !gone.has(f.id));
    res.done.forEach((id) => selected.delete(id));
    tracking = forgetFriends(tracking, res.done);
    if (noticeOn) await saveMine(KEY_TRACK, tracking);
    renderFriends();
    body.prepend(h("div", { class: "rx-msg rx-result" },
      `Removed ${res.done.length}.` + (res.failed.length ? ` Failed: ${res.failed.length}.` : "") + (res.skipped.length ? ` Skipped: ${res.skipped.length} (stopped).` : "")));
  }
}

void main();
