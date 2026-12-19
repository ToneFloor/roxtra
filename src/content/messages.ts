// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-238.js:280-520 (messages page: tabs, paging, selection, batch actions and their error texts, list + reading pane)
// Clean messages view on roblox.com/my/messages (messages.view; loaded by pages/misc.ts as content/messages-ui.js). Sits at the top of
// Roblox's #content, in the page flow (never floating, so never on the chat); Roblox's own page stays below it and a Hide button folds
// this view to one pill (remembered on this device). Reads only: one GET per tab page. Opening a message does NOT mark it read.
// With messages.actions (default OFF): Mark read / Mark unread / Archive / Move to inbox for one message or the ticked ones, each after a
// confirm that lists the messages. No observer, no timer.
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { rbx, thumb, getAuthedUserId } from "../shared/api";
import { confirmDialog } from "../shared/confirm";
import { formatDate, formatDateTime } from "../shared/dateFormat";
import * as M from "../shared/messages";

const CSS = `
#rx-msg{margin:0 0 16px;font:14px/1.4 var(--rx-font);color:var(--rx-text)}
#rx-msg *{box-sizing:border-box}
#rx-msg .rx-mh{display:flex;align-items:center;gap:8px;margin:0 0 8px}
#rx-msg .rx-mh h2{margin:0;font-size:20px;font-weight:700;color:var(--rx-text-strong)}
#rx-msg .rx-mh .rx-tag{font-size:11px;font-weight:700;letter-spacing:.04em;color:var(--rx-text-muted)}
#rx-msg .rx-mh .rx-sp{flex:1}
#rx-msg button{min-height:30px;padding:0 12px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-pill);background:none;color:var(--rx-text-strong);font:600 13px/1 var(--rx-font);cursor:pointer}
#rx-msg button:hover:not(:disabled){background:var(--rx-hover)}
#rx-msg button:disabled{opacity:.5;cursor:default}
#rx-msg .rx-mbox{border:1px solid var(--rx-line);border-radius:var(--rx-r3);background:var(--rx-surface-1);overflow:hidden}
#rx-msg [role=tablist]{display:flex;gap:4px;padding:8px 8px 0;border-bottom:1px solid var(--rx-line)}
#rx-msg [role=tab]{border:0;border-bottom:2px solid transparent;border-radius:0;padding:0 12px;min-height:36px;color:var(--rx-text-muted)}
#rx-msg [role=tab][aria-selected=true]{color:var(--rx-text-strong);border-bottom-color:var(--rx-emph)}
#rx-msg .rx-mbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--rx-line)}
#rx-msg .rx-mbar .rx-sp{flex:1}
#rx-msg .rx-mbar label{display:inline-flex;align-items:center;gap:6px;color:var(--rx-text-muted)}
#rx-msg .rx-mgrid{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);min-height:360px}
@media (max-width:860px){#rx-msg .rx-mgrid{grid-template-columns:1fr}}
#rx-msg ul{list-style:none;margin:0;padding:0;border-right:1px solid var(--rx-line);max-height:560px;overflow:auto}
#rx-msg li{display:grid;grid-template-columns:auto 8px 32px minmax(0,1fr) auto;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--rx-line);cursor:pointer}
#rx-msg li:hover{background:var(--rx-hover)}
#rx-msg li[aria-selected=true]{background:var(--rx-surface-3)}
#rx-msg li .rx-dot{width:8px;height:8px;border-radius:50%}
#rx-msg li.rx-unread .rx-dot{background:var(--rx-emph)}
#rx-msg li.rx-unread .rx-subj{font-weight:700;color:var(--rx-text-strong)}
#rx-msg img.rx-av{width:32px;height:32px;border-radius:50%;background:var(--rx-surface-3);object-fit:cover}
#rx-msg .rx-who{font-size:12px;color:var(--rx-text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#rx-msg .rx-subj{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#rx-msg .rx-snip{font-size:12px;color:var(--rx-text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#rx-msg .rx-date{font-size:12px;color:var(--rx-text-muted);white-space:nowrap}
#rx-msg .rx-pane{padding:16px;min-width:0}
#rx-msg .rx-pane h3{margin:0 0 6px;font-size:18px;color:var(--rx-text-strong);overflow-wrap:anywhere}
#rx-msg .rx-pane .rx-meta{color:var(--rx-text-muted);font-size:12px;margin:0 0 12px}
#rx-msg .rx-pane .rx-meta a{color:var(--rx-text-strong);font-weight:600}
#rx-msg .rx-pane .rx-body{white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 12px}
#rx-msg .rx-pane .rx-acts{display:flex;flex-wrap:wrap;gap:8px}
#rx-msg .rx-empty{padding:24px 16px;color:var(--rx-text-muted)}
#rx-msg.rx-folded .rx-mbox{display:none}
`;

