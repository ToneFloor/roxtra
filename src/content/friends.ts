// Friends page. Everything about YOUR friends list is inline on Roblox's own grid now (shared/friendcatUi.ts: Organize button, filter bar,
// Trusted filter, "Seen 3 h ago", Select friends to remove, "No longer friends"). This file keeps three things:
//  - banned friends get their real name + picture on Roblox's own list (friends.revealBanned)
//  - the grid script above is started on your own friends page (friends.categorize)
//  - friend requests (friends.tools): "Sent <date>" under each card on Roblox's Requests tab, and a slim panel (only on that tab) to sort and
//    filter the inbound requests (newest, oldest, name, most mutual friends, notable first) with tag chips and your own categories.
// Lazy: nothing is requested until the Requests tab is open (and the panel only when it is opened). Read-only: this file never changes the account.
import { loadSettings } from "../shared/settingsCore";
import { me, myKey } from "../shared/userData";
import { h, injectStyle, closeAnimated, waitFor } from "../shared/dom";
import { inPage } from "../shared/inpage";
import { icon } from "../shared/icons";
import { ApiError, getFriendRequests } from "../shared/api";
import { profileId } from "../shared/reveal";
import { startReveal } from "../shared/revealRun";
import { NATIVE } from "../shared/revealFcard";
import { REVEAL_CSS, listRoot } from "../shared/revealDom";
import { startCategorize } from "../shared/friendcatUi";
import { countTags, filterByTag, filterRequests, normalizeRequests, priorityRank, requestSentText, sortRequests, type FriendRequest, type RequestSort, type TagIndex } from "../shared/friends";
import { TAG_KINDS, computeTags, normalizeCats, type Cache, type CategoryState, type Facts, type Tag, type TagKind, type TagToggles } from "../shared/usertags";
import { factsOf, loadCache, loadCats, resolveFacts, saveCats, type Want } from "../shared/usertagsApi";
import { TAG_CSS, categoryMenu, chip } from "../shared/usertagsUi";

const CSS = `
#rx-friends{font:13px var(--rx-font);color:var(--rx-text)}
#rx-friends *{box-sizing:border-box}
#rx-friends .rx-pill{cursor:pointer;font-weight:700;padding:9px 16px;border-radius:99px;border:0;background:var(--rx-primary);color:var(--rx-on-primary);box-shadow:var(--rx-shadow-2)}
#rx-friends .rx-panel{width:min(440px,calc(100vw - 32px));max-height:75vh;overflow:auto;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:var(--rx-shadow-2);padding:12px;border:1px solid var(--rx-line);transform-origin:100% 100%;animation:rx-pop-in var(--rx-dur-2) var(--rx-ease) both}
#rx-friends h3{margin:0 0 8px;font-size:16px;display:flex;align-items:center;gap:8px;color:var(--rx-text-strong)}
#rx-friends .rx-x{margin-left:auto;cursor:pointer;border:0;background:none;color:inherit;font-size:18px}
#rx-friends .rx-btn{cursor:pointer;border:1px solid var(--rx-line);background:var(--rx-surface-2);color:inherit;border-radius:var(--rx-r2);padding:5px 10px;font:inherit}
#rx-friends .rx-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:6px}
#rx-friends input[type=text],#rx-friends select{font:inherit;padding:4px 8px;border-radius:var(--rx-r2);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:inherit}
#rx-friends input[type=text]{flex:1;min-width:120px}
#rx-friends .rx-r{display:flex;align-items:center;gap:8px;border-top:1px solid var(--rx-line);padding:6px 0}
#rx-friends .rx-r a{color:var(--rx-link);font-weight:700;text-decoration:none}
#rx-friends .rx-sub{font-size:12px;color:var(--rx-text-muted)}
#rx-friends .rx-num{margin-left:auto;font-size:12px;text-align:right;white-space:nowrap}
#rx-friends .rx-msg{padding:8px 0;opacity:.8}
#rx-friends .rx-tags{display:flex;flex-wrap:wrap;gap:3px;margin-top:3px}
#rx-friends .rx-who{min-width:0;flex:1}
#rx-friends .rx-catbar{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0 6px}
#rx-friends .rx-cat{cursor:pointer;border:1px solid var(--rx-line);background:var(--rx-surface-2);color:inherit;border-radius:99px;padding:2px 9px;font:inherit;font-size:12px;display:inline-flex;align-items:center;gap:5px}
#rx-friends .rx-cat .rx-dot{width:9px;height:9px;border-radius:50%;flex:none}
#rx-friends .rx-cat.rx-on{background:var(--rx-primary);border-color:transparent;color:var(--rx-on-primary);font-weight:700}
#rx-friends .rx-note{font-size:12px;color:var(--rx-text-muted);margin:2px 0 6px}
.rx-rq-sent{display:block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:16px;color:var(--rx-text-muted)}
${REVEAL_CSS}
`;

