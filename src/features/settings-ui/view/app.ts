// The settings page: topics, tabs, rows, search, Your changes. The same code on ROXTRA's own page and in the panel on Roblox's settings page.
// Rows on screen are built first, the rest in short slices behind the first paint. Every row stays in the page; views only choose which show.
import { many } from "../../../core/format";
import { iDown, iExternal, iGear, iHistory, iSearch } from "../../../ui/icons";
import * as kit from "./kit";
import { button, emptyState, enter, enterAll, failed, glide, h, reorder, rollingNumber, toast, undoable } from "./kit";
import { blockText, childrenOf, pick, type Picked, type Where } from "./pick";
import { fullPageOnly, groupName, isChanged, order, QUICK, tabOf, tabsOf, TOPICS, type Opt, type Tab, type Value, type Values } from "../model";
import { createSaves, resetPlan, undoOf, type Patch, type Undo } from "../save";
import { tokens } from "../search";
import { keyNames } from "../../catalog-buying/public";
import type { Get, themes } from "../../look/public";
import type { FriendData } from "../friends";
import type { Ask } from "../previews/data";
import type { SettingsStore } from "../store";
import { iSliders, TOPIC_ICON } from "./icons";
import { loadManage, loadMore, once } from "./parts";
import { makeDock } from "./dock";
import { makeRow, type Row, type RowEnv } from "./row";

export type AppOptions = {
  /** Inside a kit mount. */
  box: HTMLElement;
  signal: AbortSignal;
  inRoblox: boolean;
  all: readonly Opt[];
  store: SettingsStore;
  /** Where the examples get the account's own data. null: samples only. */
  ask: Ask | null;
  friends: FriendData;
  /** The search box above the list. It belongs to the page around this. */
  search: { get(): string; set(q: string): void; focus(): void };
  /** Goes above the topics: the page's name and search box. The panel has its own header. */
  rail?: HTMLElement;
  themes(): ReturnType<typeof themes>;
  /** Where to begin, and what to do when the user goes somewhere. */
  start: string;
  went(key: string): void;
  /** Matches among Roblox's own settings, drawn by the panel. */
  others?(q: string, ours: number): number;
  /** The topic list opened or closed. Narrow screens open it from a button above the list. */
  menu?(open: boolean): void;
};
export type App = { go(key: string, quiet?: boolean): void; search(): void; /** What it shows from outside has changed: draw it again, right here. */ redraw(): void; menu(open: boolean): boolean; destroy(): void };

/** Wait until `el` has drawn itself: the same height for three frames, 12 frames at most. A covered tab draws none, so a timer helps. */
async function steady(el: HTMLElement): Promise<void> {
  for (let i = 0, same = 0, was = 0; i < 12 && same < 3; i++) {
    const now = el.offsetHeight;
    same = now && now === was ? same + 1 : 0; was = now;
    await new Promise<void>((next) => { const t = setTimeout(next, 50); requestAnimationFrame(() => { clearTimeout(t); next(); }); });
  }
}

