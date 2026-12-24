// The Playlists window: lists on the left, the experiences of one list on the right.
import { h, type Ctx } from "../../../core";
import { button, iconButton, mask } from "../../../ui";
import { openMenu } from "../../../ui/float.shared";
import { emptyState, reorder, swap } from "../../../ui/flow.shared";
import { textField } from "../../../ui/forms.shared";
import { iGrip, iMore } from "../../../ui/icons";
import { list, sortable } from "../../../ui/list.shared";
import { toast, undoable } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { many } from "../../../core/format";
import { thumb } from "../../../core/lookups";
import { BOOKMARKS_ID, exportPlaylists, FILE_NAME, leftOut, MAX_FILE, MAX_NAME, MAX_NOTE, readFile, type Item, type Playlist, type PlaylistOp, type PlaylistState } from "./playlists";
import { changeLists, importLists, onPlaylists, playlists, previewImport } from "./playlistStore";

const CSS = `
.pl{display:grid;grid-template-columns:200px minmax(0,1fr);gap:var(--rx-s5);height:min(60vh,520px)}
.pl>div{display:flex;flex-direction:column;gap:var(--rx-s3);min-height:0}
.pl .lists{display:grid;gap:2px;align-content:start;flex:1;min-height:0;overflow:auto;scrollbar-width:thin}
.pl .lists>button{justify-content:space-between;width:100%}
.pl .head{display:flex;align-items:center;gap:var(--rx-s2);min-height:40px}.pl .head h3{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pl .items{flex:1;min-height:0;overflow:auto;scrollbar-width:thin;overscroll-behavior:contain}
.row{display:flex;align-items:center;gap:var(--rx-s3);height:64px}
.row>.pic{flex:none;width:48px;height:48px;border-radius:var(--rx-rp);background:var(--rx-surface-3) center/cover}
.row>.tx{flex:1;min-width:0}.row>.tx>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row a{display:block;color:var(--rx-text-strong);font-weight:600;text-decoration:none}.row a:hover{text-decoration:underline}
@media (max-width:640px){.pl{grid-template-columns:minmax(0,1fr);height:auto}.pl .lists{display:flex;overflow:auto}.pl .lists>button{width:auto}}`;
const say = (e: unknown): string => e instanceof Error ? e.message : "Couldn't save";
const bad = (e: unknown) => void toast({ text: say(e), kind: "bad" });
/** Children in this order, touching only what differs: a button taken out and put back while it is pressed gets no click. */
export function arrange(box: HTMLElement, want: readonly HTMLElement[]): void {
  for (const c of [...box.children]) if (!want.includes(c as HTMLElement)) c.remove();
  want.forEach((w, i) => { if (box.children[i] !== w) box.insertBefore(w, box.children[i] ?? null); });
}
/** Up to here every row is drawn, so it can be dragged. Longer lists draw what is in view and move by menu. */
const DRAG = 200;