let s: Settings = {};
let root: HTMLElement | null = null;
let route: M.Route = M.parseRoute(location.hash);
let page: M.Page | null = null;
let openId = 0;
let picked = new Set<number>();
let busy = false;
let loadSeq = 0;
const FOLD = "rx.msg.folded";
const actionsOn = () => s["messages.actions"] === true;
const fmt = () => s["ui.dateFormat"];
const off = () => s["messages.view"] === false;

const name = (p: M.Person | null) => p ? (p.display || p.name) : "Roblox";
function avatar(p: M.Person | null): HTMLImageElement {
  const img = h("img", { class: "rx-av", alt: "", loading: "lazy" });
  if (p) void thumb("users/avatar-headshot", p.id, "48x48").then((u) => { if (u) img.src = u; });
  return img;
}
function shortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : formatDate(d, fmt());
}

function render(): void {
  if (!root) return;
  const folded = localStorage.getItem(FOLD) === "1";
  root.classList.toggle("rx-folded", folded);
  const head = h("div", { class: "rx-mh" }, h("h2", null, "Messages"), h("span", { class: "rx-tag" }, "ROXTRA VIEW"), h("span", { class: "rx-sp" }),
    h("button", { type: "button", class: "rx-fold", "aria-expanded": String(!folded), onclick: () => { localStorage.setItem(FOLD, folded ? "0" : "1"); render(); } }, folded ? "Show" : "Hide"));
  if (folded) { root.replaceChildren(head); return; }
  const tabs = h("div", { role: "tablist", "aria-label": "Message folders" }, M.TABS.map((t) =>
    h("button", { type: "button", role: "tab", "data-tab": t, "aria-selected": String(route.tab === t), onclick: () => go({ tab: t, page: 1 }) }, M.TAB_LABEL[t])));
  const entries = page?.entries ?? [];
  const acts = actionsOn() ? M.actionsFor(route.tab) : [];
  const bar = h("div", { class: "rx-mbar" });
  if (acts.length && entries.length) {
    const all = h("input", { type: "checkbox", "aria-label": "Tick all on this page" }) as HTMLInputElement;
    all.checked = entries.every((e) => picked.has(e.id));
    all.onchange = () => { picked = all.checked ? new Set(entries.map((e) => e.id)) : new Set(); render(); };
    const chosen = entries.filter((e) => picked.has(e.id));
    bar.append(h("label", null, all, chosen.length ? `${chosen.length} ticked` : "Tick all"),
      ...acts.map((a) => h("button", { type: "button", "data-act": a, disabled: busy || !M.targets(a, chosen).length, onclick: (ev: Event) => { if (ev.isTrusted) void act(a, chosen); } }, M.ACTION_LABEL[a])));
  }
  const total = page?.totalPages ?? 1;
  bar.append(h("span", { class: "rx-sp" }),
    h("button", { type: "button", "data-nav": "refresh", disabled: busy, onclick: () => void load() }, "Refresh"),
    h("button", { type: "button", "data-nav": "prev", disabled: busy || route.page <= 1, onclick: () => go({ ...route, page: route.page - 1 }) }, "Previous"),
    h("span", { class: "rx-date" }, `Page ${route.page} of ${total}`),
    h("button", { type: "button", "data-nav": "next", disabled: busy || route.page >= total, onclick: () => go({ ...route, page: route.page + 1 }) }, "Next"));
  const list = h("ul", { role: "listbox", "aria-label": M.TAB_LABEL[route.tab] });
  for (const e of entries) {
    const who = route.tab === "sent" ? e.to : e.from;
    const tick = acts.length ? h("input", { type: "checkbox", "aria-label": "Tick " + e.subject, onclick: (ev: Event) => ev.stopPropagation() }) as HTMLInputElement : h("span");
    if (tick instanceof HTMLInputElement) { tick.checked = picked.has(e.id); tick.onchange = () => { tick.checked ? picked.add(e.id) : picked.delete(e.id); render(); }; }
    list.append(h("li", { role: "option", "data-id": e.id, class: e.isRead ? "" : "rx-unread", "aria-selected": String(openId === e.id), onclick: () => { openId = e.id; render(); } },
      tick, h("span", { class: "rx-dot", title: e.isRead ? "" : "Unread" }), avatar(who),
      h("div", { style: { minWidth: "0" } }, h("div", { class: "rx-who" }, (route.tab === "sent" ? "To " : "") + name(who)), h("div", { class: "rx-subj" }, e.subject), h("div", { class: "rx-snip" }, M.snippet(e.body))),
      h("span", { class: "rx-date", title: formatDateTime(e.created, fmt()) }, shortDate(e.created))));
  }
  const pane = h("div", { class: "rx-pane", "aria-live": "polite" });
  const cur = entries.find((e) => e.id === openId);
  if (!page) pane.append(h("div", { class: "rx-empty" }, busy ? "Loading…" : "Messages could not be loaded.", busy ? null : h("div", { style: { marginTop: "8px" } }, h("button", { type: "button", onclick: () => void load() }, "Try again"))));
  else if (!entries.length) pane.append(h("div", { class: "rx-empty" }, M.EMPTY_TEXT[route.tab]));
  else if (!cur) pane.append(h("div", { class: "rx-empty" }, "Pick a message to read it. Reading here does not mark it read."));
  else {
    const who = route.tab === "sent" ? cur.to : cur.from;
    const link = who ? h("a", { href: `/users/${who.id}/profile` }, `${name(who)} (@${who.name})`) : "Roblox";
    pane.append(h("h3", null, cur.subject), h("div", { class: "rx-meta" }, route.tab === "sent" ? "To " : "From ", link, " · ", formatDateTime(cur.created, fmt())),
      h("div", { class: "rx-body" }, cur.body),
      acts.length ? h("div", { class: "rx-acts" }, acts.filter((a) => M.targets(a, [cur]).length).map((a) =>
        h("button", { type: "button", "data-one": a, disabled: busy, onclick: (ev: Event) => { if (ev.isTrusted) void act(a, [cur]); } }, M.ACTION_LABEL[a]))) : "");
  }
  root.replaceChildren(head, h("div", { class: "rx-mbox" }, tabs, bar, h("div", { class: "rx-mgrid" }, list, pane)));
}

