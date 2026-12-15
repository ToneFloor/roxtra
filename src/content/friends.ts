// Friend tools on /users/friends: sort/filter inbound requests, local pinned friends,
// "no longer friends" notice and confirmed bulk unfriend. Lazy: nothing is requested until the panel
// (or a tab inside it) is opened. The only state-changing call is unfriend, and only after the confirm step.
import { loadSettings } from "../shared/settings";
import { h, injectStyle } from "../shared/dom";
import { deferToRoGold } from "../shared/coexist";
import { ApiError, getAuthedUserId, getFriendRequests, getFriends, unfriend } from "../shared/api";
import {
  EMPTY_TRACKING, dismissGone, filterFriends, filterRequests, forgetFriends, normalizeFriends, normalizeRequests,
  orderFriends, resolveSelection, runBulkUnfriend, sortRequests, togglePin, updateTracking,
  type Friend, type FriendRequest, type RequestSort, type Tracking,
} from "../shared/friends";

const CSS = `
#rx-friends{position:fixed;right:16px;bottom:16px;z-index:9999;font:13px system-ui,sans-serif;color:var(--color-content-default,#333)}
#rx-friends *{box-sizing:border-box}
#rx-friends .rx-pill{cursor:pointer;font-weight:700;padding:9px 16px;border-radius:99px;border:0;background:var(--color-selection-start,#335fff);color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.25)}
#rx-friends .rx-panel{width:min(440px,calc(100vw - 32px));max-height:75vh;overflow:auto;border-radius:var(--rx-radius,12px);background:var(--color-surface-100,#f5f5f7);box-shadow:0 8px 30px rgba(0,0,0,.35);padding:12px}
#rx-friends h3{margin:0 0 8px;font-size:16px;display:flex;align-items:center;gap:8px;color:var(--color-content-emphasis,inherit)}
#rx-friends h4{margin:10px 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:.04em;opacity:.7}
#rx-friends .rx-x{margin-left:auto;cursor:pointer;border:0;background:none;color:inherit;font-size:18px}
#rx-friends .rx-tabs{display:flex;gap:6px;margin-bottom:8px}
#rx-friends .rx-tab,#rx-friends .rx-btn{cursor:pointer;border:1px solid var(--color-common-divider,rgba(128,128,128,.4));background:var(--color-surface-200,transparent);color:inherit;border-radius:8px;padding:5px 10px;font:inherit}
#rx-friends .rx-tab.rx-on{background:var(--color-selection-start,#335fff);border-color:transparent;color:#fff;font-weight:700}
#rx-friends .rx-btn.rx-danger{background:#d6453d;border-color:transparent;color:#fff;font-weight:700}
#rx-friends .rx-btn[disabled]{opacity:.45;cursor:default}
#rx-friends .rx-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:6px}
#rx-friends input[type=text],#rx-friends select{font:inherit;padding:4px 8px;border-radius:8px;border:1px solid var(--color-common-divider,rgba(128,128,128,.4));background:var(--color-surface-0,#fff);color:inherit}
#rx-friends input[type=text]{flex:1;min-width:120px}
#rx-friends .rx-r{display:flex;align-items:center;gap:8px;border-top:1px solid var(--color-common-divider,rgba(128,128,128,.25));padding:6px 0}
#rx-friends .rx-r a{color:var(--color-content-link,inherit);font-weight:700;text-decoration:none}
#rx-friends .rx-sub{font-size:12px;opacity:.7}
#rx-friends .rx-num{margin-left:auto;font-size:12px;text-align:right;white-space:nowrap}
#rx-friends .rx-pin{cursor:pointer;border:0;background:none;color:inherit;font-size:16px;line-height:1;opacity:.55}
#rx-friends .rx-pin.rx-on{opacity:1;color:#e6a700}
#rx-friends .rx-msg{padding:8px 0;opacity:.8}
#rx-friends .rx-gone{border:1px solid #d6453d;border-radius:8px;padding:6px 10px;margin-bottom:8px}
#rx-friends .rx-confirm{border:2px solid #d6453d;border-radius:8px;padding:10px;margin:6px 0}
#rx-friends .rx-confirm ul{margin:6px 0;padding-left:18px;max-height:30vh;overflow:auto}
`;