const KINDS: TagKind[] = ["staff", "star", "verified", "banned", "new", "veteran", "mutual", "custom"];
const nz = <T,>(...a: (T | null)[]): T[] => a.filter((x): x is T => x !== null);
const onRequestsTab = () => location.hash.includes("friend-requests");
const onOwnFriendsPage = () => /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?users\/friends(?:\/|$)/i.test(location.pathname);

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
    if (grid) return { root: grid as Element, run: startReveal(grid, NATIVE) };
    const a = [...scope.querySelectorAll<HTMLElement>('a[href*="/users/"]')].find((x) => profileId(x.getAttribute("href")) !== null) ?? (first.matches("a") ? first : null);
    if (!a) return { root: scope as Element, run: startReveal(scope, NATIVE) };
    const root = listRoot(a, scope);
    return { root, run: startReveal(root, NATIVE) };
  };
  let cur = make();
  // a tab switch (Friends / Following / Followers) swaps the list: after a click in the page look again, and re-attach when the list element is gone
  const recheck = () => {
    window.setTimeout(() => { if (!cur.root.isConnected || (cur.root === scope && scope.querySelector(GRID))) { cur.run.stop(); cur = make(); } else cur.run.rescan(); }, 700);
  };
  scope.addEventListener("click", recheck, { passive: true });
  window.addEventListener("hashchange", recheck);
}

// ── inbound requests, loaded once and shared by the "Sent" lines and the panel ──
let reqLoad: Promise<FriendRequest[]> | null = null;
function loadRequests(onPage?: (n: number) => void): Promise<FriendRequest[]> {
  reqLoad ??= (async () => {
    const all: FriendRequest[] = [];
    let cursor = "";
    for (let page = 0; page < 10; page++) {
      const r = await getFriendRequests(cursor);
      all.push(...normalizeRequests(r.data ?? []));
      onPage?.(all.length);
      if (!r.nextPageCursor) break;
      cursor = r.nextPageCursor;
    }
    return all;
  })().catch((e) => { reqLoad = null; throw e; });
  return reqLoad;
}

/** "Sent 3 days ago" under each card of Roblox's Requests tab. The cards are the same `li.avatar-card#<user id>` as the Friends grid (UNVERIFIED:
 *  the owner had 0 requests when the selectors were checked); a card that is not found is simply skipped. */