function go(r: M.Route): void {
  route = r; openId = 0; picked = new Set();
  // keep Roblox's own app on the same folder (it routes on the same #!/<tab> hash)
  if (location.hash !== M.routeHash(r)) history.replaceState(history.state, "", M.routeHash(r));
  void load();
}

async function load(): Promise<void> {
  const seq = ++loadSeq;
  busy = true; render();
  const r = route;
  const got = await rbx<unknown>(M.listUrl(r), { fresh: true, retry429: false }).then((j) => M.parsePage(j, r.tab)).catch(() => null);
  if (seq !== loadSeq) return;
  busy = false;
  page = got;
  if (got && r.page > got.totalPages && got.totalPages >= 1) { route = { ...r, page: got.totalPages }; return void load(); }
  render();
}

async function act(a: M.Action, chosen: M.Entry[]): Promise<void> {
  const list = M.targets(a, chosen);
  if (!list.length || busy || !actionsOn()) return;
  const t = M.confirmText(a, list);
  const ok = await confirmDialog({ title: t.title, body: [t.note, h("ul", null, t.lines.map((l) => h("li", null, l)))], confirm: t.confirm, danger: a === "archive" });
  if (!ok || !actionsOn()) return;
  busy = true; render();
  const done: number[] = [];
  let failed = 0;
  for (const w of M.writes(a, list.map((e) => e.id))) {
    const res = await rbx<unknown>(w.url, { method: "POST", body: w.body, fresh: true, retry429: false }).catch(() => null);
    const okIds = res === null ? null : M.succeeded(w.body.messageIds, res);
    if (!okIds) { failed += w.body.messageIds.length; break; }
    done.push(...okIds); failed += w.body.messageIds.length - okIds.length;
  }
  busy = false;
  if (page) page = { ...page, entries: M.applyAction(page.entries, a, done) };
  for (const id of done) picked.delete(id);
  if (a === "archive" || a === "unarchive") { if (done.includes(openId)) openId = 0; if (page && !page.entries.length && route.page > 1) return go({ ...route, page: route.page - 1 }); }
  render();
  if (failed) void confirmDialog({ title: "Not everything changed", body: `Roblox did not take ${failed} of ${list.length}. Refresh to see the current state.`, confirm: "OK", cancel: "Close" });
}

async function mount(): Promise<void> {
  if (root) return;
  const me = await getAuthedUserId().catch(() => 0);
  if (!me || off()) return;
  const content = await waitFor<HTMLElement>("#content", 10000);
  if (!content || root || off()) return;
  injectStyle("rx-msg-style", CSS);
  root = h("section", { id: "rx-msg", "aria-label": "Messages (Roxtra view)" });
  content.prepend(root);
  void load();
}

function apply(next: Settings): void {
  const hadActions = actionsOn();
  s = next;
  if (s["messages.view"] === false) { root?.remove(); root = null; return; }
  if (!root) void mount();
  else if (hadActions !== actionsOn()) { picked = new Set(); render(); }
}
export const ready = loadSettings().then((v) => { apply(v); watchSettings(apply); });