const KEY_PINS = "roxtra.friends.pins";
const KEY_TRACK = "roxtra.friends.track";
const store = chrome.storage.local;
const getStored = async <T,>(k: string, fallback: T): Promise<T> => ((await store.get(k))[k] as T | undefined) ?? fallback;
const label = (f: { name: string; displayName?: string }) => (f.displayName && f.displayName !== f.name ? `${f.displayName} (@${f.name})` : `@${f.name}`);

async function main() {
  const s = await loadSettings();
  if (!s["friends.tools"]) return;
  if (await deferToRoGold(s)) return;
  const bulkOn = !!s["friends.bulkUnfriend"], noticeOn = !!s["friends.unfriendNotice"];
  injectStyle("roxtra-friends", CSS);

  let pins: number[] = [];
  let tracking: Tracking = EMPTY_TRACKING;
  let myId: number | null = null;
  let friends: Friend[] | null = null;
  const selected = new Set<number>();
  let requests: FriendRequest[] | null = null;
  const rq = { query: "", sort: "newest" as RequestSort, minMutual: 0, hideBanned: false };
  let fq = "";

  const root = h("div", { id: "rx-friends" });
  const pill = h("button", { class: "rx-pill", onclick: open }, "Friend tools");
  root.append(pill);
  document.body.append(root);

  const panel = h("div", { class: "rx-panel" });
  const body = h("div", null);
  let tab: "requests" | "friends" = "friends";
  const tabBtn = (id: "requests" | "friends", text: string) =>
    h("button", { class: "rx-tab", "data-tab": id, onclick: () => show(id) }, text);
  const tabs = h("div", { class: "rx-tabs" }, tabBtn("friends", "Friends"), tabBtn("requests", "Requests"));
  panel.append(h("h3", null, "Friend tools", h("button", { class: "rx-x", title: "Close", onclick: () => { panel.remove(); root.append(pill); } }, "×")), tabs, body);

  async function open() {
    pill.remove();
    root.append(panel);
    [pins, tracking] = await Promise.all([getStored<number[]>(KEY_PINS, []), getStored<Tracking>(KEY_TRACK, EMPTY_TRACKING)]);
    show(location.hash.includes("friend-requests") ? "requests" : "friends");
  }

  function show(t: "requests" | "friends") {
    tab = t;
    tabs.querySelectorAll<HTMLElement>(".rx-tab").forEach((b) => b.classList.toggle("rx-on", b.dataset.tab === t));
    body.replaceChildren();
    if (t === "requests") void loadRequests(); else void loadFriends();
  }

  const failMsg = (e: unknown, what: string) =>
    e instanceof ApiError && (e.status === 401 || e.status === 403) ? "Log in to Roblox to use this." : `Could not load ${what}.`;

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
      if (tab === "requests") renderRequests();
    } catch (e) { msg.textContent = failMsg(e, "friend requests"); }
  }

  function renderRequests() {
    body.replaceChildren();
    if (!requests?.length) { body.append(h("div", { class: "rx-msg" }, "No inbound friend requests.")); return; }
    const list = h("div", { class: "rx-list" });
    const redraw = () => {
      const shown = sortRequests(filterRequests(requests!, { query: rq.query, minMutual: rq.minMutual, hideBanned: rq.hideBanned }), rq.sort);
      count.textContent = `${shown.length} of ${requests!.length} requests`;
      list.replaceChildren(...shown.map((r) => h("div", { class: "rx-r rx-req" },
        h("div", null,
          h("a", { href: `/users/${r.id}/profile`, target: "_blank" }, r.displayName || r.name),
          h("div", { class: "rx-sub" }, `@${r.name}${r.banned ? " (banned)" : ""}`)),
        h("div", { class: "rx-num", title: r.mutual.join(", ") },
          h("div", null, r.mutual.length ? `${r.mutual.length} mutual` : "no mutual"),
          h("div", { class: "rx-sub" }, r.sentAt ? new Date(r.sentAt).toLocaleDateString() : "date unknown")))));
    };
    const count = h("div", { class: "rx-sub rx-count" });
    const q = h("input", { type: "text", placeholder: "Search requests", value: rq.query, oninput: () => { rq.query = q.value; redraw(); } });
    const sort = h("select", { onchange: () => { rq.sort = sort.value as RequestSort; redraw(); } },
      ...([["newest", "Newest first"], ["oldest", "Oldest first"], ["name", "Name A-Z"], ["mutual", "Most mutual friends"]] as const)
        .map(([v, t]) => h("option", { value: v, selected: rq.sort === v }, t)));
    const mutual = h("input", { type: "checkbox", checked: rq.minMutual > 0, onchange: () => { rq.minMutual = mutual.checked ? 1 : 0; redraw(); } });
    const ban = h("input", { type: "checkbox", checked: rq.hideBanned, onchange: () => { rq.hideBanned = ban.checked; redraw(); } });
    body.append(
      h("div", { class: "rx-bar" }, q, sort),
      h("div", { class: "rx-bar" }, h("label", null, mutual, " Has mutual friends"), h("label", null, ban, " Hide banned")),
      count, list);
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
      if (noticeOn) { tracking = updateTracking(tracking, friends, Date.now()); await store.set({ [KEY_TRACK]: tracking }); }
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
        h("button", { class: "rx-btn", title: "Dismiss", onclick: async () => { tracking = dismissGone(tracking, g.id); await store.set({ [KEY_TRACK]: tracking }); if (friends) renderFriends(); else body.replaceChildren(); } }, "Dismiss"))));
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
      h("a", { href: `/users/${f.id}/profile`, target: "_blank" }, label(f)),
      h("button", { class: `rx-pin${pinned ? " rx-on" : ""}`, title: pinned ? "Unpin" : "Pin to top", onclick: async () => { pins = togglePin(pins, f.id); await store.set({ [KEY_PINS]: pins }); redraw(); } }, pinned ? "★" : "☆"));
    const redraw = () => {
      const o = orderFriends(friends!, pins);
      const pinned = filterFriends(o.pinned, fq), rest = filterFriends(o.rest, fq);
      list.replaceChildren(
        ...(pinned.length ? [h("h4", null, "Pinned"), ...pinned.map((f) => rowEl(f, true)), ...(rest.length ? [h("h4", null, "All friends")] : [])] : []),
        ...rest.map((f) => rowEl(f, false)));
      if (!pinned.length && !rest.length) list.append(h("div", { class: "rx-msg" }, "No matches."));
    };
    const q = h("input", { type: "text", placeholder: `Search ${friends.length} friends`, value: fq, oninput: () => { fq = q.value; redraw(); } });
    body.append(h("div", { class: "rx-bar" }, q, bulkOn ? bulkBtn : null,
      bulkOn ? h("button", { class: "rx-btn rx-clear", onclick: () => { selected.clear(); renderFriends(); } }, "Clear") : null), list);
    updateBulk(); redraw();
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
    const res = await runBulkUnfriend(who.map((f) => f.id), (id) => unfriend(id), {
      onProgress: (d, t) => { status.textContent = `Unfriending ${d}/${t}…`; },
    });
    const gone = new Set(res.done);
    friends = (friends ?? []).filter((f) => !gone.has(f.id));
    res.done.forEach((id) => selected.delete(id));
    tracking = forgetFriends(tracking, res.done);
    if (noticeOn) await store.set({ [KEY_TRACK]: tracking });
    renderFriends();
    body.prepend(h("div", { class: "rx-msg rx-result" },
      `Removed ${res.done.length}.` + (res.failed.length ? ` Failed: ${res.failed.length}.` : "") + (res.skipped.length ? ` Skipped: ${res.skipped.length} (stopped).` : "")));
  }
}

void main();
