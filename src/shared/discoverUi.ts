// DOM pieces shared by the two discovery bundles (content/discover.ts on Charts/Discover, content/events.ts on game pages):
// styles, local storage helpers, the "add to playlist" popover and the playlists window. Pure logic lives in ./discover.
import { h, injectStyle, closeAnimated } from "./dom";
import { dockLater } from "./inpage";
import { icon } from "./icons";
import { rbx } from "./api";
import * as D from "./discover";
import { readMine, writeMine, me, ensureMigrated } from "./userData";
import { G_BOOKMARKS, G_DISCOVER } from "./userStores";
import type { Area } from "./userScope";
import { moveBookmarks } from "./bookmarkMove";

export const CSS = `
.rx-dc-btn{font:600 13px var(--rx-font);color:var(--rx-text);background:var(--rx-surface-2);border:1px solid var(--rx-line-strong);border-radius:999px;padding:5px 12px;cursor:pointer;text-decoration:none!important;display:inline-flex;align-items:center;gap:6px;line-height:1.2}
.rx-dc-btn:hover{border-color:var(--rx-emph)}
.rx-dc-btn.on{border-color:var(--rx-emph);color:var(--rx-emph)}
.rx-dc-btn.primary{background:var(--rx-primary);border-color:transparent;color:var(--rx-on-primary)}
.rx-dc-btn.danger{color:var(--rx-neg)}
.rx-dc-btn:disabled{opacity:.5;cursor:default}
.rx-dc-pop{position:fixed;z-index:100001;width:290px;max-width:92vw;max-height:70vh;overflow:auto;padding:12px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);border:1px solid var(--rx-line-strong);box-shadow:var(--rx-shadow-2);font:13px var(--rx-font);transform-origin:0 0;animation:rx-pop-in var(--rx-dur-2) var(--rx-ease) both}
.rx-dc-pop h4,.rx-dc-modal h3{margin:0 0 8px;font-size:16px;font-weight:700;color:var(--rx-text-strong)}
.rx-dc-pop label{display:flex;gap:8px;align-items:center;padding:3px 0;cursor:pointer}
.rx-dc-pop label span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-dc-row{display:flex;gap:6px;margin-top:8px}
.rx-dc-pop.rx-dc-menu{width:260px;padding:6px 0}
.rx-dc-menu .rx-dc-mi{display:flex;align-items:center;gap:10px;width:100%;box-sizing:border-box;min-height:36px;padding:6px 14px;margin:0;background:none;border:0;border-radius:0;color:var(--rx-text);font:500 14px var(--rx-font);text-align:left;cursor:pointer;text-decoration:none!important}
.rx-dc-menu .rx-dc-mi:hover:not(:disabled),.rx-dc-menu .rx-dc-mi:focus-visible,.rx-dc-menu .rx-dc-mi:focus-within{background:var(--rx-surface-2);outline:none}
.rx-dc-menu .rx-dc-mi:focus-visible,.rx-dc-menu .rx-dc-mi:has(>button:focus-visible){outline:2px solid var(--rx-emph);outline-offset:-2px}
.rx-dc-menu .rx-dc-mi:disabled{opacity:.5;cursor:default}
.rx-dc-menu .rx-dc-mi span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-dc-menu .rx-dc-mi small{color:var(--rx-text-muted);font-size:12px;font-variant-numeric:tabular-nums}
.rx-dc-menu .rx-dc-mi input[type=checkbox]{margin:0;width:16px;height:16px;accent-color:var(--rx-primary)}
.rx-dc-menu .rx-dc-mi .rx-dc-in{padding:4px 8px}
.rx-dc-menu .rx-dc-hd{padding:6px 14px 4px;font-size:12px;font-weight:600;color:var(--rx-text-muted)}
.rx-dc-menu .rx-dc-msg{padding:6px 14px;font-size:13px}
.rx-dc-menu .rx-dc-err{padding:0 14px}.rx-dc-menu .rx-dc-err:empty{display:none}
.rx-dc-sep{border-top:1px solid var(--rx-line);margin:6px 0}
.rx-dc-in{flex:1;min-width:0;font:13px var(--rx-font);padding:5px 8px;border-radius:var(--rx-r2);border:1px solid var(--rx-line-strong);background:var(--rx-surface-2);color:inherit;box-sizing:border-box}
.rx-dc-err{color:var(--rx-neg);font-size:12px;margin-top:6px;min-height:0}
.rx-dc-bg{position:fixed;inset:0;z-index:100000;background:var(--rx-scrim);display:flex;align-items:center;justify-content:center;animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
.rx-dc-modal{width:min(680px,calc(100% - 24px));max-height:84vh;overflow:auto;border-radius:var(--rx-r3);padding:16px;background:var(--rx-surface-1);color:var(--rx-text);box-shadow:var(--rx-shadow-2);font:13px var(--rx-font);animation:rx-pop-in var(--rx-dur-3) var(--rx-ease) both}
.rx-dc-top{display:flex;align-items:center;gap:8px;margin-bottom:6px}.rx-dc-top h3{flex:1;margin:0}
.rx-dc-x{background:none;border:0;color:inherit;opacity:.6;cursor:pointer;font-size:16px;padding:0 4px}.rx-dc-x:hover{opacity:1}
.rx-dc-chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 10px}
.rx-dc-chips button{font:600 12px var(--rx-font);color:inherit;background:var(--rx-surface-2);border:1px solid var(--rx-line-strong);border-radius:999px;padding:3px 10px;cursor:pointer}
.rx-dc-chips .rx-dc-chip{display:inline-flex;align-items:center;gap:4px}
.rx-dc-hd{margin:10px 0 2px;font-weight:600}
.rx-dc-chips button.on{background:var(--rx-primary);color:var(--rx-on-primary);border-color:transparent}
.rx-dc-li{display:flex;gap:10px;align-items:center;padding:8px 0;border-top:1px solid var(--rx-line)}
.rx-dc-li img,.rx-dc-li .ph{width:48px;height:48px;border-radius:var(--rx-r2);object-fit:cover;background:var(--rx-surface-3);flex:none}
.rx-dc-li .tx{flex:1;min-width:0}
.rx-dc-li .tx a{font-weight:700;color:var(--rx-text-strong);display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-dc-li .tx input{width:100%;margin-top:3px}
.rx-dc-li .ops{display:flex;gap:2px;flex:none}
.rx-dc-li .ops button{background:none;border:1px solid transparent;border-radius:var(--rx-r1);color:inherit;cursor:pointer;padding:2px 6px;font-size:14px}
.rx-dc-li .ops button:hover{border-color:var(--rx-line-strong)}
.rx-dc-li .ops button:disabled{opacity:.25;cursor:default}
.rx-dc-msg{padding:14px 0;opacity:.75}
.rx-dc-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:100002;padding:8px 14px;border-radius:var(--rx-r2);background:var(--rx-surface-3);color:var(--rx-text-strong);font:600 13px var(--rx-font);box-shadow:var(--rx-shadow-2);animation:rx-toast-in var(--rx-dur-2) var(--rx-ease) both}
`;
export const ensureStyle = () => injectStyle("rx-dc-ui", CSS);

