// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-238.js:280-520 (messages page: tabs, paging, selection, batch actions, list and reading pane)
// The messages view at the top of /my/messages. Roblox's own page stays below it. It only reads: opening a message does not mark it read.
// With messages.actions: mark read or unread, archive, move back; each asks first and names the messages.
import { h, type Feature, type Start } from "../../../core";
import { date, dateTime } from "../../../core/format";
import { thumb } from "../../../core/lookups";
import { read, viewer, write } from "../../../core/net";
import { button, iconButton, mask, mount } from "../../../ui";
import { avatar, collapse, emptyState, reorder, skeleton, swap, tabs } from "../../../ui/flow.shared";
import { checkbox } from "../../../ui/forms.shared";
import { iRefresh } from "../../../ui/icons";
import { toast } from "../../../ui/toast.shared";
import { confirm } from "../../../ui/window.shared";
import { done, mayHaveWorked, must, NotDone } from "../net";
import * as M from "./model";

const PAGE = "#content,.private-message-page"; // Roblox's older page, and its newer one
const FOLD = "rx.msg.folded", TALL = 644, SMALL = 56;
export const feature: Feature = { on: "messages.view", pages: ["messages"], when: { near: PAGE }, slot: { at: PAGE, where: "first", height: TALL } };

const CSS = `
.top{display:flex;align-items:center;justify-content:space-between;height:${SMALL}px}
.card{border-radius:var(--rx-r3);background:var(--rx-surface-1);padding:8px 16px 16px;overflow:hidden}
.tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-height:48px}.tools>i{flex:1}
.two{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);gap:24px;height:432px}
.list,.pane{min-width:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
.row{display:flex;align-items:center;gap:8px;border-radius:var(--rx-r2)}
.row>.open{flex:1;min-width:0;display:grid;grid-template-columns:8px 32px minmax(0,1fr) auto;align-items:center;gap:10px;min-height:68px;padding:8px;border:0;border-radius:var(--rx-r2);background:none;color:inherit;font:inherit;text-align:left;cursor:pointer;transition:background-color var(--rx-dur-1) var(--rx-ease)}
.row>.open:hover{background:var(--rx-hover)}.row>.open[aria-current=true]{background:var(--rx-surface-3)}
.dot{width:8px;height:8px;border-radius:50%}.new .dot{background:var(--rx-emph)}.new .subject{font-weight:700;color:var(--rx-text-strong)}
.tx{min-width:0}.tx>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pane h3{overflow-wrap:anywhere}.pane a{color:var(--rx-text-strong);font-weight:600}
.text{white-space:pre-wrap;overflow-wrap:anywhere;margin:16px 0;max-width:72ch}.acts{display:flex;flex-wrap:wrap;gap:8px}
@media (max-width:860px){.two{grid-template-columns:minmax(0,1fr);height:auto}.list{max-height:320px}}`;
const when = (iso: string): string => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : date(d); };
const folded = (): boolean => { try { return localStorage.getItem(FOLD) === "1"; } catch { return false; } };

