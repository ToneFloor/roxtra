// The settings page: sections, groups, search, Your changes. The same code on ROXTRA's own page and in the panel on Roblox's settings page.
// Left the sections, in the middle the groups of the open one (cards.ts), right what the setting under the pointer does (stage.ts).
import { many } from "../../../core/format";
import { iHistory, iSearch } from "../../../ui/icons";
import * as kit from "./kit";
import { button, emptyState, enter, enterAll, failed, h, isStill, reorder, toast, undoable } from "./kit";
import { pick } from "./pick";
import { plain } from "./row";
import { isChanged, type Opt, type Value, type Values } from "../model";
import { createSaves, resetPlan, undoOf, type Patch, type Undo } from "../save";
import { tokens } from "../search";
import { SECTIONS } from "../sections";
import type { Get, themes } from "../../look/public";
import type { OwnPages } from "../../foundation/public";
import type { FriendData } from "../friends";
import type { SettingsStore } from "../store";
import { makeCards, type Card } from "./cards";
import { makeGallery } from "./gallery";
import { makeNav } from "./nav";
import { loadManage, loadMore, once, packPicture } from "./parts";
import { makeStage } from "./stage";

export type AppOptions = {
  /** Inside a kit mount. */
  box: HTMLElement;
  signal: AbortSignal;
  inRoblox: boolean;
  all: readonly Opt[];
  store: SettingsStore;
  friends: FriendData;
  /** The search box above the list. It belongs to the page around this. */
  search: { get(): string; set(q: string): void; focus(): void };
  /** Goes above the sections: the page's name and search box. The panel has its own header. */
  rail?: HTMLElement;
  themes(): ReturnType<typeof themes>;
  /** Open one of ROXTRA's pages in a tab. null: this is one of them, so a link does it. */
  open: ((page: OwnPages) => void) | null;
  /** Where to begin, and what to do when the user goes somewhere: "start", "changed", "manage", "about", a section, or "people/alerts". */
  start: string;
  went(key: string): void;
  /** Matches among Roblox's own settings, drawn by the panel. */
  others?(q: string, ours: number): number;
  /** The list of sections opened or closed. Narrow screens open it from a button above the page. */
  menu?(open: boolean): void;
};
export type App = { go(key: string, quiet?: boolean): void; search(): void; /** What it shows from outside has changed: draw it again, right here. */ redraw(): void; menu(open: boolean): boolean; destroy(): void };
const NAMES: Readonly<Record<string, string>> = { start: "Highlights", changed: "Your changes", manage: "Presets & backup", ...Object.fromEntries(SECTIONS.map((s) => [s.key, s.title])) };