// ── local storage (chrome.storage.local, per Roblox account: key@<user id>, see userData.ts) ──
// Logged out: reads give undefined and writes throw "Log in to Roblox..." (every caller already catches), nothing is stored.
export const readKey = <T = unknown>(base: string): Promise<T | undefined> => readMine<T>(base);
async function mutate<S>(base: string, fn: (cur: unknown) => S): Promise<S> {
  const next = fn(await readMine(base));
  if (!(await writeMine(base, next))) throw new Error("Log in to Roblox to save this.");
  return next;
}

/** Moves the old Bookmark button's data into the built-in Bookmarks playlist, once per page, before anything reads or changes playlists.
 *  Order matters: write the playlists (with their marker), read them back, and only when every old bookmark is there remove the old key.
 *  Any failure leaves the old key in place and the next page tries again. Logged out: nothing happens. */
let migrating: Promise<void> | null = null;
export function ensureBookmarksMigrated(): Promise<void> {
  return (migrating ??= (async () => {
    const uid = await me();
    await Promise.all([ensureMigrated(G_DISCOVER, uid), ensureMigrated(G_BOOKMARKS, uid)]); // the old unscoped keys first, like every read here
    await moveBookmarks(chrome.storage.local as unknown as Area, uid); // see shared/bookmarkMove.ts: one joint read, no empty write
  })().catch(() => { migrating = null; }));
}
export const loadPlaylists = async () => { await ensureBookmarksMigrated(); return D.withBookmarksList(D.normalizePlaylists(await readKey(D.PLAYLISTS_KEY))); };
/** Applies one change and returns the state to SHOW: the built-in Bookmarks list is always in it and first, even while nothing has stored it yet. */
export const playlistOp = async (op: D.PlaylistOp) => { await ensureBookmarksMigrated(); return D.withBookmarksList(await mutate(D.PLAYLISTS_KEY, (cur) => D.applyPlaylistOp(cur, op))); };
export const loadHidden = async () => D.normalizeHidden(await readKey(D.HIDDEN_KEY));
export const hiddenOp = (op: D.HiddenOp) => mutate(D.HIDDEN_KEY, (cur) => D.applyHiddenOp(cur, op));