export const start: Start = (ctx) => {
  const me = viewer();
  if (!me) return; // signed out: the reserved space goes away
  const host = ctx.slot ?? h("div"), root = mount(host, { signal: ctx.signal, css: CSS });
  if (!ctx.slot) ctx.place(host, { at: PAGE, where: "first" });
  let route = M.parseRoute(location.hash), close = new AbortController(); // closing a folder ends its requests
  ctx.undo(() => close.abort());

  // ── one folder ──
  function folder(tab: M.Tab): HTMLElement {
    close.abort(); close = new AbortController();
    const life = { signal: AbortSignal.any([ctx.signal, close.signal]) }, over = () => life.signal.aborted;
    let page = route.tab === tab ? route.page : 1, data: M.Page | null = null, open = 0, busy = false, turn = 0;
    const picked = new Set<number>(), drawn = new Map<string, HTMLElement>();
    const listBox = h("div", { class: "list", role: "group", "aria-label": M.TAB_LABEL[tab] }), pane = h("div", { class: "pane", "aria-live": "polite" }), acts = h("div", { class: "tools", style: { minHeight: "0" } });
    if (tab !== "news") { mask(listBox, "chat"); mask(pane, "chat"); }
    const canAct = () => ctx.get("messages.actions") ? M.actionsFor(tab) : [];
    const entries = () => data?.entries ?? [], chosen = () => entries().filter((e) => picked.has(e.id));
    const say = h("span", { class: "muted small num", role: "status" }), again = iconButton({ icon: iRefresh, label: "Refresh", size: "s", onPress: () => void load(page) });
    const prev = button({ label: "Previous", kind: "quiet", size: "s", onPress: () => void load(page - 1) }), next = button({ label: "Next", kind: "quiet", size: "s", onPress: () => void load(page + 1) });

    // the row of actions: made once per setting. Each shows only while it fits something ticked: the open message has its own, with the same names
    let all: ReturnType<typeof checkbox> | null = null, doers: [M.Action, ReturnType<typeof button>][] = [];
    function makeActs(): void {
      const can = canAct();
      picked.clear();
      all = can.length ? checkbox({ label: "Tick all", onChange: (on) => { picked.clear(); if (on) for (const e of entries()) picked.add(e.id); rows(); } }) : null;
      doers = can.map((a) => [a, button({ label: M.ACTION_LABEL[a], size: "s", onPress: () => void act(a, chosen()) })]);
      acts.replaceChildren(...(all ? [all.el] : []), ...doers.map(([, b]) => b.el));
    }
    function tools(): void {
      const now = chosen(), n = entries().length, last = data?.totalPages ?? 1;
      all?.set({ checked: n > 0 && now.length === n, disabled: busy || !n });
      for (const [a, b] of doers) { const hits = M.targets(a, now).length; b.el.hidden = !hits; b.set({ disabled: busy || !hits, label: `${M.ACTION_LABEL[a]} (${hits})` }); }
      again.set({ disabled: busy }); prev.set({ disabled: busy || page <= 1 }); next.set({ disabled: busy || page >= last });
      prev.el.hidden = next.el.hidden = last <= 1 && page <= 1;
      say.textContent = data && last > 1 ? `Page ${page} of ${last}` : "";
    }
    const other = (e: M.Entry) => tab === "sent" ? e.to : e.from;
    function face(p: M.Person | null): HTMLElement {
      const el = avatar({ name: M.nameOf(p), size: 32 });
      if (p) void thumb(life, "users/avatar-headshot", p.id, "48x48").then((src) => { if (src) el.replaceWith(avatar({ name: M.nameOf(p), src, size: 32 })); }, () => {});
      return el;
    }
    function row(e: M.Entry): HTMLElement {
      const press = h("button", { type: "button", class: "open", "aria-label": `${e.isRead ? "" : "Unread. "}${tab === "sent" ? "To " : ""}${M.nameOf(other(e))}: ${e.subject}` },
        h("span", { class: "dot" }), face(other(e)), h("div", { class: "tx" }, h("div", { class: "muted small" }, `${tab === "sent" ? "To " : ""}${M.nameOf(other(e))}`), h("div", { class: "subject" }, e.subject), h("div", { class: "muted small" }, M.snippet(e.body))),
        h("span", { class: "muted small num", title: dateTime(e.created) }, when(e.created)));
      press.addEventListener("click", () => { if (open === e.id) return; open = e.id; current(); show(); });
      const tick = canAct().length ? checkbox({ label: `Tick ${e.subject}`, hideLabel: true, checked: picked.has(e.id), onChange: (on) => { if (on) picked.add(e.id); else picked.delete(e.id); tools(); } }) : null;
      const el = h("div", { class: `row${e.isRead ? "" : " new"}` }, tick?.el, press);
      if (tick) ticks.set(el, (on) => tick.set({ checked: on }));
      return el;
    }
    const ticks = new WeakMap<HTMLElement, (on: boolean) => void>();
    const keyOf = (e: M.Entry) => `${e.id}:${e.isRead}`;
    function current(): void { for (const e of entries()) drawn.get(keyOf(e))?.querySelector(":scope>.open")?.setAttribute("aria-current", String(e.id === open)); }
    /** Bring the rows in line with `data`. A row that did not change keeps its element, so scroll and focus stay. */
    function rows(): void {
      const want = entries(), keep = new Set(want.map(keyOf));
      for (const k of [...drawn.keys()]) if (!keep.has(k)) drawn.delete(k);
      void reorder(listBox, () => listBox.replaceChildren(...want.map((e) => { let el = drawn.get(keyOf(e)); if (!el) drawn.set(keyOf(e), el = row(e)); ticks.get(el)?.(picked.has(e.id)); return el; })));
      current(); tools();
    }
    function show(): void {
      const e = entries().find((x) => x.id === open);
      if (!data) return;
      if (!e) { void swap(pane, entries().length ? emptyState({ title: "Pick a message", text: "Reading it here does not mark it read." }) : null, { from: "fade" }); return; }
      const p = other(e), can = canAct().filter((a) => M.targets(a, [e]).length);
      pane.scrollTop = 0;
      void swap(pane, h("div", null, h("h3", null, e.subject), h("p", { class: "muted small" }, tab === "sent" ? "To " : "From ", p ? h("a", { href: `https://www.roblox.com/users/${p.id}/profile` }, p.name ? `${M.nameOf(p)} (@${p.name})` : M.nameOf(p)) : "Roblox", ` · ${dateTime(e.created)}`),
        h("div", { class: "text" }, e.body), h("div", { class: "acts" }, can.map((a) => button({ label: M.ACTION_LABEL[a], size: "s", onPress: () => void act(a, entries().filter((x) => x.id === e.id)) }).el))), { from: "fade" });
    }

    async function load(to: number): Promise<void> {
      const mine = ++turn, first = !data || to !== page;
      page = Math.max(1, to); busy = true; route = { tab, page };
      if (location.hash !== M.routeHash(route)) history.replaceState(history.state, "", M.routeHash(route)); // the address Roblox uses for this folder
      if (first) { data = null; open = 0; picked.clear(); drawn.clear(); listBox.replaceChildren(skeleton("box", { count: 6, height: 60 })); void swap(pane, null, { from: "fade" }); }
      tools();
      const got = await read(life, M.listUrl(route), { fresh: true, private: true, retry: false, parse: (v) => must(M.parsePage(v, tab), "messages") }).catch(() => null);
      if (over() || mine !== turn) return;
      busy = false;
      if (!got) {
        if (!first) { toast({ text: "Could not refresh. This is what was here before.", kind: "bad" }); tools(); return; }
        listBox.replaceChildren(emptyState({ title: "Messages could not be loaded", action: button({ label: "Try again", onPress: () => void load(page) }).el })); tools();
        return;
      }
      if (page > got.totalPages) { void load(got.totalPages); return; }
      data = got;
      for (const id of picked) if (!got.entries.some((e) => e.id === id)) picked.delete(id);
      if (!got.entries.some((e) => e.id === open)) open = 0;
      rows(); show();
      if (!got.entries.length) listBox.replaceChildren(emptyState({ title: M.EMPTY_TEXT[tab] }));
    }

    async function act(a: M.Action, from: readonly M.Entry[]): Promise<void> {
      const list = M.targets(a, from);
      if (busy || !list.length || !canAct().includes(a)) return;
      const t = M.confirmText(a, list);
      if (!await confirm({ title: t.title, body: [h("p", null, t.note), h("ul", null, t.lines.map((l) => h("li", null, l)))], confirm: t.confirm }) || over() || busy || !canAct().includes(a)) return;
      busy = true; tools();
      // the feature's own life, not the folder's: a change that was confirmed is not cut off by opening another tab
      const o = await M.runAction(a, list.map((e) => e.id), (w) => canAct().includes(a) ? done(write(ctx, w.url, { as: me!, body: w.body, parse: (v) => v })) : Promise.reject(new NotDone({ state: "refused", why: "cancelled", status: 0, retryAfter: null })), mayHaveWorked);
      toast({ text: M.outcomeText(a, o), kind: o.end === "done" ? "good" : "bad", ...(o.error instanceof NotDone && o.end !== "unknown" ? { body: o.error.message } : {}) });
      if (over()) return;
      busy = false;
      if (data) data = { ...data, entries: M.applyAction(data.entries, a, o.done) };
      for (const id of o.done) picked.delete(id);
      if (open && !entries().some((e) => e.id === open)) open = 0;
      rows(); show();
      if (o.done.length && !entries().length) void load(page > 1 ? page - 1 : 1); // the page is empty now: what comes next
    }

    ctx.watch(["messages.actions"], () => { if (over()) return; makeActs(); drawn.clear(); if (data) { rows(); show(); } });
    makeActs(); void load(page);
    return h("div", null, h("div", { class: "tools" }, acts, h("i"), again.el, prev.el, say, next.el), h("div", { class: "two" }, listBox, pane));
  }

  // ── around it ──
  let bar: ReturnType<typeof tabs<M.Tab>> | null = null;
  const fill = () => { if (!bar) { bar = tabs<M.Tab>({ label: "Message folders", value: route.tab, tabs: M.TABS.map((value) => ({ value, label: M.TAB_LABEL[value] })), panel: folder }); card.append(bar.el); } }; // folded: nothing is asked
  const card = h("div", { class: "card" }), fold = button({ label: "Hide", kind: "quiet", size: "s", onPress: () => {
    const shut = !folded();
    try { localStorage.setItem(FOLD, shut ? "1" : "0"); } catch { /* not remembered */ }
    size(shut); if (!shut) fill();
    void collapse(card, !shut);
  } });
  const size = (shut: boolean) => { fold.set({ label: shut ? "Show" : "Hide" }); fold.el.setAttribute("aria-expanded", String(!shut)); host.style.minHeight = `${SMALL}px`; };
  if (folded()) card.hidden = true; else fill();
  size(folded()); host.style.marginBottom = "24px"; // Roblox's own title follows
  root.box.append(h("div", { class: "top" }, h("h2", null, "Messages"), fold.el), card);
  ctx.url(() => { const r = M.parseRoute(location.hash); if (r.tab !== route.tab) { route = r; bar?.set({ value: r.tab }); } }); // Roblox's own folders below were used
};