let open: { show(id?: string): void } | null = null;
export async function openPlaylists(ctx: Ctx): Promise<void> {
  let state = await playlists(), at = state.lists[0]!.id;
  if (ctx.signal.aborted) return;
  if (open) { open.show(); return; } // asked after the wait: two quick presses open one window
  const end = new AbortController(), signal = AbortSignal.any([ctx.signal, end.signal]);
  const nav = h("div", { class: "lists", role: "group", "aria-label": "Playlists" }), right = h("div");
  const now = () => state.lists.find((l) => l.id === at) ?? state.lists[0]!;
  const save = async (op: PlaylistOp): Promise<PlaylistState | null> => { try { const s = await changeLists(op); draw(s); return s; } catch (e) { bad(e); draw(state); return null; } }; // a row that was dragged goes back
  /** Words changed in place: Enter and leaving save what is new, Escape does not. Then `was` stands there again, or what the save drew. Refused: the field stays, with what was typed and why. */
  const inPlace = (was: HTMLElement, back: HTMLElement, o: { label: string; value: string; maxLength: number; placeholder?: string }, op: (v: string) => PlaylistOp): HTMLInputElement => {
    let saving: Promise<boolean> | undefined;
    const f = textField({ ...o, hideLabel: true, onSubmit: () => back.focus(), onSave: (v) => {
      saving = changeLists(op(v)).then((s) => { draw(s); return true; }, (e: unknown) => { if (signal.aborted || !input.isConnected) bad(e); else { f.set({ value: o.value, error: say(e) }); input.value = v; } return false; });
    } }), input = f.input as HTMLInputElement;
    input.addEventListener("keydown", (e) => { if (e.key === "Escape" && !e.isComposing) { e.preventDefault(); e.stopPropagation(); saving = undefined; back.focus(); } });
    input.addEventListener("blur", () => void Promise.resolve(saving).then((ok) => { if (ok !== false) f.el.replaceWith(was); }));
    f.el.style.flex = "1"; was.replaceWith(f.el); input.focus();
    return input;
  };

  // ── left ──
  const tabs = new Map<string, ReturnType<typeof button>>();
  const drawNav = () => void reorder(nav, () => {
    for (const id of [...tabs.keys()]) if (!state.lists.some((l) => l.id === id)) tabs.delete(id);
    arrange(nav, state.lists.map((l) => {
      let b = tabs.get(l.id);
      if (!b) tabs.set(l.id, b = button({ label: l.name, kind: "quiet", size: "s", onPress: () => show(l.id) }));
      b.set({ label: `${l.name} (${l.items.length})`, pressed: l.id === at });
      return b.el;
    }));
  });
  const make = textField({ label: "New playlist", hideLabel: true, placeholder: "Name", maxLength: MAX_NAME, onInput: () => make.set({ error: null }), onSubmit: (v) => create(v) });
  let making = false;
  const create = (name: string) => {
    if (making) return; // Enter twice is one playlist
    making = true;
    const id = `p${crypto.randomUUID()}`;
    changeLists({ type: "create", name, id }).then((s) => { if (make.input.value === name) make.set({ value: "", error: null }); at = id; draw(s); }, (e) => make.set({ error: say(e) })).finally(() => { making = false; });
  };

  // ── right ──
  let shown = "", update: (items: readonly Item[]) => void = () => {};
  const place = (it: Item) => now().items.findIndex((i) => i.universeId === it.universeId);
  const moveTo = (it: Item, to: number) => void save({ type: "move", id: at, universeId: it.universeId, to });
  function row(it: Item, drag: boolean): HTMLElement {
    const id = at, name = it.name || `Game ${it.universeId}`, pic = h("div", { class: "pic" }), text = h("div", { class: "tx" });
    const edit = () => inPlace(text, more.el, { label: `Note for ${name}`, placeholder: "Note, then Enter", value: it.note, maxLength: MAX_NOTE }, (note) => ({ type: "note", id, universeId: it.universeId, note }));
    const more = iconButton({ icon: iMore, label: `More for ${name}`, size: "s", onPress: () => {
      const i = place(it), last = now().items.length - 1;
      openMenu(more.el, { label: name, items: [{ label: it.note ? "Edit note" : "Add a note", onPress: edit }, "line",
        { label: "Move to top", disabled: i <= 0, onPress: () => moveTo(it, 0) }, { label: "Move up", disabled: i <= 0, onPress: () => moveTo(it, i - 1) }, { label: "Move down", disabled: i === last, onPress: () => moveTo(it, i + 1) }, "line",
        { label: "Remove", danger: true, onPress: () => { const to = place(it); void save({ type: "remove", id, universeId: it.universeId }).then((s) => { if (s) undoable(`${name} removed`, () => void save({ type: "putBack", id, item: it, to })); }); } }] });
    } });
    text.append(h("a", { href: `https://www.roblox.com/games/${it.rootPlaceId}` }, name), ...(it.note ? [h("div", { class: "muted small" }, it.note)] : []));
    signal.addEventListener("abort", ctx.near(pic, () => void thumb(ctx, "games/icons", it.universeId).then((src) => { if (src) pic.style.backgroundImage = `url("${encodeURI(src)}")`; }, () => {})), { once: true });
    return h("div", { class: "row" }, drag ? iconButton({ icon: iGrip, label: `Move ${name}`, size: "s" }).el : null, pic, text, more.el);
  }
  const key = (it: Item) => `${it.universeId}:${it.name}:${it.note}`;
  function pane(l: Playlist): HTMLElement[] {
    const box = h("div", { class: "items" }), title = h("h3", null, l.name), head = h("div", { class: "head" }, title);
    if (l.id !== BOOKMARKS_ID) {
      const menu = iconButton({ icon: iMore, label: `More for ${l.name}`, onPress: () => void openMenu(menu.el, { label: l.name, items: [
        { label: "Rename", onPress: () => inPlace(title, menu.el, { label: "Name", value: l.name, maxLength: MAX_NAME }, (name) => ({ type: "rename", id: l.id, name })).select() },
        { label: "Delete", danger: true, onPress: async () => {
          const games = now().items.length;
          if (games && !await confirm({ title: `Delete ${l.name}?`, body: `The playlist goes, with ${many(games, "game")} in it. You can undo this right after.`, confirm: "Delete", danger: true, signal })) return;
          const was = state.lists.find((x) => x.id === l.id);
          if (!was) return; // another tab was faster
          const to = state.lists.indexOf(was);
          void save({ type: "delete", id: l.id }).then((s) => { if (s) undoable(`${was.name} deleted`, () => void save({ type: "putListBack", list: was, to })); });
        } }] }) });
      head.append(menu.el);
    }
    const none = emptyState({ title: "Nothing here yet", text: "Use the plus on a Charts card, or the Playlist button on a game page." });
    if (l.items.length > DRAG) {
      const rows = list<Item>({ label: l.name, items: l.items, key: (i) => String(i.universeId), row: (i) => row(i, false), rowHeight: 64, scroller: box, signal });
      box.append(rows.el);
      let had = l.items;
      update = (items) => { const old = new Map(had.map((i) => [i.universeId, i])); had = items.map((i) => { const o = old.get(i.universeId); return o && key(o) === key(i) ? o : i; }); rows.items(had); };
    } else {
      const drawn = new Map<string, HTMLElement>(), rows = h("div");
      update = (items) => {
        for (const k of [...drawn.keys()]) if (!items.some((i) => key(i) === k)) drawn.delete(k);
        void reorder(rows, () => arrange(rows, items.map((i) => { let el = drawn.get(key(i)); if (!el) drawn.set(key(i), el = row(i, true)); return el; })));
        none.hidden = items.length > 0;
      };
      sortable(rows, { grip: ".row>button:first-child", label: (r) => r.querySelector("a")?.textContent ?? "", signal, onMove: (_, to) => {
        const el = [...rows.children].filter((c) => !c.hasAttribute("data-rx-leaving"))[to], it = now().items.find((i) => drawn.get(key(i)) === el); // the row is there already; the saved order may be one drop behind
        if (it) moveTo(it, to);
      } });
      update(l.items); box.append(rows, none);
    }
    return [head, box];
  }
  function draw(s: PlaylistState): void {
    state = s;
    const l = now(), kind = `${l.id}:${l.items.length > DRAG}:${l.name}`;
    at = l.id;
    drawNav();
    if (kind !== shown) { shown = kind; const p = pane(l); void swap(right, h("div", { style: { display: "flex", flexDirection: "column", gap: "12px", height: "100%", minHeight: "0" } }, ...p), { from: "fade" }); } else update(l.items);
  }
  function show(id?: string): void { if (id && id !== at) { at = id; draw(state); } }

  // ── file ──
  const file = h("input", { type: "file", accept: "application/json,.json", hidden: true });
  file.addEventListener("change", () => {
    const f = file.files?.[0]; file.value = "";
    if (!f) return;
    files.set({ busy: true });
    void (async () => {
      if (f.size > MAX_FILE) throw new Error("That file is too big (at most 10 MB)");
      const incoming = readFile(await f.text()), left = leftOut((await previewImport(incoming)).left);
      if (left && !await confirm({ title: "Not everything fits", body: `${left} The rest can be imported. Nothing you have is removed.`, confirm: "Import the rest", signal })) return;
      const done = await importLists(incoming);
      const missed = leftOut(done.left); // worked out again at the save: another tab may have filled a list since the question
      toast({ text: `Imported ${many(done.addedLists, "playlist")} and ${many(done.addedItems, "game")}`, kind: missed && missed !== left ? "bad" : "good", ...(missed ? { body: missed, ms: 12_000 } : {}) });
    })().catch(bad).finally(() => files.set({ busy: false }));
  });
  const save2 = () => {
    const a = h("a", { href: URL.createObjectURL(new Blob([exportPlaylists(state)], { type: "application/json" })), download: FILE_NAME });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };
  const files = button({ label: "Import or export", kind: "quiet", onPress: () => void openMenu(files.el, { label: "File", items: [{ label: "Import a file", onPress: () => file.click() }, { label: "Export all playlists", onPress: save2 }] }) });

  const body = mask(h("div", { class: "pl" }, h("div", null, nav, make.el, button({ label: "New playlist", kind: "primary", onPress: () => create(make.input.value) }).el, files.el, file), right), "roxtra");
  const win = openDialog({ title: "Playlists", size: "l", css: CSS, body }), close = () => win.close();
  open = { show };
  void win.closed.then(() => { open = null; end.abort(); ctx.signal.removeEventListener("abort", close); });
  ctx.signal.addEventListener("abort", close, { once: true });
  draw(state);
  const stop = await onPlaylists((s) => draw(s));
  if (signal.aborted) stop(); else signal.addEventListener("abort", stop, { once: true });
}