export function downloadText(filename: string, text: string, mime: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = h("a", { href: url, download: filename, style: { display: "none" } });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function toast(text: string) {
  const el = h("div", { class: "rx-dc-toast", role: "status" }, text);
  dockLater(el, "center"); // centred, above Roblox's chat and other ROXTRA cards when they share the bottom line (dock.ts)
  setTimeout(() => closeAnimated(el, { remove: true }), 3500);
}

// ── game icons (batched, cached by rbx) ──────────────────────────────────────
export async function gameIcons(universeIds: number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  const ids = [...new Set(universeIds)].filter((n) => n > 0);
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const r = await rbx<{ data: { targetId: number; state: string; imageUrl: string | null }[] }>(
      `https://thumbnails.roblox.com/v1/games/icons?universeIds=${chunk.join(",")}&size=150x150&format=Webp&returnPolicy=PlaceHolder`, { ttl: 600_000 })
      .catch(() => ({ data: [] as { targetId: number; state: string; imageUrl: string | null }[] }));
    for (const d of r.data) if (d.state === "Completed" && d.imageUrl) out.set(d.targetId, d.imageUrl);
  }
  return out;
}

// ── popover + modal ──────────────────────────────────────────────────────────
export type GameRef = { universeId: number; rootPlaceId: number; name: string };

/** Show `pop` under `anchor` (left edges lined up, or right edges with `end`); Esc or a click outside closes it. */
export function popAt(anchor: HTMLElement, pop: HTMLElement, opts: { end?: boolean; onClose?: () => void } = {}) {
  document.body.append(pop);
  if (opts.end) pop.style.transformOrigin = "100% 0";
  const place = () => {
    const r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth, hgt = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(document.body.clientWidth - w - 8, opts.end ? r.right - w : r.left)) + "px";
    const below = r.bottom + 6;
    pop.style.top = (below + hgt > window.innerHeight - 8 ? Math.max(8, r.top - hgt - 6) : below) + "px";
  };
  place();
  const grow = new ResizeObserver(place); // rows arrive after the popover opens
  grow.observe(pop);
  window.addEventListener("scroll", place, { passive: true });
  window.addEventListener("resize", place);
  const close = () => { grow.disconnect(); window.removeEventListener("scroll", place); window.removeEventListener("resize", place); closeAnimated(pop, { remove: true }); document.removeEventListener("keydown", onKey, true); document.removeEventListener("mousedown", onDown, true); opts.onClose?.(); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { close(); anchor.focus(); } };
  const onDown = (e: MouseEvent) => { if (!pop.contains(e.target as Node) && !anchor.contains(e.target as Node)) close(); };
  document.addEventListener("keydown", onKey, true);
  setTimeout(() => document.addEventListener("mousedown", onDown, true), 0);
  return close;
}

/** Menu under `anchor`: tick playlists to put the experience in or out of them, make a new one, or open the playlists window.
 *  `extra` adds link rows at the bottom (the game page adds "All bookmarks"). */