function startSentDates() {
  let mo: MutationObserver | null = null;
  let ul: HTMLElement | null = null;
  let sent = new Map<number, number>();
  const paint = () => {
    if (!ul?.isConnected) { void route(); return; }
    for (const li of ul.querySelectorAll<HTMLElement>(":scope > li.avatar-card")) {
      const id = /^[1-9]\d{0,14}$/.test(li.id) ? Number(li.id) : profileId(li.querySelector("a.avatar-card-link")?.getAttribute("href"));
      const txt = id ? requestSentText(sent.get(id) ?? 0, Date.now()) : "";
      let el = li.querySelector<HTMLElement>(".rx-rq-sent");
      if (!txt) { el?.remove(); continue; }
      if (!el) {
        el = h("span", { class: "rx-rq-sent" });
        const name = li.querySelector<HTMLElement>(".avatar-name-container, .avatar-name");
        if (name) name.after(el); else (li.querySelector(".avatar-card-caption") ?? li).append(el);
      }
      if (el.textContent !== txt) { el.textContent = txt; el.title = new Date(sent.get(id!) ?? 0).toLocaleString(); }
    }
  };
  const stop = () => { mo?.disconnect(); mo = null; ul?.querySelectorAll(".rx-rq-sent").forEach((n) => n.remove()); ul = null; };
  const route = async () => {
    if (!onRequestsTab()) { stop(); return; }
    if (ul?.isConnected) return;
    stop();
    const list = await waitFor<HTMLElement>(GRID, 20000);
    if (!list || !onRequestsTab() || ul) return;
    try { sent = new Map((await loadRequests()).map((r) => [r.id, r.sentAt])); } catch { return; }
    if (!onRequestsTab() || ul) return;
    ul = list;
    mo = new MutationObserver((records) => {
      if (records.some(r => r.type === "attributes" ||
        [...r.addedNodes, ...r.removedNodes].some(n => !(n instanceof Element && n.classList.contains("rx-rq-sent"))))) paint();
    });
    mo.observe(list.closest(".friends-content") ?? list.parentElement ?? list, { childList: true, subtree: true, attributeFilter: ["id", "href"] });
    paint();
  };
  window.addEventListener("hashchange", () => void route());
  void route();
}

async function main() {
  const s = await loadSettings();
  const revealOn = s["friends.revealBanned"] !== false;
  if (revealOn) void revealNative();
  // pins, Best friend, Titles, categories, Trusted, last seen, Select friends to remove, "No longer friends": Roblox's own grid, your own friends page only
  // (not someone else's /users/<id>/friends)
  if (!onOwnFriendsPage()) return;
  if (s["friends.categorize"] !== false) void startCategorize(s);
  if (s["profile.friendedFrom"]) import(chrome.runtime.getURL("content/friendorigin-ui.js")).catch(String);
  if (!s["friends.tools"]) return;
  injectStyle("roxtra-friends", CSS);
  startSentDates();
  startPanel(s);
}

