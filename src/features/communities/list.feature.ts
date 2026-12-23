// The Communities list: search, sort, pins, facts and quick links (groups.listTools), folders and dragging (groups.folders).
// Roblox draws the list and may redraw it at any time, so its rows are never moved: only CSS `order`, `display` and our own parts on them.
// The sidebar is position:fixed: nothing here may put a transform, filter or contain on it or on what is around it.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { whoIs } from "../../core/net";
import { button, mount, seen } from "../../ui";
import { openMenu, select } from "../../ui/float.shared";
import { reorder } from "../../ui/flow.shared";
import { searchField } from "../../ui/forms.shared";
import { iDown, iEdit, iFolder, iPlus, iTrash, iUp } from "../../ui/icons";
import { toast, undoable } from "../../ui/toast.shared";
import { funds as readFunds, myCommunities } from "./api";
import { addFolder, clean as cleanOrg, MAX_FOLDERS, newFolderId, NONE, openFolder, ORG_KEY, placeItem, removeFolder, renameFolder, restoreFolder, rowsOf, type Org } from "./folders";
import { arrange, canDrag, cleanPrefs, keepsOrder, matches, MAX_PINS, ownedFirst, PREFS_KEY, togglePin, type Mine, type Placed, type Prefs, type Sort } from "./list";
import { addRow, folderRow, FOLDER_CSS, type FolderRow } from "./list-folders";
import { biggest, BOX, followRows, freeRoom, ITEM, keepRoom, SIDE, theirRows } from "./list-box";
import { dress, ROW_CSS, type Dress } from "./list-rows";
import { dropOn, step, type Held, type Move, type Target } from "./moves";
import { groupIdOf } from "./public";
import { change, load, onChange, opened, sorrySaved } from "./saved";

const FUNDS = 8; // owned communities whose funds are read, one request each
export const feature: Feature = { on: { any: ["groups.listTools", "groups.folders"] }, pages: ["communities"], when: { near: SIDE } };

/** The last facts, so the next community you open starts in the right order. */
let kept: { me: number; info: ReadonlyMap<number, Mine>; funds: ReadonlyMap<number, number> } | null = null;
/** Takes the place, folder and drag marks off one of Roblox's rows. */
const bare = (r: HTMLElement) => { r.style.order = r.style.display = ""; for (const a of ["data-rx-fold", "data-rx-drop", "data-rx-wait", "draggable", "aria-keyshortcuts"]) r.removeAttribute(a); };
const idOf = (row: Element): number | null => { const a = row.closest("a[href]") ?? row.querySelector("a[href]"); try { return a ? groupIdOf(new URL(a.getAttribute("href")!, location.origin).pathname) : null; } catch { return null; } };

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me || ctx.signal.aborted) { freeRoom(); return; }
  let now: HTMLElement | null = null, shown: Run | null = null, turn = 0;
  const restart = async () => { // another sidebar, or one of the two switches moved and the other keeps the feature on
    const mine = ++turn;
    shown?.stop(); shown = null;
    if (!now) return;
    const next = await run(ctx, now, me, ctx.get("groups.listTools"), ctx.get("groups.folders"), () => mine === turn);
    if (mine === turn) shown = next; else next?.stop();
  };
  // once for the page, whatever is on screen
  ctx.style(`${ROW_CSS}${FOLDER_CSS}#rx-gl-bar{position:sticky;top:0;z-index:2;background:var(--color-surface-100,var(--rx-surface-1))}`);
  ctx.undo(() => { turn++; shown?.stop(); });
  followRows(ctx, () => shown?.soon());
  ctx.back(60_000, () => shown?.money());
  ctx.watch(["groups.listTools", "groups.folders"], () => { void restart(); });
  ctx.each<HTMLElement>(SIDE, (side) => { now = side; void restart(); return () => { if (now === side) { now = null; void restart(); } }; });
};

/** Reads what is saved. null: it is there but can't be read, so it is shown as empty and never written over. */
const saved = async <T>(me: number, key: string, clean: (raw: unknown) => T): Promise<T | null> => { try { return opened(await load(me, key), clean); } catch { return null; } };