export async function mountApp(o: AppOptions): Promise<App> {
  const { inRoblox, all, store, signal } = o;
  const map = new Map(all.map((x) => [x.id, x])), defaults: Values = Object.fromEntries(all.map((x) => [x.id, x.default]));
  const first = await store.read();
  signal.throwIfAborted();

  // ── the frame ──
  const title = h("h1", null), status = h("p", { id: "status", class: "muted", role: "status" });
  const native = h("section", { id: "site-results", "aria-label": "Roblox settings", hidden: true }), gallery = h("div", { id: "start", hidden: true }), manage = h("section", { id: "manage", hidden: true });
  const list = h("div", { class: "list" }), empty = h("div", { class: "empty", hidden: true }), stageBox = h("aside", { class: "stage", "aria-label": "What this setting does" }), panes = h("div", { class: "panes" }, h("div", null, list, empty), stageBox);
  const root = h("main", { id: "root", tabindex: "-1" }, h("header", null, title, status), native, gallery, manage, panes);

  // ── where we are ──
  let key = "start", q = "", view = "";
  const where = () => q ? "search" : key === "start" || key === "changed" || key === "manage" ? key : "section";

  // ── saving ──
  const saves = createSaves(first, { write: store.write, read: store.read, show: (_, ids) => sync(ids) });
  const values = () => saves.values;
  let openUndo: (() => void) | null = null;
  /** Say what happened and offer to take it back, until someone changes one of these again. */
  function offerUndo(text: string, u: Undo, focus?: { focus(): void }): void {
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
    const was = values()[id], o = map.get(id)!;
    if (was === v) return true;
    const reset = where() === "changed" && was !== undefined && v === defaults[id];
    const saving = saves.commit({ [id]: v });
    if (reset) offerUndo(`${o.title} reset`, { undo: { [id]: was }, expected: { [id]: v } }, rows.get(id));
    const ok = await saving;
    if (!ok) { if (o.type !== "textarea") toast({ text: "Couldn't save", kind: "bad" }); }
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
    const plan = () => resetPlan(ids, values(), defaults), typed = Object.entries(plan()?.undo ?? {}).flatMap(([id, v]) => { const o = map.get(id); return o?.type === "textarea" && String(v).trim() ? [o.title] : []; });
    if (typed.length && !await kit.confirm({ signal, title: `Reset ${ask}?`, body: `What you typed goes too: ${typed.join(", ")}. You can undo this right after.`, confirm: "Reset", danger: true })) return;
    const p = plan();
    if (p) await apply(p.expected, what(Object.keys(p.undo).length));
  }

  // ── the parts ──
  const { cards, rows, paint, jump } = makeCards(all, map, {
    set, inRoblox, values,
    go: (to) => api.go(to),
    about: (id, box) => stage.into(id, box),
    done: () => { if (where() === "changed") draw(); },
    reset: (id) => void resetIds([id], `“${map.get(id)?.title}”`, () => `${map.get(id)?.title} reset`),
    resetGroup: ({ ids, group }) => void resetIds(ids, `the ${group.title} group`, (n) => `${group.title}: ${many(n, "setting")} reset`),
  });
  list.append(...cards.map((c) => c.el));
  const nav = makeNav(cards, (to) => api.go(to), signal), shell = h("div", { id: "shell" }, h("aside", { class: "rail" }, o.rail, nav.el), root);
  const stage = makeStage({ box: stageBox, root: shell, list, signal, map, row: (id) => rows.get(id)?.el ?? null });
  const best = makeGallery(gallery, map, { set, inRoblox, values, jump, done: () => {} });

  // ── drawing a view ──
  let more: Awaited<ReturnType<typeof loadMore>> = {}, found = 0, hits = 0;
  function counts(): void {
    const n = all.filter((x) => isChanged(x, values())).length, now = where();
    nav.count.set({ value: n });
    for (const c of cards) c.reset.set({ disabled: !c.ids.some((id) => isChanged(map.get(id)!, values())) });
    status.textContent = now === "search" ? many(hits + found, "match", "matches") : now === "changed" ? `${n} of ${all.length} settings changed` : "";
  }
  /** Only these settings changed: their rows, the rows that hang on them, and the counters. */
  function sync(ids: readonly string[]): void {
    const hit = new Set(ids);
    for (const r of rows.values()) if (hit.has(r.o.id) || r.o.parent || r.o.requires) paint(r);
    if (where() === "changed") draw(); else counts(); // a setting changed in another tab gets its row here; one being edited keeps its own
    best.sync(); managed?.sync();
  }
  function draw(): void {
    const now = where(), was = view, focus = (root.getRootNode() as Document | ShadowRoot).activeElement;
    view = q ? "search" : key;
    const finds = now === "search" || now === "changed", picked = finds ? pick({ q: now === "search" ? q : null, opts: all, map, cur: values(), more, busy: (id) => { const r = rows.get(id); return now === "changed" && !!r && r.o.type !== "toggle" && (r.el.contains(focus) || !r.calm()); } }) : null;
    hits = picked?.show.size ?? 0;
    const seen: string[] = [];
    const change = () => {
      for (const c of cards) {
        c.el.hidden = picked ? !c.ids.some((id) => picked.show.has(id)) : now !== "section" || c.section.key !== key;
        if (!c.el.hidden) seen.push(...c.draw(picked && { picked, q, more, changed: now === "changed" }));
      }
    };
    root.className = now;
    if (view === was) void reorder(list, change);
    else { change(); if (was) void enterAll(cards.flatMap((c) => c.el.hidden ? [] : [c.el])); }

    found = o.others?.(q, hits) ?? 0;
    const none = finds && !hits && !found;
    if (none) {
      empty.replaceChildren(emptyState(now === "search" ? { icon: iSearch, title: `No settings match “${q}”`, text: "Try a shorter or different word, like “trade”, “server” or “dark”.", action: button({ label: "Clear search", kind: "primary", onPress: () => { o.search.set(""); api.search(); o.search.focus(); } }).el }
        : { icon: iHistory, title: "Nothing has been changed yet", text: "Every setting is still at its default.", action: button({ label: "Highlights", kind: "primary", onPress: () => api.go("start") }).el }));
      if (empty.hidden) void enter(empty);
    }
    empty.hidden = !none;
    gallery.hidden = now !== "start"; manage.hidden = now !== "manage"; panes.hidden = now === "start" || now === "manage";
    title.textContent = now === "search" ? "Search results" : NAMES[key]!;
    nav.mark(q ? null : key);
    if (seen.length || !panes.hidden) stage.show(picked ? seen.filter((id) => picked.show.has(id)) : seen); // what was found, not the grey rows it hangs on
    const packs = cards.find((c) => c.group.packs)!;
    if (!packs.el.hidden) openThemes(packs).catch(() => toast({ text: "Couldn't load theme packs. Open this page again to retry.", kind: "bad" }));
    // drawn once: its presets count what is set now, not what was when it was left
    if (now === "manage") openManage().then(() => managed?.sync()).catch(() => { if (where() === "manage") manage.replaceChildren(failed("Couldn't load this page. Nothing was changed.", null, draw)); });
    counts();
  }

  // ── the parts that load when opened ──
  let managed: { sync(): void; about(): void } | null = null;
  const openManage = once(async () => {
    const m = await loadManage();
    if (!signal.aborted) managed = m.mountManage(kit, { box: manage, signal, opts: all, store, friends: o.friends, values, defaults, apply, commit: saves.commit, offer: offerUndo, title: (id: string) => map.get(id)?.title ?? id, open: o.open, plain: (c) => inRoblox ? plain(c) : c });
  });
  let opening: Promise<void> | null = null;
  const openThemes = (at: Card): Promise<void> => opening ??= (async () => {
    at.body.classList.add("packs"); at.body.setAttribute("aria-busy", "true");
    try {
      const el = (await o.themes()).themePacks({ get: ((id: string) => values()[id]) as Get, signal, picture: packPicture });
      if (!signal.aborted) { at.body.append(el); void enter(el, { from: "fade" }); }
    } catch (e) { opening = null; throw e; } finally { at.body.removeAttribute("aria-busy"); }
  })();

  const api: App = {
    go(to, quiet = false) {
      const card = cards.find((c) => c.key === to), name = to === "about" ? "manage" : card?.section.key ?? to, same = !q && name === key, next = name in NAMES ? name : "start";
      key = next; q = "";
      o.search.set("");
      if (!quiet) o.went(to === "about" ? to : card ? to : next);
      const wasOpen = api.menu(false);
      if (!same) draw();
      if (wasOpen) root.focus({ preventScroll: true });
      if (to === "about") void openManage().then(() => managed?.about(), () => {});
      else if (card && card !== cards.find((c) => c.section === card.section)) card.el.scrollIntoView({ block: "start", behavior: same && !isStill() ? "smooth" : "instant" });
      else if (!quiet || card) scrollTo({ top: 0, behavior: same && !isStill() ? "smooth" : "instant" });
    },
    search() {
      const next = o.search.get().trim();
      const run = () => { q = tokens(o.search.get()).length ? o.search.get().trim() : ""; api.menu(false); draw(); scrollTo(0, 0); };
      if (!next || Object.keys(more).length) return run();
      loadMore().then((m) => { more = m; if (!signal.aborted) run(); }, () => toast({ text: "Couldn't load search. Try again.", kind: "bad" }));
    },
    redraw: draw,
    menu(open) { const was = nav.open(open); if (was !== open) { o.menu?.(open); if (open) void enter(nav.el, { from: "up" }); } return was; },
    destroy() { openUndo?.(); },
  };
  o.box.append(shell);
  const asked = o.search.get(); // typed before this was here, or in the address: go() empties the box
  api.go(o.start, true);
  draw();
  if (asked) { o.search.set(asked); api.search(); }
  signal.addEventListener("abort", store.watch((v) => saves.arrived(v)), { once: true });
  signal.addEventListener("abort", () => api.destroy(), { once: true });
  shell.classList.add("ready");
  return api;
}
