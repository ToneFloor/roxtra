// The Communities list: search, sort, pins, facts and quick links (groups.listTools), folders and dragging (groups.folders).
// Roblox draws the list and may redraw it at any time, so its rows are never moved: only CSS `order`, `display` and our own parts on them.
// The sidebar is position:fixed: nothing here may put a transform, filter or contain on it or on what is around it.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { whoIs } from "../../core/net";
import { button, isStill, mount } from "../../ui";
import { openMenu, select } from "../../ui/float.shared";
import { reorder } from "../../ui/flow.shared";
import { searchField } from "../../ui/forms.shared";
import { iDown, iEdit, iFolder, iPlus, iTrash, iUp } from "../../ui/icons";
import { toast } from "../../ui/toast.shared";
import { funds as readFunds, isRefused, myCommunities } from "./api";
import { addFolder, clean as cleanOrg, MAX_FOLDERS, newFolderId, NONE, ORG_KEY, placeItem, removeFolder, renameFolder, restoreFolder, rowsOf, toggleFolder, type Org } from "./folders";
import { arrange, canDrag, cleanPrefs, keepsOrder, matches, MAX_PINS, ownedFirst, PREFS_KEY, togglePin, type Mine, type Placed, type Prefs, type Sort } from "./list";
import { addRow, folderRow, FOLDER_CSS, type FolderRow } from "./list-folders";
import { biggest, BOX, followRows, ITEM, SIDE, theirRows } from "./list-box";
import { dress, ROW_CSS } from "./list-rows";
import { dropOn, step, type Held, type Move, type Target } from "./moves";
import { groupIdOf } from "./public";
import { change, load, onChange, opened, sorrySaved } from "./saved";

const FUNDS = 8; // owned communities whose funds are read, one request each
export const feature: Feature = { on: { any: ["groups.listTools", "groups.folders"] }, pages: ["communities"], when: { near: SIDE } };

/** The last facts, so the next community you open starts in the right order. */
let kept: { me: number; info: ReadonlyMap<number, Mine>; funds: ReadonlyMap<number, number> } | null = null;
/** Takes the place, folder and drag marks off one of Roblox's rows. */
const bare = (r: HTMLElement) => { r.style.order = r.style.display = ""; for (const a of ["data-rx-fold", "data-rx-drop", "draggable", "aria-keyshortcuts"]) r.removeAttribute(a); };
const idOf = (row: Element): number | null => { const a = row.closest("a[href]") ?? row.querySelector("a[href]"); try { return a ? groupIdOf(new URL(a.getAttribute("href")!, location.origin).pathname) : null; } catch { return null; } };

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me || ctx.signal.aborted) return;
  let now: HTMLElement | null = null, stop = () => {}, turn = 0;
  const restart = async () => { // another sidebar, or one of the two switches moved and the other keeps the feature on
    const mine = ++turn;
    stop(); stop = () => {};
    if (!now) return;
    const next = await run(ctx, now, me, ctx.get("groups.listTools"), ctx.get("groups.folders"));
    if (mine === turn) stop = next; else next();
  };
  ctx.watch(["groups.listTools", "groups.folders"], () => { void restart(); });
  ctx.each<HTMLElement>(SIDE, (side) => { now = side; void restart(); return () => { if (now === side) { now = null; void restart(); } }; });
};

/** Reads what is saved. null: it is there but can't be read, so it is shown as empty and never written over. */
const saved = async <T>(me: number, key: string, clean: (raw: unknown) => T): Promise<T | null> => { try { return opened(await load(me, key), clean); } catch { return null; } };