type Run = { /** Takes everything off the list. */ stop(): void; /** Draws again. */ soon(): void; /** Asks once more for the funds on the screen: a tab can be open for hours. */ money(): void };
/** null: while the saved list was read, another run began or the page was left. */
async function run(page: Ctx, side: HTMLElement, me: number, tools: boolean, wantFolders: boolean, wanted: () => boolean): Promise<Run | null> {
  const undo: (() => void)[] = [], gone = new AbortController();
  const ctx: Ctx = { ...page, signal: AbortSignal.any([page.signal, gone.signal]), on: ((t: EventTarget, type: string, f: (e: Event) => void) => t.addEventListener(type, f, { signal: gone.signal })) as Ctx["on"], undo: (f) => { undo.push(f); } };
  let over = false;
  const stop = () => { if (over) return; over = true; gone.abort(); for (const f of undo.reverse()) f(); };

  const [org0, prefs0] = await Promise.all([wantFolders ? saved(me, ORG_KEY, cleanOrg) : NONE, tools ? saved(me, PREFS_KEY, cleanPrefs) : cleanPrefs(null)]);
  if (!wanted()) return null;
  let org: Org = org0 ?? NONE, prefs: Prefs = prefs0 ?? cleanPrefs(null), info: ReadonlyMap<number, Mine> = kept?.me === me ? kept.info : new Map(), rows: Placed[] = [], live: readonly number[] = [], query = "";
  const locked = !org0 || !prefs0, funds = new Map<number, number>(kept?.me === me ? kept.funds : []);
  const fail = (e: unknown) => { toast({ kind: "bad", text: sorrySaved(e) }); soon(); }; // drawn again, or Sort would show what was not saved
  const editOrg = (f: (o: Org) => Org) => change(me, ORG_KEY, cleanOrg, f).catch((e: unknown) => { fail(e); return null; }); // drawn when storage says so, in every tab
  const editPrefs = (f: (p: Prefs) => Prefs) => { void change(me, PREFS_KEY, cleanPrefs, f).catch(fail); };
  // the opposite of what is on the screen, not of what is stored: a second press before the first one is saved means the same
  const flip = (key: "ownedFirst" | "compact") => () => { const on = !prefs[key]; editPrefs((p) => ({ ...p, [key]: on })); };

  // ── the bar above the list ──
  const bar = h("div", { id: "rx-gl-bar", "data-rx-row": "1" }), search = searchField({ label: "Search communities", size: "s", onSearch: (q) => { query = q; soon(); } });
  const ui = mount(bar, { signal: ctx.signal, css: `.b{display:grid;gap:8px;padding:8px 0}.r{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.r>*{padding-inline:8px}` });
  const sort = select<Sort>({ label: "Sort", hideLabel: true, size: "s", value: prefs.sort, choices: [{ value: "default", label: "Your order", hint: wantFolders ? "Drag rows to arrange them" : undefined }, { value: "name", label: "Name: A to Z" }, { value: "members", label: "Most members" }, { value: "role", label: "Highest role" }], onChange: (v) => editPrefs((p) => ({ ...p, sort: v })) });
  const owned = button({ label: "Owned first", size: "s", pressed: prefs.ownedFirst, onPress: flip("ownedFirst") }), small = button({ label: "Compact", size: "s", pressed: prefs.compact, onPress: flip("compact") });
  const say = h("p", { class: "small muted", role: "status", hidden: true });
  ui.box.append(h("div", { class: "b" }, search.el, tools && h("div", { class: "r" }, sort.el, owned.el, small.el), say));
  if (tools || locked) ctx.undo(((out) => () => { void out(); })(page.place(bar, { at: () => side.querySelector(BOX) ?? side.firstElementChild, where: "before" })));

  // ── our rows and what we put on Roblox's ──
  const folderRows = new Map<string, FolderRow>(), dressed = new Map<HTMLElement, ReturnType<typeof dress>>(), waiting = new Map<HTMLElement, () => void>();
  const add = addRow(ctx, (name) => { if (org.folders.length >= MAX_FOLDERS) toast({ kind: "bad", text: `${MAX_FOLDERS} folders is the most` }); else void editOrg((o) => addFolder(o, name, newFolderId(o))); });
  const press = {
    pin: (id: number) => { const on = !prefs.pins.includes(id); if (on && prefs.pins.length >= MAX_PINS) toast({ kind: "bad", text: `${MAX_PINS} pins is the most. Unpin one first.` }); else editPrefs((p) => (p.pins.includes(id) === on ? p : togglePin(p, id))); },
    folder(id: number, from: HTMLElement) {
      const now = rows.find((r) => r.kind === "item" && r.id === id), at = now?.kind === "item" ? now.folder : null;
      const to = (folder: string | null) => () => { void editOrg((o) => placeItem(o, id, { folder }, live)); };
      openMenu(from, { label: "Move to", items: [...org.folders.map((f) => ({ label: f.name, icon: iFolder, checked: f.id === at, onPress: to(f.id) })), ...(at ? [{ label: "Out of the folder", onPress: to(null) }] : []),
        ...(org.folders.length ? ["line" as const] : []), { label: "New folder", icon: iPlus, onPress: () => { add.el.style.display = ""; add.start(); } }] });
    },
  };
  const folder = (id: string): FolderRow => {
    const row = folderRow(ctx, id, {
      toggle: () => { const on = !org.folders.find((f) => f.id === id)?.open; if (!searching) void editOrg((o) => openFolder(o, id, on)); }, // a search shows every folder open
      rename: (name) => { void editOrg((o) => renameFolder(o, id, name)); },
      menu: (from) => {
        const moves = ([["Move up", iUp, true], ["Move down", iDown, false]] as const).map(([label, icon, up]) => { const m = canDrag(prefs) ? step(rows, { kind: "folder", id }, up) : null; return { label, icon, disabled: !m, onPress: () => { if (m) void editOrg(m.apply); } }; });
        openMenu(from, { label: "Folder", items: [{ label: "Rename", icon: iEdit, onPress: () => row.rename((name) => { if (name) void editOrg((o) => renameFolder(o, id, name)); }) }, ...moves, "line",
          { label: "Delete folder", icon: iTrash, danger: true, hint: "Its communities stay", onPress: () => { void remove(id); } }] });
      },
    });
    return row;
  };
  const remove = async (id: string) => {
    const f = org.folders.find((x) => x.id === id);
    if (f && await editOrg((o) => removeFolder(o, id))) undoable(`Folder "${f.name}" deleted`, () => { void editOrg((o) => restoreFolder(o, f)); });
  };

  // ── drawing ──
  let last = "", due = false, searching = false, list: HTMLElement | null = null;
  const facts = (id: number): Dress => ({ info: info.get(id), funds: funds.get(id), pinned: prefs.pins.includes(id), folders: wantFolders && !locked });
  /** Our parts on a row are 15 nodes, and there can be 100 rows: each gets them when it comes on screen. Until then only their height is kept. */
  const wait = (el: HTMLElement) => {
    if (waiting.has(el)) return;
    el.dataset["rxWait"] = "";
    waiting.set(el, page.near(el, () => {
      waiting.delete(el); el.removeAttribute("data-rx-wait");
      const id = el.parentElement === list && idOf(el);
      if (!id) return;
      const d = dress(ctx, el, id, press);
      dressed.set(el, d); d.set(facts(id));
    }));
  };
  const theirs = () => side.querySelector<HTMLInputElement>(".groups-list-search input");
  function draw(): void {
    due = false;
    if (over) return;
    const all = theirRows(side);
    const old = list;
    list = biggest(side, all);
    if (!list) return;
    if (old !== list) { old?.removeAttribute("data-rx-flex"); for (const r of all) if (r.parentElement !== list) bare(r); } // Roblox moved the rows: nothing of ours stays in the list they left
    const byId = new Map<number, HTMLElement>();
    for (const r of all) if (r.parentElement === list) { const id = idOf(r); if (id && !byId.has(id)) byId.set(id, r); }
    for (const [r, d] of dressed) if (!r.isConnected || r.parentElement !== list) { d.off(); dressed.delete(r); }
    for (const [r, off] of waiting) if (!r.isConnected || r.parentElement !== list) { off(); waiting.delete(r); }
    live = [...byId.keys()]; // as Roblox lists them: what "Your order" starts from, whatever the sort on screen
    rows = arrange(rowsOf(org, live), info, prefs);
    if (query && theirs()) { query = ""; search.set({ value: "" }); } // Roblox's own search came late: ours goes, with what was typed in it
    const roblox = !!theirs()?.value.trim(), q = query.trim(), hit = (id: number) => !q || matches(info.get(id)?.name ?? byId.get(id)?.textContent ?? "", q);
    searching = roblox || !!q;
    const own = wantFolders || !keepsOrder(prefs), closed = new Set(org.folders.filter((f) => !f.open).map((f) => f.id)), box = list;
    const show = rows.map((r) => r.kind === "folder" ? !searching || r.folder.ids.some((id) => byId.has(id) && hit(id)) : searching ? hit(r.id) : !(r.folder && closed.has(r.folder)));
    const shown = rows.filter((r, i) => r.kind === "item" && show[i]).length;
    const paint = () => {
      box.toggleAttribute("data-rx-flex", own);
      for (const [id, f] of folderRows) if (!org.folders.some((x) => x.id === id)) { f.el.remove(); folderRows.delete(id); }
      rows.forEach((r, i) => {
        if (r.kind === "folder") {
          let f = folderRows.get(r.folder.id);
          if (!f) folderRows.set(r.folder.id, f = folder(r.folder.id));
          if (f.el.parentElement !== box) box.append(f.el);
          f.set(r.folder, r.count, r.folder.open || searching);
          f.el.draggable = canDrag(prefs) && !locked;
          f.el.style.order = String(i);
          f.el.style.display = show[i] ? "" : "none";
          return;
        }
        const el = byId.get(r.id)!;
        el.style.order = own ? String(i) : ""; el.style.display = show[i] ? "" : "none";
        if (r.folder) el.dataset["rxFold"] = r.folder; else delete el.dataset["rxFold"];
        if (wantFolders && canDrag(prefs) && !locked) { el.setAttribute("draggable", "true"); el.setAttribute("aria-keyshortcuts", "Alt+ArrowUp Alt+ArrowDown"); } else { el.removeAttribute("draggable"); el.removeAttribute("aria-keyshortcuts"); }
        if (!tools) return;
        const d = dressed.get(el);
        if (d?.id === r.id) d.set(facts(r.id)); else { d?.off(); dressed.delete(el); wait(el); } // new here, or Roblox gave this row another community
      });
      if (wantFolders && !locked) { if (add.el.parentElement !== box) box.append(add.el); add.el.style.display = searching && !add.el.querySelector("input") ? "none" : ""; }
    };
    // gliding measures every row twice: only for a change that moves some
    const now = JSON.stringify([own, searching, rows.map((r, i) => [r.kind === "folder" ? r.folder.id : r.id, r.kind === "item" && r.folder, show[i]])]);
    if (last && last !== now) void reorder(box, paint); else paint();
    last = live.length ? now : ""; // the first rows are just there
    search.el.hidden = !tools || !!theirs(); // Roblox's own search is there: ours would be the second
    sort.set({ value: prefs.sort, disabled: locked }); owned.set({ pressed: prefs.ownedFirst }); small.set({ pressed: prefs.compact });
    side.toggleAttribute("data-rx-compact", prefs.compact);
    say.textContent = locked ? "Your saved list can't be read, so changes are off. Nothing was deleted." : q ? `${shown} of ${byId.size} match` : "";
    say.hidden = !say.textContent;
  }
  function soon(): void { if (!due && !over) { due = true; queueMicrotask(draw); } }

  ctx.undo(() => {
    const paint = () => { for (const f of folderRows.values()) f.el.remove(); add.el.remove(); list?.removeAttribute("data-rx-flex"); for (const r of theirRows(side)) bare(r); };
    for (const d of dressed.values()) d.off();
    for (const off of waiting.values()) off();
    side.removeAttribute("data-rx-compact");
    if (list?.isConnected) void reorder(list, paint); else paint();
  });
  const box = theirs(); if (box) ctx.on(box, "input", () => { ctx.after(0, soon); }); // after Roblox filtered its rows
  if (wantFolders) onChange(ctx, me, ORG_KEY, (raw) => { org = cleanOrg(raw); soon(); });
  if (tools) onChange(ctx, me, PREFS_KEY, (raw) => { prefs = cleanPrefs(raw); soon(); });
  if (wantFolders && !locked) arrangeByHand(ctx, side, () => (canDrag(prefs) ? rows : null), (m) => { void editOrg(m.apply); });
  draw();
  freeRoom(); // the bar stands now, or there is none
  page.frame(() => bar.offsetHeight, keepRoom);

  /** A lost answer leaves the number that is there. */
  const money = async (ids: readonly number[]): Promise<void> => {
    let lost: unknown = null;
    await Promise.all(ids.map((id) => readFunds(ctx, id).then((n) => { if (n === null) funds.delete(id); else funds.set(id, n); }, (e: unknown) => { lost = e; })));
    soon(); // all of them in one go
    if (!over) kept = { me, info, funds };
    if (lost) throw lost;
  };
  /** No facts: the list stays as Roblox drew it, with sorting by hand. */
  const ask = async (): Promise<void> => {
    if (over) return;
    info = await myCommunities(ctx, me); soon();
    await money(ownedFirst(info.values()).filter((g) => g.owned).slice(0, FUNDS).map((g) => g.id));
  };
  if (tools) void page.again(ask);
  return { stop, soon, money: () => { const ids = [...dressed].flatMap(([r, d]) => (funds.has(d.id) && seen(r) ? [d.id] : [])); if (ids.length) void money(ids).catch(() => {}); } };
}