let openAdd: { anchor: HTMLElement; close: () => void } | null = null;
export async function openAddToPlaylist(anchor: HTMLElement, game: GameRef, onChange?: (state: D.PlaylistState) => void, extra: { label: string; run: () => void }[] = []) {
  if (openAdd) { const was = openAdd.anchor; openAdd.close(); if (was === anchor) return; } // the same button again = toggle closed
  ensureStyle();
  const body = h("div");
  const err = h("div", { class: "rx-dc-err", role: "alert" });
  const pop = h("div", { class: "rx-dc-pop rx-dc-menu", "data-rx-add": "1", role: "dialog", "aria-label": "Save to playlist" }, h("div", { class: "rx-dc-hd" }, "Save to playlist"), body, err);
  const close = popAt(anchor, pop, { onClose: () => { anchor.setAttribute("aria-expanded", "false"); openAdd = null; } });
  openAdd = { anchor, close };
  anchor.setAttribute("aria-expanded", "true");
  const run = async (op: D.PlaylistOp) => {
    err.textContent = "";
    try { const s = await playlistOp(op); draw(s); onChange?.(s); } catch (e) { err.textContent = (e as Error).message || "Could not save."; }
  };
  const make = async (name: string) => {
    if (!name) { err.textContent = "Give the playlist a name"; return; }
    err.textContent = "";
    try {
      const created = await playlistOp({ type: "create", name });
      const id = created.lists.find((l) => l.name.toLowerCase() === name.toLowerCase())!.id;
      const s2 = await playlistOp({ type: "add", id, item: game });
      draw(s2); onChange?.(s2);
    } catch (e) { err.textContent = (e as Error).message || "Could not save."; }
  };
  const link = (label: string, go: () => void) => h("button", { class: "rx-dc-mi", type: "button", onclick: () => { close(); go(); } }, label);
  const draw = (s: D.PlaylistState) => {
    const rows = s.lists.map((l) => {
      const has = l.items.some((i) => i.universeId === game.universeId);
      const box = h("input", { type: "checkbox", checked: has ? "" : null, "data-list": l.id });
      box.checked = has;
      box.addEventListener("change", () => void run(box.checked
        ? { type: "add", id: l.id, item: game }
        : { type: "remove", id: l.id, universeId: game.universeId }));
      return h("label", { class: "rx-dc-mi" }, box, h("span", { title: l.name }, l.name), h("small", null, String(l.items.length)));
    });
    const newRow = h("button", { class: "rx-dc-mi", type: "button", "data-rx-new": "1" }, icon("plus", 16), "New playlist");
    newRow.addEventListener("click", () => {
      const input = h("input", { class: "rx-dc-in", type: "text", maxlength: D.MAX_NAME, placeholder: "Playlist name, then Enter", "aria-label": "New playlist name" });
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") void make(input.value.trim()); });
      newRow.replaceWith(h("div", { class: "rx-dc-mi" }, input));
      input.focus();
    });
    const at = document.activeElement?.getAttribute("data-list"); // the redraw replaces the ticked box: keep the keyboard on it
    body.replaceChildren(
      ...(rows.length ? rows : [h("div", { class: "rx-dc-msg" }, "No playlists yet.")]),
      newRow, h("div", { class: "rx-dc-sep" }),
      link("All playlists", () => void openPlaylists()), ...extra.map((x) => link(x.label, x.run)));
    (rows.map((r) => r.querySelector("input")!).find((b) => b.dataset.list === at) ?? body.querySelector<HTMLElement>("input,button"))?.focus();
  };
  draw(await loadPlaylists());
}