async function run(page: Ctx, side: HTMLElement, me: number, tools: boolean, wantFolders: boolean): Promise<() => void> {
  const undo: (() => void)[] = [], gone = new AbortController();
  const ctx: Ctx = { ...page, signal: AbortSignal.any([page.signal, gone.signal]), on: ((t: EventTarget, type: string, f: (e: Event) => void) => t.addEventListener(type, f, { signal: gone.signal })) as Ctx["on"], undo: (f) => { undo.push(f); } };
  let over = false;
  const stop = () => { if (over) return; over = true; gone.abort(); for (const f of undo.reverse()) f(); };
  page.undo(stop);

  const [org0, prefs0] = await Promise.all([wantFolders ? saved(me, ORG_KEY, cleanOrg) : NONE, tools ? saved(me, PREFS_KEY, cleanPrefs) : cleanPrefs(null)]);
  if (over) return stop;
  let org: Org = org0 ?? NONE, prefs: Prefs = prefs0 ?? cleanPrefs(null), info: ReadonlyMap<number, Mine> = kept?.me === me ? kept.info : new Map(), rows: Placed[] = [], live: readonly number[] = [], query = "";
  const locked = !org0 || !prefs0, funds = new Map<number, number>(kept?.me === me ? kept.funds : []);
  const fail = (e: unknown) => { toast({ kind: "bad", text: sorrySaved(e) }); };
  const editOrg = (f: (o: Org) => Org) => change(me, ORG_KEY, cleanOrg, f).catch((e: unknown) => { fail(e); return null; }); // drawn when storage says so, in every tab
  const editPrefs = (f: (p: Prefs) => Prefs) => { void change(me, PREFS_KEY, cleanPrefs, f).catch(fail); };

  const style = page.style(`${ROW_CSS}${FOLDER_CSS}#rx-gl-bar{position:sticky;top:0;z-index:2;background:var(--rx-surface-0)}`);
  ctx.undo(() => style(""));

  // ── the bar above the list ──
  const bar = h("div", { id: "rx-gl-bar", "data-rx-row": "1" }), search = searchField({ label: "Search communities", size: "s", onSearch: (q) => { query = q; soon(); } });
  const ui = mount(bar, { signal: ctx.signal, css: `.b{display:grid;gap:8px;padding:8px 0}.r{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.r>*{padding-inline:8px}` });
  const sort = select<Sort>({ label: "Sort", hideLabel: true, size: "s", value: prefs.sort, choices: [{ value: "default", label: "Your order", hint: wantFolders ? "Drag rows to arrange them" : undefined }, { value: "name", label: "Name" }, { value: "members", label: "Members" }, { value: "role", label: "Your role" }], onChange: (v) => editPrefs((p) => ({ ...p, sort: v })) });
  const owned = button({ label: "Owned first", size: "s", pressed: prefs.ownedFirst, onPress: () => editPrefs((p) => ({ ...p, ownedFirst: !p.ownedFirst })) }), small = button({ label: "Compact", size: "s", pressed: prefs.compact, onPress: () => editPrefs((p) => ({ ...p, compact: !p.compact })) });
  const say = h("p", { class: "small muted", role: "status", hidden: true });
  ui.box.append(h("div", { class: "b" }, search.el, tools && h("div", { class: "r" }, sort.el, owned.el, small.el), say));
  if (tools || locked) ctx.undo(((out) => () => { void out(); })(page.place(bar, { at: () => side.querySelector(BOX) ?? side.firstElementChild, where: "before" })));

  // ── our rows and what we put on Roblox's ──
  const folderRows = new Map<string, FolderRow>(), dressed = new Map<HTMLElement, ReturnType<typeof dress>>();
  const add = addRow(ctx, (name) => { if (org.folders.length >= MAX_FOLDERS) toast({ kind: "bad", text: `${MAX_FOLDERS} folders is the most.` }); else void editOrg((o) => addFolder(o, name, newFolderId(o))); });
  const press = {
    pin: (id: number) => { if (prefs.pins.length >= MAX_PINS && !prefs.pins.includes(id)) toast({ kind: "bad", text: `${MAX_PINS} pins is the most. Unpin one first.` }); else editPrefs((p) => togglePin(p, id)); },
    folder(id: number, from: HTMLElement) {
      const now = rows.find((r) => r.kind === "item" && r.id === id), at = now?.kind === "item" ? now.folder : null;
      const to = (folder: string | null) => () => { void editOrg((o) => placeItem(o, id, { folder }, live)); };
      openMenu(from, { label: "Move to", items: [...org.folders.map((f) => ({ label: f.name, icon: iFolder, checked: f.id === at, onPress: to(f.id) })), ...(at ? [{ label: "Out of the folder", onPress: to(null) }] : []),
        ...(org.folders.length ? ["line" as const] : []), { label: "New folder", icon: iPlus, onPress: () => add.start() }] });
    },
  };
  const folder = (id: string): FolderRow => {
    const row = folderRow(ctx, id, {
      toggle: () => { void editOrg((o) => toggleFolder(o, id)); },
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
    if (f && await editOrg((o) => removeFolder(o, id))) toast({ text: `Folder "${f.name}" deleted. Its communities are still in your list.`, action: { label: "Undo", onPress: () => { void editOrg((o) => restoreFolder(o, f)); } } });
  };

  // ── drawing ──
  let first = true, due = false, list: HTMLElement | null = null;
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
    live = [...byId.keys()]; // as Roblox lists them: what "Your order" starts from, whatever the sort on screen
    rows = arrange(rowsOf(org, live), info, prefs);
    const roblox = !!theirs()?.value.trim(), q = query.trim(), hit = (id: number) => !q || matches(info.get(id)?.name ?? byId.get(id)?.textContent ?? "", q), searching = roblox || !!q;
    const own = wantFolders || !keepsOrder(prefs), closed = new Set(org.folders.filter((f) => !f.open).map((f) => f.id)), box = list;
    let shown = 0;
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
          f.el.style.display = searching && !r.folder.ids.some((id) => byId.has(id) && hit(id)) ? "none" : "";
          return;
        }
        const el = byId.get(r.id)!, visible = searching ? hit(r.id) : !(r.folder && closed.has(r.folder));
        el.style.order = own ? String(i) : ""; el.style.display = visible ? "" : "none";
        if (r.folder) el.dataset["rxFold"] = r.folder; else delete el.dataset["rxFold"];
        if (visible) shown++;
        if (wantFolders && canDrag(prefs) && !locked) { el.setAttribute("draggable", "true"); el.setAttribute("aria-keyshortcuts", "Alt+ArrowUp Alt+ArrowDown"); } else { el.removeAttribute("draggable"); el.removeAttribute("aria-keyshortcuts"); }
        if (!tools) return;
        let d = dressed.get(el);
        if (d && d.id !== r.id) { d.off(); d = undefined; } // Roblox gave this row another community
        if (!d) dressed.set(el, d = dress(ctx, el, r.id, press));
        d.set({ info: info.get(r.id), funds: funds.get(r.id), pinned: !!r.pinned, folders: wantFolders && !locked });
      });
      if (wantFolders && !locked) { if (add.el.parentElement !== box) box.append(add.el); add.el.style.display = searching ? "none" : ""; }
    };
    if (first || isStill()) paint(); else void reorder(box, paint);
    first = false;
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
    side.removeAttribute("data-rx-compact");
    if (list?.isConnected) void reorder(list, paint); else paint();
  });
  followRows(page, soon);
  const box = theirs(); if (box) ctx.on(box, "input", () => { ctx.after(0, soon); }); // after Roblox filtered its rows
  if (wantFolders) onChange(ctx, me, ORG_KEY, (raw) => { org = cleanOrg(raw); soon(); });
  if (tools) onChange(ctx, me, PREFS_KEY, (raw) => { prefs = cleanPrefs(raw); soon(); });
  if (wantFolders && !locked) arrangeByHand(ctx, side, () => (canDrag(prefs) ? rows : null), (m) => { void editOrg(m.apply); });
  draw();

  /** No facts: the list stays as Roblox drew it, with sorting by hand, and they are asked for again after 15 s and 60 s. */
  const facts = async (lost = 0): Promise<void> => {
    let again = false;
    try {
      info = await myCommunities(ctx, me); soon();
      await Promise.all(ownedFirst(info.values()).filter((g) => g.owned).slice(0, FUNDS).map((g) => readFunds(ctx, g.id).then((n) => { if (n === null) funds.delete(g.id); else funds.set(g.id, n); }, () => { again = true; })));
      soon(); // all funds in one go
      if (!over) kept = { me, info, funds };
    } catch (e) { again = !isRefused(e); }
    const ms = [15_000, 60_000][lost];
    if (again && ms && !over) page.after(ms, () => { if (!over) void facts(lost + 1); });
  };
  if (tools) void facts();
  return stop;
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