/** Dragging with the mouse, and Alt+Up / Alt+Down on a focused row. `rows` is null while another sort is on. */
function arrangeByHand(ctx: Ctx, side: HTMLElement, rows: () => Placed[] | null, move: (m: Move) => void): void {
  let held: Held | null = null, marked: HTMLElement | null = null;
  const rowAt = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>(ITEM) : null);
  const what = (el: HTMLElement): Target | null => { const f = el.dataset["rxFolder"]; if (f) return { kind: "folder", id: f }; if (el.dataset["rxAdd"]) return { kind: "add" }; const id = idOf(el); return id ? { kind: "item", id } : null; };
  const mark = (el: HTMLElement | null, mode?: Move["mode"]) => { if (marked !== el) marked?.removeAttribute("data-rx-drop"); marked = el; if (el && mode) el.dataset["rxDrop"] = mode; };
  const plan = (e: DragEvent): [HTMLElement, Move] | null => {
    const el = rowAt(e), on = el && what(el), now = rows();
    if (!held || !el || !on || !now || !e.isTrusted) return null;
    const r = el.getBoundingClientRect(), m = dropOn(now, held, on, e.clientY < r.top + r.height / 2);
    return m && [el, m];
  };
  ctx.on(side, "dragstart", (e) => {
    const el = rowAt(e), it = el?.draggable ? what(el) : null;
    held = it && it.kind !== "add" && rows() ? it : null;
    if (held && e.dataTransfer) { e.dataTransfer.setData("text/plain", "roxtra-community-list"); e.dataTransfer.effectAllowed = "move"; }
  });
  ctx.on(side, "dragover", (e) => { const p = plan(e); if (!p) return mark(null); e.preventDefault(); mark(p[0], p[1].mode); });
  ctx.on(side, "dragleave", (e) => { if (!side.contains(e.relatedTarget as Node | null)) mark(null); });
  ctx.on(side, "dragend", () => { held = null; mark(null); });
  ctx.on(side, "drop", (e) => { const p = plan(e); mark(null); if (p) { e.preventDefault(); move(p[1]); } held = null; });
  ctx.on(side, "keydown", (e) => {
    if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown") || !e.isTrusted) return;
    const el = rowAt(e), it = el && what(el), now = rows();
    if (!it || it.kind === "add" || !now) return;
    e.preventDefault(); // Alt+arrow must not scroll, even at the end of the list
    const m = step(now, it, e.key === "ArrowUp");
    if (m) move(m);
  });
}