function modal(title: string, body: Node, marker = ""): () => void {
  const close = () => { closeAnimated(bg, { remove: true, backdrop: true }); document.removeEventListener("keydown", onKey, true); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
  const bg = h("div", { class: "rx-dc-bg", "data-rx-m": marker || null, onclick: (e: Event) => { if (e.target === bg) close(); } },
    h("div", { class: "rx-dc-modal", role: "dialog", "aria-label": title },
      h("div", { class: "rx-dc-top" }, h("h3", null, title), h("button", { class: "rx-dc-x", type: "button", "aria-label": "Close", onclick: close }, icon("close", 16))), body));
  document.addEventListener("keydown", onKey, true);
  document.body.append(bg);
  return close;
}

/** The playlists window: browse, reorder, add notes, rename, delete, import and export. */
export async function openPlaylists(selectId?: string) {
  ensureStyle();
  document.querySelector(".rx-dc-bg[data-rx-m=pl]")?.remove();
  const body = h("div");
  const close = modal("Playlists", body, "pl");
  let st = await loadPlaylists();
  let sel = selectId && st.lists.some((l) => l.id === selectId) ? selectId : st.lists[0]?.id ?? "";
  const err = h("div", { class: "rx-dc-err", role: "alert" });
  const run = async (op: D.PlaylistOp) => { err.textContent = ""; try { st = await playlistOp(op); draw(); } catch (e) { err.textContent = (e as Error).message || "Could not save."; } };

  const fileIn = h("input", { type: "file", accept: "application/json,.json", style: { display: "none" } });
  fileIn.addEventListener("change", async () => {
    const f = fileIn.files?.[0];
    fileIn.value = "";
    if (!f) return;
    try {
      const text = await f.text();
      await ensureBookmarksMigrated();
      const r = D.importPlaylists(await readKey(D.PLAYLISTS_KEY), text);
      if (!(await writeMine(D.PLAYLISTS_KEY, r.state))) throw new Error("Log in to Roblox to save this.");
      st = D.withBookmarksList(r.state);
      if (!sel) sel = st.lists[0]?.id ?? "";
      draw();
      toast(`Imported ${r.addedLists} playlist${r.addedLists === 1 ? "" : "s"} and ${r.addedItems} experience${r.addedItems === 1 ? "" : "s"}`);
    } catch (e) { err.textContent = (e as Error).message || "Import failed."; }
  });

  function draw() {
    const list = st.lists.find((l) => l.id === sel) ?? st.lists[0];
    if (list) sel = list.id; else sel = "";
    const chips = h("div", { class: "rx-dc-chips" }, st.lists.map((l) =>
      h("button", { type: "button", class: l.id === sel ? "on" : "", onclick: () => { sel = l.id; draw(); } }, `${l.name} (${l.items.length})`)));
    const newIn = h("input", { class: "rx-dc-in", type: "text", maxlength: D.MAX_NAME, placeholder: "New playlist name", "aria-label": "New playlist name" });
    const make = () => { const name = newIn.value.trim(); if (!name) { err.textContent = "Give the playlist a name"; return; } void run({ type: "create", name }).then(() => { sel = st.lists.find((l) => l.name.toLowerCase() === name.toLowerCase())?.id ?? sel; draw(); }); };
    newIn.addEventListener("keydown", (e) => { if (e.key === "Enter") make(); });
    const tools = h("div", { class: "rx-dc-row", style: { flexWrap: "wrap" } },
      newIn, h("button", { class: "rx-dc-btn primary", type: "button", onclick: make }, "New playlist"),
      h("button", { class: "rx-dc-btn", type: "button", onclick: () => fileIn.click() }, "Import JSON"),
      h("button", { class: "rx-dc-btn", type: "button", disabled: st.lists.length ? null : "", onclick: () => { downloadText("roxtra-playlists.json", D.exportPlaylists(st), "application/json"); toast("Playlists exported"); } }, "Export JSON"));

    const parts: Node[] = [chips];
    if (list) {
      const rename = h("button", { class: "rx-dc-btn", type: "button", onclick: () => { const n = prompt("Rename playlist", list.name); if (n != null) void run({ type: "rename", id: list.id, name: n }); } }, "Rename");
      const del = h("button", { class: "rx-dc-btn danger", type: "button", onclick: () => { if (confirm(`Delete the playlist "${list.name}" (${list.items.length} experiences)? This cannot be undone.`)) void run({ type: "delete", id: list.id }); } }, "Delete playlist");
      parts.push(h("div", { class: "rx-dc-row", style: { marginTop: "0" } }, h("strong", { style: { flex: "1", alignSelf: "center" } }, list.name), ...(list.id === D.BOOKMARKS_LIST_ID ? [] : [rename, del])));
      if (!list.items.length) parts.push(h("div", { class: "rx-dc-msg" }, "Empty. Use the + on a Charts card or the Add to playlist button on a game page."));
      const imgs = new Map<number, HTMLImageElement>();
      list.items.forEach((it, i) => {
        const img = h("img", { alt: "", loading: "lazy" });
        imgs.set(it.universeId, img);
        const note = h("input", { class: "rx-dc-in", type: "text", maxlength: D.MAX_NOTE, value: it.note, placeholder: "Add a note", "aria-label": `Note for ${it.name}` });
        note.addEventListener("change", () => void run({ type: "note", id: list.id, universeId: it.universeId, note: note.value }));
        const b = (label: Node, title: string, fn: () => void, disabled = false) => h("button", { type: "button", title, "aria-label": title, disabled: disabled ? "" : null, onclick: fn }, label);
        parts.push(h("div", { class: "rx-dc-li", "data-u": it.universeId },
          img,
          h("div", { class: "tx" }, h("a", { href: `https://www.roblox.com/games/${it.rootPlaceId}`, title: it.name }, it.name || `Experience ${it.universeId}`), note),
          h("div", { class: "ops" },
            b(icon("arrow-up", 14), "Move up", () => void run({ type: "move", id: list.id, universeId: it.universeId, to: i - 1 }), i === 0),
            b(icon("arrow-down", 14), "Move down", () => void run({ type: "move", id: list.id, universeId: it.universeId, to: i + 1 }), i === list.items.length - 1),
            b(icon("close", 14), "Remove from playlist", () => void run({ type: "remove", id: list.id, universeId: it.universeId })))));
      });
      void gameIcons(list.items.map((i) => i.universeId)).then((m) => { for (const [u, src] of m) imgs.get(u)?.setAttribute("src", src); });
    } else parts.push(h("div", { class: "rx-dc-msg" }, "No playlists yet. Make one below, or import a file."));
    body.replaceChildren(...parts, tools, err, fileIn);
  }
  draw();
  return close;
}

/** The block list window: keywords and creators that hide experiences (Charts, Search) and items (Catalog) on this device. Opened from the Hidden menu on Charts and from the Catalog. */
export async function openBlockList(onChange?: (state: D.HiddenState) => void) {
  ensureStyle();
  document.querySelector(".rx-dc-bg[data-rx-m=block]")?.remove();
  const body = h("div");
  modal("Block list", body, "block");
  let st = await loadHidden();
  const err = h("div", { class: "rx-dc-err", role: "alert" });
  const run = async (op: D.HiddenOp) => { err.textContent = ""; try { st = await hiddenOp(op); onChange?.(st); draw(); } catch (e) { err.textContent = (e as Error).message || "Could not save."; } };
  const adder = (id: string, placeholder: string, label: string, make: (v: string) => D.HiddenOp) => {
    const input = h("input", { class: "rx-dc-in", id, type: "text", maxlength: "200", placeholder, "aria-label": label });
    const go = () => { const v = input.value.trim(); if (!v) return; input.value = ""; void run(make(v)); };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    return h("div", { class: "rx-dc-row" }, input, h("button", { class: "rx-dc-btn primary", type: "button", onclick: go }, "Add"));
  };
  const chip = (text: string, title: string, remove: () => void) => h("button", { class: "rx-dc-chip", type: "button", title: `Remove ${title}`, "aria-label": `Remove ${title}`, onclick: remove }, text, " ", icon("close", 12));
  function draw() {
    body.replaceChildren(
      h("div", { class: "rx-dc-msg" }, "Hides matching experiences on Charts and Search, and matching items in the Catalog. Stored on this device only; Roblox is not told."),
      h("div", { class: "rx-dc-hd" }, "Keywords (matched anywhere in the name)"),
      adder("rx-bl-kw", "Add a keyword", "Keyword to block", (v) => ({ type: "blockKeyword", keyword: v })),
      h("div", { class: "rx-dc-chips", id: "rx-bl-kws" }, st.keywords.map((k) => chip(k, k, () => void run({ type: "unblockKeyword", keyword: k })))),
      h("div", { class: "rx-dc-hd" }, "Creators (a profile or community link, or the exact name)"),
      adder("rx-bl-cr", "Paste a link or type a name", "Creator to block", (v) => ({ type: "blockCreator", text: v })),
      h("div", { class: "rx-dc-chips", id: "rx-bl-crs" }, st.creators.map((c) => chip(c.name || `${c.type === "Group" ? "Community" : "User"} ${c.id}`, c.name || String(c.id), () => void run({ type: "unblockCreator", key: D.creatorKey(c) })))),
      err);
  }
  draw();
}