function startPanel(s: Record<string, unknown>) {
  const on: TagToggles = Object.fromEntries(KINDS.map((k) => [k, s[`tags.${k}`] !== false]));
  const want: Want = { profile: !!on.verified, groups: !!(on.staff || on.star), account: on.new || on.veteran ? "insights" : false };
  const needsLookup = want.profile || want.groups || want.account;
  injectStyle("roxtra-tags", TAG_CSS);

  let requests: FriendRequest[] | null = null;
  const rq = { query: "", sort: "newest" as RequestSort, minMutual: 0, hideBanned: false };
  let cache: Cache = {};
  let cats: CategoryState = { defs: [], assign: {} };
  const checked = new Set<number>();
  const rostered = new Set<number>(); // checked WITH the staff/star roster (or per person); a long list is first checked without it
  let note = ""; // e.g. "Some tag lookups failed"
  const view = { rkey: "all" };
  const reqExtra = new Map<number, FriendRequest>();
  // the Organize popover on Roblox's grid, Home and profiles write the categories store too: keep this panel's copy current so a save here never undoes them
  void myKey("roxtra.tags.cats").then((ck) => chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local" || !ck || !ch[ck]) return;
    cats = normalizeCats(ch[ck].newValue);
    if (body.isConnected) refreshChips();
  }));

  const root = h("div", { id: "rx-friends", hidden: !onRequestsTab() });
  const pill = h("button", { class: "rx-pill", onclick: open }, "Sort requests");
  root.append(pill);
  // next to the page title (shared/dock.ts); floats clear of Roblox's chat only when the title is not found
  void inPage(root, { at: "#content h1", side: "right" });
  // the panel belongs to Roblox's Requests tab only
  window.addEventListener("hashchange", () => { root.hidden = !onRequestsTab(); });

  const panel = h("div", { class: "rx-panel" });
  const body = h("div", null);
  panel.append(h("h3", null, "Friend requests", h("button", { class: "rx-x", title: "Close", onclick: () => { closeAnimated(panel, { remove: true, done: () => root.append(pill) }); } }, icon("close", 18))), body);

  async function open() {
    pill.remove();
    root.append(panel);
    if (on.custom) cats = await loadCats(await me());
    cache = await loadCache();
    void load();
  }

  const failMsg = (e: unknown) =>
    e instanceof ApiError && (e.status === 401 || e.status === 403) ? "Log in to Roblox to use this." : "Could not load friend requests.";

  /** Facts known right now for one person; the request row itself already says verified / banned / mutual friends. */
  function tagsFor(id: number): Tag[] {
    const f: Facts = { ...factsOf(cache, id) };
    const r = reqExtra.get(id);
    if (r) { if (r.verified) f.verified = true; if (r.banned) f.banned = true; f.mutual = r.mutual.length; }
    return computeTags(f, { now: Date.now(), on, cats });
  }
  const indexOf = (list: { id: number }[]): TagIndex => new Map(list.map((x) => [x.id, tagsFor(x.id).map((t) => t.key)]));

  /** Look up tags for these people (skips anyone already checked or cached). Redraws chips as each stage lands. */
  async function ensureTags(ids: number[], roster = view.rkey === "staff" || view.rkey === "star") {
    if (!needsLookup) return;
    // Staff/star for a long list costs up to 120 group-roster requests: only when that filter is on or the user asks to check everyone.
    const todo = ids.filter((id) => !checked.has(id) || (roster && want.groups && !rostered.has(id)));
    if (!todo.length) return;
    todo.forEach((id) => checked.add(id));
    try {
      const info = await resolveFacts(todo, { ...want, rosterOk: roster }, () => refreshChips());
      if (!info.rosterSkipped && !info.failed.includes("groups")) todo.forEach((id) => rostered.add(id));
      note = info.failed.length ? "Some tag lookups failed (rate limit or logged out); those people show fewer tags." : "";
      if (info.failed.length) todo.forEach((id) => checked.delete(id)); // allow a retry on the next draw
    } catch { note = "Tag lookup failed."; todo.forEach((id) => checked.delete(id)); }
    refreshChips();
  }

  /** Redraw every chip row and the category counts without rebuilding the list (keeps scroll and typing). */
  function refreshChips() {
    body.querySelectorAll<HTMLElement>(".rx-tags").forEach((el) => { el.replaceChildren(...tagsFor(Number(el.dataset.id)).map(chip)); });
    redrawCats?.();
  }
  let redrawCats: (() => void) | null = null;
  let drawRequests: (() => void) | null = null;

  const tagLabel = (key: string) => key.startsWith("cat:") ? (cats.defs.find((d) => `cat:${d.id}` === key)?.name ?? key) : (TAG_KINDS.find((t) => t.kind === key)?.label ?? key);
  const tagColor = (key: string) => key.startsWith("cat:") ? (cats.defs.find((d) => `cat:${d.id}` === key)?.color ?? "#59606b") : (TAG_KINDS.find((t) => t.kind === key)?.color ?? "#59606b");

  /** The filter chips ("All 12", "Verified 3", "Family 1"...). Counts cover the people already checked; `checkAll` finishes the rest. */
  function catBar(getList: () => { id: number }[], get: () => string, set: (k: string) => void, checkAll: () => Promise<void>): HTMLElement {
    const bar = h("div", { class: "rx-catbar" });
    const info = h("div", { class: "rx-note" });
    const wrap = h("div", null, bar, info);
    redrawCats = () => {
      const list = getList();
      const counts = countTags(list, indexOf(list));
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

  const chipRow = (id: number) => h("div", { class: "rx-tags", "data-id": id }, ...tagsFor(id).map(chip));
  const tagBtn = (id: number) => on.custom
    ? h("button", { class: "rx-btn rx-tagbtn", title: "Put in one of your categories", onclick: (ev: Event) => categoryMenu(ev.currentTarget as HTMLElement, id, () => cats, (n) => { cats = n; void me().then((u) => saveCats(u, n)); refreshChips(); if (view.rkey !== "all") drawRequests?.(); }) }, "Tag")
    : null;

  async function load() {
    if (requests) return render();
    const msg = h("div", { class: "rx-msg" }, "Loading friend requests…");
    body.replaceChildren(msg);
    try {
      requests = await loadRequests((n) => { msg.textContent = `Loading friend requests… ${n}`; });
      requests.forEach((r) => reqExtra.set(r.id, r));
      render();
      void ensureTags(requests.map((r) => r.id)); // the whole list: requests are few, and the filters below need everyone
    } catch (e) { msg.textContent = failMsg(e); }
  }

  function render() {
    body.replaceChildren();
    if (!requests?.length) { body.append(h("div", { class: "rx-msg" }, "No inbound friend requests.")); return; }
    const list = h("div", { class: "rx-list" });
    const redraw = () => {
      const base = filterRequests(requests!, { query: rq.query, minMutual: rq.minMutual, hideBanned: rq.hideBanned });
      const idx = indexOf(base);
      const rank = (id: number) => priorityRank(idx.get(id) ?? indexOf([{ id }]).get(id));
      const shown = sortRequests(filterByTag(base, idx, view.rkey), rq.sort, rank);
      count.textContent = `${shown.length} of ${requests!.length} requests`;
      list.replaceChildren(...shown.map((r) => h("div", { class: "rx-r rx-req" },
        h("div", { class: "rx-who" },
          h("a", { href: `/users/${r.id}/profile`, target: "_blank" }, r.displayName || r.name),
          h("div", { class: "rx-sub" }, `@${r.name}${r.banned ? " (banned)" : ""}`),
          chipRow(r.id)),
        tagBtn(r.id),
        h("div", { class: "rx-num", title: r.mutual.join(", ") },
          h("div", null, r.mutual.length ? `${r.mutual.length} mutual` : "no mutual"),
          h("div", { class: "rx-sub", title: r.sentAt ? new Date(r.sentAt).toLocaleString() : "" }, requestSentText(r.sentAt, Date.now()) || "date unknown")))));
    };
    drawRequests = redraw;
    const count = h("div", { class: "rx-sub rx-count" });
    const q = h("input", { type: "text", placeholder: "Search requests", value: rq.query, oninput: () => { rq.query = q.value; redraw(); } });
    const sort = h("select", { onchange: () => { rq.sort = sort.value as RequestSort; redraw(); } },
      ...([["newest", "Newest first"], ["oldest", "Oldest first"], ["name", "Name A-Z"], ["mutual", "Most mutual friends"], ["priority", "Notable first (staff, stars, verified)"]] as const)
        .map(([v, t]) => h("option", { value: v, selected: rq.sort === v }, t)));
    const mutual = h("input", { type: "checkbox", checked: rq.minMutual > 0, onchange: () => { rq.minMutual = mutual.checked ? 1 : 0; redraw(); } });
    const ban = h("input", { type: "checkbox", checked: rq.hideBanned, onchange: () => { rq.hideBanned = ban.checked; redraw(); } });
    const bar = catBar(() => requests!, () => view.rkey, (k) => { view.rkey = k; redraw(); refreshChips(); if (k === "staff" || k === "star") void ensureTags(requests!.map((r) => r.id)); }, () => ensureTags(requests!.map((r) => r.id), true));
    body.append(
      h("div", { class: "rx-bar" }, q, sort),
      h("div", { class: "rx-bar" }, h("label", null, mutual, " Has mutual friends"), h("label", null, ban, " Hide banned")),
      bar, count, list);
    redraw();
  }
}

void main();