export async function mountApp(o: AppOptions): Promise<App> {
  const { inRoblox, all, store, signal } = o;
  const opts = inRoblox ? all.filter((x) => !fullPageOnly(x)) : all;
  const every = new Map(all.map((x) => [x.id, x])), here = new Map(opts.map((x) => [x.id, x])), defaults: Values = Object.fromEntries(all.map((x) => [x.id, x.default]));
  const first = await store.read();
  signal.throwIfAborted();

  // ── the frame ──
  const title = h("h1", null), status = h("p", { id: "status", class: "muted", role: "status" }), tabBar = h("nav", { id: "tabs", "aria-label": "Sections", hidden: true });
  const packs = h("div", { class: "themes", hidden: true }), manage = h("section", { id: "manage", hidden: true }), list = h("div", { class: "list" }), empty = h("div", { class: "empty", hidden: true });
  const dockBox = h("aside", { class: "example-dock", "aria-label": "Setting preview" });
  const native = h("section", { id: "site-results", "aria-label": "Roblox settings", hidden: true });
  const panes = h("div", { class: "panes" }, h("div", { class: "col" }, list, empty), dockBox);
  const root = h("main", { id: "root", tabindex: "-1" }, h("header", null, title, status), native, tabBar, packs, manage, panes);
  const nav = h("nav", { id: "nav", "aria-label": "Settings" }), shell = h("div", { id: "shell" }, h("aside", { class: "rail" }, o.rail, nav), root);

  // ── where we are ──
  const tabs = tabsOf(opts);
  let key = "quick", q = "", unfolded = new Set<string>(), picked: Picked = { show: new Set(), context: new Set() }, view = "";
  const tab = (): Tab | undefined => tabs.find((t) => t.key === key);
  const where = (): Where => q ? "search" : key === "changed" ? "changed" : key === "manage-settings" || key === "about" ? "manage" : tab() ? "tab" : "quick";

  // ── saving ──
  const rows = new Map<string, Row>();
  const saves = createSaves(first, { write: store.write, read: store.read, show: (_, ids) => sync(ids) });
  const values = () => saves.values;
  let openUndo: (() => void) | null = null;
  /** Say what happened and offer to take it back, until someone changes one of these again. */
  function offerUndo(text: string, u: Undo, focus?: Row): void {
    openUndo?.();
    const drop = () => { t.close(); taken(); openUndo = null; };
    const taken = saves.offer(u, () => drop());
    const t = undoable(text, async () => {
      taken(); openUndo = null;
      for (const id of Object.keys(u.undo)) rows.get(id)?.drop(); // a half-typed text is part of what is undone
      const back = saves.commit(u.undo, u.expected);
      focus?.focus();
      if (!await back) toast({ text: "Couldn't undo. Check the latest settings.", kind: "bad" });
    });
    openUndo = drop;
  }
  async function set(id: string, v: Value): Promise<boolean> {
    const was = values()[id], row = rows.get(id);
    if (was === v) return true;
    const reset = where() === "changed" && was !== undefined && v === defaults[id];
    const saving = saves.commit({ [id]: v });
    if (reset && row) offerUndo(`${row.o.title} reset`, { undo: { [id]: was }, expected: { [id]: v } }, row);
    const ok = await saving;
    if (!ok) { if (row?.o.type !== "textarea") toast({ text: "Couldn't save", kind: "bad" }); }
    else if (inRoblox && !reset && !saves.busy) toast({ text: "Saved", kind: "good", ms: 1400 });
    return ok;
  }
  /** Several at once: a preset, a reset. */
  async function apply(patch: Patch, text: string): Promise<boolean> {
    const u = undoOf(patch, values()), ok = await saves.commit(patch);
    if (ok) offerUndo(text, u); else toast({ text: "Couldn't save", kind: "bad" });
    return ok;
  }
  /** What somebody typed goes only after a question: the seconds of "Undo" are short for a page of CSS. */
  async function resetIds(ids: readonly string[], ask: string, what: (n: number) => string): Promise<void> {
    const plan = () => resetPlan(ids, values(), defaults), typed = Object.entries(plan()?.undo ?? {}).flatMap(([id, v]) => { const o = every.get(id); return o?.type === "textarea" && String(v).trim() ? [o.title] : []; });
    if (typed.length && !await kit.confirm({ signal, title: `Reset ${ask}?`, body: `What you typed goes too: ${typed.join(", ")}. You can undo this right after.`, confirm: "Reset", danger: true })) return;
    const p = plan();
    if (p) await apply(p.expected, what(Object.keys(p.undo).length));
  }

  // ── rows ──
  const env: RowEnv = {
    set, inRoblox,
    details: async (id) => (await loadMore())[id]?.more ?? "",
    jump(id) {
      const go = () => { const r = build(id); r.el.scrollIntoView({ block: "center" }); r.focus(); void enter(r.el, { from: "fade" }); };
      if (picked.show.has(id) || picked.context.has(id)) return go();
      const t = tabs.find((x) => x.name === tabOf(every.get(id)!));
      if (t) { api.go(t.key); go(); }
    },
    done: () => { if (where() === "changed") draw(); },
    reset: (id) => void resetIds([id], `“${every.get(id)?.title}”`, () => `${every.get(id)?.title} reset`),
    preview: (id, box) => dock.inline(id, box),
  };
  type Group = { name: string; head: HTMLElement; count: HTMLElement; reset: ReturnType<typeof button>; ids: string[] };
  const groups: Group[] = [], place: string[] = [], depths = new Map<string, number>(), slots = new Map<string, Comment>();
  const names = [...new Set([...QUICK.map((id) => here.get(id)?.group), ...opts.map((x) => x.group)])].filter((x): x is Opt["group"] => !!x);
  for (const name of names) {
    const title = groupName(name), mine = order(opts.filter((x) => x.group === name)), count = h("span", { class: "gc num muted" });
    const reset = button({ label: "Reset group", kind: "quiet", size: "s", onPress: () => resetIds(g.ids, `the ${title} group`, (n) => `${title}: ${many(n, "setting")} reset`) });
    reset.el.classList.add("gres"); reset.el.setAttribute("aria-label", `Reset the ${title} group to its defaults`);
    const g: Group = { name, count, reset, ids: mine.map((x) => x.opt.id), head: h("div", { class: "grp", id: `g-${name.replaceAll(" ", "-")}`, "data-group": name, hidden: true }, h("h2", null, title), count, reset.el) };
    groups.push(g); list.append(g.head);
    for (const { opt, depth } of mine) { const spot = document.createComment(""); place.push(opt.id); depths.set(opt.id, depth); slots.set(opt.id, spot); list.append(spot); }
  }
  function build(id: string): Row {
    let r = rows.get(id);
    if (!r) {
      r = makeRow(here.get(id)!, depths.get(id) ?? 0, { ...env, preview: dock.has(id) ? env.preview : null });
      r.el.hidden = true;
      rows.set(id, r);
      slots.get(id)!.replaceWith(r.el);
      paint(r);
    }
    return r;
  }
  function paint(r: Row): void {
    const v = values();
    r.draw(v[r.o.id] ?? r.o.default);
    r.block(blockText(r.o, v, every, here));
    r.el.classList.toggle("changed", isChanged(r.o, v));
  }

  // ── Quick settings: the children of a switch behind one button ──
  const folds = new Map<string, HTMLElement>();
  function fold(id: string): void {
    const n = childrenOf(id, opts).length, row = rows.get(id);
    if (!n || !row) return;
    let b = folds.get(id);
    if (!b) {
      const btn = button({ label: many(n, "more option"), icon: iDown, kind: "quiet", size: "s", onPress: () => { if (!unfolded.delete(id)) unfolded.add(id); draw(); } });
      b = btn.el; b.classList.add("disclosure"); folds.set(id, b);
      row.el.querySelector(".acts")?.prepend(b);
    }
    b.hidden = where() !== "quick";
    b.setAttribute("aria-expanded", String(unfolded.has(id)));
    b.setAttribute("aria-label", `${row.o.title}. ${unfolded.has(id) ? "Hide" : "Show"} ${many(n, "more option")}`);
  }
  /** The live shortcut under Power Search, on Quick settings only. */
  function shortcut(): void {
    const r = rows.get("search.enabled"), s = here.get("search.shortcut");
    if (!r || !s || q) return;
    const keys = String(values()[s.id] ?? s.default);
    if (where() !== "quick" || keys === "off" || blockText(s, values(), every, here)) return r.words(null);
    const [mod, k] = keyNames(keys);
    r.words(["Press ", h("kbd", null, mod), " + ", h("kbd", null, k), " to find games, people, items and communities."]);
  }

  // ── drawing a view ──
  const count = rollingNumber(0);
  count.el.classList.add("ct");
  function counts(): void {
    let total = 0;
    for (const g of groups) { const n = g.ids.filter((id) => isChanged(here.get(id)!, values())).length; total += n; g.reset.set({ disabled: !n }); }
    count.set({ value: total });
    const n = [...picked.show].filter((id) => where() !== "changed" || isChanged(here.get(id)!, values())).length + found;
    const now = where();
    status.textContent = now === "search" ? many(n, "match", "matches") : now === "changed" ? `${total} of ${opts.length} settings changed` : now === "manage" || inRoblox ? "" : "Changes save automatically"; // Roblox's side has nothing beside its title
  }
  /** Only these settings changed: their rows, the rows that hang on them, and the counters. */
  function sync(ids: readonly string[]): void {
    const hit = new Set(ids);
    for (const r of rows.values()) if (hit.has(r.o.id) || r.o.parent || r.o.requires) paint(r);
    if (where() === "changed") draw(); else counts(); // a setting changed in another tab gets its row here; one being edited keeps its own
    if (hit.has("search.shortcut") || hit.has("search.enabled")) shortcut();
    dock.sync(values()); managed?.sync();
  }
  let more: Awaited<ReturnType<typeof loadMore>> = {}, found = 0;
  function draw(): void {
    const now = where(), was = view, t = tab(), focus = (root.getRootNode() as Document | ShadowRoot).activeElement;
    view = q ? "search" : key;
    const same = view === was;
    picked = pick({ where: now, what: q || t?.name || "", opts, map: here, cur: values(), more, unfolded, busy: (id) => { const r = rows.get(id); return !!r && r.o.type !== "toggle" && (r.el.contains(focus) || !r.calm()); } });
    const shown = [...picked.show, ...picked.context];
    for (const id of shown) build(id);
    const grouped = now === "search" || now === "changed";
    const change = () => {
      for (const [id, r] of rows) {
        const on = picked.show.has(id), ctx = picked.context.has(id);
        r.el.hidden = !on && !ctx;
        r.el.classList.toggle("ctx", ctx);
        if (on || ctx) { r.find(on ? q : "", more[id]?.more ?? ""); r.resettable(now === "changed" && on && isChanged(r.o, values())); }
      }
      for (const g of groups) {
        const n = g.ids.filter((id) => picked.show.has(id) && (now !== "changed" || isChanged(here.get(id)!, values()))).length;
        g.head.hidden = !grouped || !g.ids.some((id) => picked.show.has(id));
        g.count.textContent = String(n);
      }
      // the rows between two headings are one card
      let end: Element | null = null, top = true;
      for (const el of list.children) if (!(el as HTMLElement).hidden) {
        const row = el.classList.contains("row");
        el.classList.toggle("first", row ? !end : top); end?.classList.toggle("last", !row);
        end = row ? el : null; top = false;
      }
      end?.classList.add("last");
    };
    if (same && was) void reorder(list, change);
    else { change(); if (was) void enterAll([...list.children].filter((e): e is HTMLElement => e instanceof HTMLElement && !e.hidden)); }

    found = o.others?.(q, picked.show.size) ?? 0;
    const none = grouped && !picked.show.size && !found;
    if (none) {
      // the panel leaves some settings out: say that they exist, and where
      const away = now === "search" && inRoblox ? pick({ where: "search", what: q, opts: all, map: every, cur: values(), more, unfolded, busy: () => false }).show.size : 0;
      empty.replaceChildren(emptyState(now === "search" ? { icon: iSearch, title: away ? `${many(away, "match", "matches")} in All settings` : `No settings match “${q}”`, text: away ? "Account actions and custom CSS are only there." : "Try a shorter or different word, like “trade”, “server” or “dark”.",
        action: away ? button({ label: "All settings", kind: "primary", onPress: () => store.openFull(q) }).el : button({ label: "Clear search", kind: "primary", onPress: () => { o.search.set(""); api.search(); o.search.focus(); } }).el }
        : { icon: iHistory, title: "Nothing has been changed yet", text: "Every setting is still at its default.", action: button({ label: "Quick settings", kind: "primary", onPress: () => api.go("quick") }).el }));
      if (empty.hidden) void enter(empty);
    }
    empty.hidden = !none;

    title.textContent = q ? "Search results" : now === "tab" ? TOPICS[t!.topic]!.title : now === "changed" ? "Your changes" : now === "manage" ? "Manage settings" : "Quick settings";
    root.className = [now === "quick" && "quick", grouped && "results", now === "changed" && "changes", now === "manage" && "managing"].filter(Boolean).join(" ");
    mark(q ? null : now === "tab" ? TOPICS[t!.topic]!.title : now === "manage" ? "manage-settings" : key);
    drawTabs(now === "tab" ? t : undefined);
    packs.hidden = now !== "tab" || t?.name !== "Appearance";
    if (!packs.hidden) openThemes().catch(() => toast({ text: "Couldn't load theme packs. Open this tab again to retry.", kind: "bad" }));
    manage.hidden = now !== "manage";
    // drawn once: its presets count what is set now, not what was when it was left
    if (now === "manage") openManage().then(() => managed?.sync()).catch(() => { if (where() === "manage") manage.replaceChildren(failed("Couldn't load this page. Nothing was changed.", null, draw)); });
    for (const id of QUICK) fold(id);
    shortcut(); counts();
    dock.show(now === "manage" ? [] : place.filter((id) => picked.show.has(id)));
  }

  // ── tabs of a topic ──
  const line = h("i", { class: "mark" });
  let barOf = -1;
  function drawTabs(t: Tab | undefined): void {
    tabBar.hidden = !t;
    if (!t) { barOf = -1; return; }
    if (barOf !== t.topic) {
      barOf = t.topic;
      line.removeAttribute("style"); // a new topic: the line starts there, it does not fly in
      tabBar.replaceChildren(line, ...tabs.filter((x) => x.topic === t.topic).map((x) => { const b = button({ label: x.name, kind: "quiet", onPress: () => api.go(x.key) }).el; b.dataset["key"] = x.key; return b; }));
    }
    for (const b of tabBar.querySelectorAll<HTMLElement>("[data-key]")) {
      const on = b.dataset["key"] === t.key;
      if (on) { b.setAttribute("aria-current", "page"); b.scrollIntoView({ block: "nearest", inline: "nearest" }); glide(line, b); } else b.removeAttribute("aria-current");
    }
  }

  // ── topics ──
  const spot = h("i", { class: "mark" }), links = new Map<string, HTMLElement>();
  function link(id: string, to: string, icon: string, label: string, hint?: string, extra?: HTMLElement): void {
    const b = button({ label, icon, kind: "quiet", wide: true, onPress: () => api.go(to) }).el;
    b.id = `nav-${to}`;
    if (hint) b.querySelector(".k-tx")!.append(h("small", null, hint));
    if (extra) b.append(extra);
    links.set(id, b); nav.append(b);
  }
  nav.append(spot, h("h2", null, "General"));
  link("quick", "quick", iSliders, "Quick settings");
  link("changed", "changed", iHistory, "Your changes", undefined, count.el);
  nav.append(h("h2", null, "All categories"));
  TOPICS.forEach((t, i) => { const f = tabs.find((x) => x.topic === i); if (f) link(t.title, f.key, TOPIC_ICON[t.icon], t.title, inRoblox ? undefined : t.hint); });
  link("manage-settings", "manage-settings", iGear, "Manage settings");
  if (inRoblox) {
    const full = button({ label: "All settings", icon: iExternal, kind: "quiet", onPress: () => store.openFull("") }).el;
    full.id = "full-options";
    nav.append(full, h("p", { class: "muted small" }, "Account actions and custom CSS are only in All settings."));
  }
  function mark(id: string | null): void {
    for (const [k, b] of links) if (k === id) { b.setAttribute("aria-current", "page"); if (b.offsetWidth) glide(spot, b); } else b.removeAttribute("aria-current");
    spot.hidden = id === null;
  }
  new ResizeObserver(() => { const on = nav.querySelector<HTMLElement>("[aria-current]"); if (on?.offsetWidth) { spot.removeAttribute("style"); glide(spot, on); } }).observe(nav);

  // ── the parts that load when opened ──
  let managed: { sync(): void; about(): void } | null = null;
  const openManage = once(async () => {
    const m = await loadManage();
    if (signal.aborted) return;
    managed = m.mountManage(kit, { box: manage, signal, inRoblox, opts, store, friends: o.friends, values, defaults, apply, commit: saves.commit, offer: offerUndo, title: (id: string) => every.get(id)?.title ?? id });
  });
  const openThemes = once(async () => {
    packs.setAttribute("aria-busy", "true");
    try {
      const el = (await o.themes()).themePacks({ get: ((id: string) => values()[id]) as Get, signal, embedded: inRoblox });
      if (signal.aborted) return;
      packs.append(el);
      await steady(el);
      void enter(el, { from: "fade" });
    } finally { packs.removeAttribute("aria-busy"); void enter(panes, { from: "fade" }); }
  });
  const dock = makeDock({ box: dockBox, root: shell, list, signal, values, map: every, row: (id) => rows.get(id)?.el ?? null, ask: o.ask });

  const api: App = {
    go(to, quiet = false) {
      const known = to === "quick" || to === "changed" || to === "manage-settings" || to === "about" || tabs.some((t) => t.key === to), next = known ? to : "quick";
      if (next !== key) unfolded = new Set();
      key = next; q = "";
      o.search.set("");
      if (!quiet) o.went(next);
      const wasOpen = api.menu(false);
      draw();
      if (wasOpen) root.focus({ preventScroll: true });
      if (next === "about") void openManage().then(() => managed?.about(), () => {}); else if (!quiet) scrollTo(0, 0);
    },
    search() {
      const next = o.search.get().trim();
      const run = () => { q = tokens(o.search.get()).length ? o.search.get().trim() : ""; api.menu(false); draw(); scrollTo(0, 0); };
      if (!next || Object.keys(more).length) return run();
      loadMore().then((m) => { more = m; if (!signal.aborted) run(); }, () => toast({ text: "Couldn't load search. Try again.", kind: "bad" }));
    },
    redraw: draw,
    menu(open) { const was = nav.classList.contains("open"); nav.classList.toggle("open", open); if (was !== open) { o.menu?.(open); if (open) void enter(nav, { from: "up" }); } return was; },
    destroy() { openUndo?.(); },
  };
  key = o.start; if (where() === "quick") key = "quick";
  o.box.append(shell);
  draw();
  if (o.search.get()) api.search();
  signal.addEventListener("abort", store.watch((v) => saves.arrived(v)), { once: true });
  signal.addEventListener("abort", () => api.destroy(), { once: true });
  shell.classList.add("ready");

  // the rest of the rows, 8 ms at a time
  const rest = place.filter((id) => !rows.has(id));
  const step = () => { if (signal.aborted) return; const end = performance.now() + 8; while (rest.length && performance.now() < end) build(rest.shift()!); if (rest.length) setTimeout(step); else shell.classList.add("all"); };
  setTimeout(step);
  return api;
}
