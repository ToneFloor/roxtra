// Avatars kept on this device: no limit from Roblox, nobody else sees them. Same list and shape as in 0.8.0. Every change reads the stored list first and
// writes it under the storage lock, so two open editors never erase each other's.
import { h } from "../../../../../core";
import { readKeys } from "../../../../../core";
import { date } from "../../../../../core/format";
import { update } from "../../../../../core/store";
import { button } from "../../../../../ui";
import { emptyState, skeleton } from "../../../../../ui/flow.shared";
import { list } from "../../../../../ui/list";
import { undoable } from "../../../../../ui/toast.shared";
import { confirm } from "../../../../../ui/window.shared";
import { failed } from "../../../view.shared";
import type { Editor, Screen } from "../app";
import { cardEl, drawnPicture } from "../cards";
import { openSaved, savedForm, type LocalJson } from "../../engine/pack";
import { showLook } from "./contents";
import { wearLater } from "../add";
import { saveFile } from "../file";
import { askName } from "./outfits";

export const KEY = "localOutfits", MAX = 1000, NAME = 100;
const ok = (v: unknown): v is LocalJson => { const j = v as Partial<LocalJson> | null; return !!j && typeof j === "object" && typeof j.name === "string" && typeof j.buffer === "string" && j.buffer.length > 0 && typeof j.date === "number"; };
/** null: something is stored that is not a list. Then nothing is ever written over it. */
export const readList = (v: unknown): unknown[] | null => v === undefined || v === null ? [] : Array.isArray(v) ? v : null;
/** The same avatar in the stored list, and still as it was shown. */
export const sameAvatar = (a: LocalJson, b: unknown): boolean => ok(b) && a.id === b.id && a.name === b.name && a.date === b.date && a.buffer === b.buffer && (a.bg ?? 0) === (b.bg ?? 0);
const newId = (): number => { const [a, b] = crypto.getRandomValues(new Uint32Array(2)); return (a! % 0x10_0000) * 0x1_0000_0000 + b! + 1; };
/** Every avatar gets an id of its own; 0.8.0 gave many the same one. The first keeps it. What we can't read is left alone. null: all have one. */
export function numbered(list: readonly unknown[]): unknown[] | null {
  const seen = new Set<number>();
  let did = false;
  const out = list.map((j) => {
    if (!ok(j)) return j;
    if (Number.isSafeInteger(j.id) && j.id > 0 && !seen.has(j.id)) { seen.add(j.id); return j; }
    let id = newId(); while (seen.has(id)) id = newId();
    seen.add(id); did = true;
    return { ...j, id };
  });
  return did ? out : null;
}
/** `file` into `have`: what is there already (same name and time) stays as it is. */
export function merge(have: readonly unknown[], file: unknown): { list: unknown[]; added: number; known: number; bad: number; full: number } {
  if (!Array.isArray(file)) throw new Error("This is not a list of avatars");
  const key = (j: LocalJson) => `${j.date} ${j.name}`, keys = new Set(have.filter(ok).map(key)), list = [...have];
  let added = 0, known = 0, bad = 0, full = 0;
  for (const j of file as unknown[]) {
    if (!ok(j)) bad++; else if (keys.has(key(j))) known++; else if (list.length >= MAX) full++;
    else { keys.add(key(j)); added++; list.push({ name: j.name.slice(0, 1000), id: typeof j.id === "number" ? j.id : 0, ...(typeof j.creator === "number" ? { creator: j.creator } : {}), date: j.date, ...(typeof j.image === "string" && /^data:image\/(?:webp|png|jpeg);base64,/.test(j.image) ? { image: j.image } : {}), buffer: j.buffer, bg: typeof j.bg === "number" ? j.bg : 0 }); }
  }
  return { list, added, known, bad, full };
}
/** Throws when it could not be written: the reason is shown. */
async function change(run: (list: unknown[]) => unknown[] | null): Promise<void> {
  let why = "";
  await update([KEY], (have) => { const l = readList(have[KEY]); if (!l) { why = "The stored avatars couldn't be read, so nothing was changed"; return null; } const next = run([...l]); if (!next) { why ||= "This avatar was changed in another tab. Look again."; return null; } return { [KEY]: numbered(next) ?? next }; });
  if (why) throw new Error(why);
}
/** -1 also when two fit: then nobody can say which one is meant. */
export const at = (l: readonly unknown[], j: LocalJson): number => { const i = l.findIndex((x) => sameAvatar(j, x)); return l.some((x, k) => k > i && sameAvatar(j, x)) ? -1 : i; };
/** Without 3D it is kept too, only without a picture. */
async function shoot(e: Editor, name: string): Promise<LocalJson> {
  const d = e.store.doc, image = await e.stage.started.then((g) => g.picture(`now ${Date.now()}`, () => Promise.resolve(d), 0.6)).catch(() => null);
  return { ...savedForm(d, name, e.me), id: newId(), ...(image ? { image } : {}) };
}
const words = (x: unknown) => /quota|space/i.test(String(x)) ? "This computer has no room left for it. Nothing was saved." : x instanceof Error ? x.message : "It couldn't be saved";

export const screen: Screen = (e, ctx) => {
  const box = h("div", null, skeleton("box", { height: 240 }));
  /** It writes; `heard` draws what is stored then. */
  const attempt = async (run: () => Promise<void>, good?: string): Promise<boolean> => { try { await run(); if (good) e.say(good, "good"); return true; } catch (x) { e.say(words(x), "bad"); return false; } };
  const add = button({ label: "Keep this avatar", onPress: () => { if (e.loaded()) askName("Keep this avatar on this device", "Keep", "Untitled Avatar", NAME, "It stays on this device and is not sent to Roblox.", (name) => attempt(async () => { const j = await shoot(e, name); await change((l) => { if (l.length >= MAX) throw new Error(`There is room for ${MAX} avatars. Delete one first.`); return [j, ...l]; }); }, `"${name}" is kept on this device`)); } });
  const out = button({ label: "Export", kind: "quiet", onPress: () => readKeys([KEY]).then((v) => { const l = readList(v[KEY]) ?? []; if (!l.length) return e.say("There is nothing to export yet"); saveFile("localOutfits.json", new Blob([JSON.stringify(l)], { type: "application/json" })); }) });
  const pick = h("input", { type: "file", accept: ".json,application/json", hidden: true }), into = button({ label: "Import", kind: "quiet", onPress: () => pick.click() });
  pick.addEventListener("change", () => { const f = pick.files?.[0]; pick.value = ""; if (f) void (async () => {
    try {
      let r = { added: 0, known: 0, bad: 0, full: 0 };
      const data = JSON.parse(await f.text()) as unknown;
      await change((l) => { const m = merge(l, data); r = m; return m.list; });
      e.say([`${r.added} added`, r.known ? `${r.known} were already here` : "", r.bad ? `${r.bad} couldn't be read` : "", r.full ? `${r.full} did not fit` : ""].filter(Boolean).join(", "), r.added ? "good" : "info");
    } catch (x) { e.say(x instanceof SyntaxError ? "This file couldn't be read" : words(x), "bad"); }
  })(); });
  /** It goes back to its place while the message stands. */
  const remove = async (j: LocalJson): Promise<void> => {
    if (!await confirm({ title: `Delete "${j.name}"?`, confirm: "Delete", danger: true, body: "It is kept on this device and nowhere else. You can undo this right after." })) return;
    let i = -1, was: unknown;
    if (await attempt(() => change((l) => { i = at(l, j); if (i < 0) return null; [was] = l.splice(i, 1); return l; }))) undoable(`"${j.name}" deleted`, () => void attempt(() => change((l) => { l.splice(i, 0, was); return l; })));
  };
  const tile = (j: LocalJson): HTMLElement => {
    const doc = () => openSaved(j), image = j.image && /^data:image\//.test(j.image) ? j.image : null;
    const img = image ? h("span", { class: "pic" }, h("img", { alt: "", class: "on", src: image })) : drawnPicture(ctx, async () => (await e.stage.started).picture(`kept ${j.id} ${j.date} ${j.name}`, doc));
    return cardEl(e, { name: j.name, line: date(j.date, ctx.get("ui.dateFormat")), pic: img, press: () => wearLater(e, true, async () => ({ ...await doc(), kind: "own" })).catch((x: unknown) => e.say(words(x), "bad")), menu: () => [
      { label: "What is in it", onPress: () => showLook(e, j.name, async () => ({ ...await doc(), kind: "own" })) },
      { label: "Rename", onPress: () => askName("Rename this avatar", "Rename", j.name, NAME, null, (name) => attempt(() => change((l) => { const i = at(l, j); if (i < 0) return null; l[i] = { ...(l[i] as LocalJson), name }; return l; }), `It is called "${name}" now`)) },
      { label: "Replace with this avatar", onPress: async () => { if (e.loaded() && await confirm({ title: `Replace "${j.name}"?`, confirm: "Replace", danger: true, body: h("p", null, "The avatar in the editor takes its place on this device.") })) await attempt(async () => { const n = await shoot(e, j.name); n.date = j.date; n.id = j.id; await change((l) => { const i = at(l, j); if (i < 0) return null; l[i] = n; return l; }); }, `"${j.name}" is replaced`); } },
      "line", { label: "Delete", danger: true, onPress: () => remove(j) },
    ] });
  };
  const grid = list<LocalJson>({ label: "On this device", items: [], key: (j) => String(j.id), rowHeight: 162, minWidth: 116, gap: 12, signal: ctx.signal, row: tile }); // up to 1,000 of them: only those in view are made
  let shown: LocalJson[] = [], turn = 0;
  async function draw(): Promise<void> {
    const mine = ++turn;
    try {
      let stored = readList((await readKeys([KEY]))[KEY]);
      if (stored && numbered(stored)) { await change((l) => l).catch(() => {}); stored = readList((await readKeys([KEY]))[KEY]); }
      if (mine !== turn || ctx.signal.aborted) return;
      if (!stored) { box.replaceChildren(h("p", { class: "muted" }, "The stored avatars couldn't be read. They are left as they are.")); return; }
      const old = new Map(shown.map((j) => [j.id, j]));
      shown = (numbered(stored) ?? stored).filter(ok).map((j) => { const o = old.get(j.id); return o && o.image === j.image && sameAvatar(o, j) ? o : j; }); // the same one again is not drawn again
      if (!shown.length) { box.replaceChildren(emptyState({ title: "Nothing kept yet", text: "Avatars you keep here stay on this device. Roblox and other people don't see them." })); return; }
      if (grid.el.parentElement !== box) box.replaceChildren(grid.el);
      grid.items(shown);
    } catch (x) { if (!ctx.signal.aborted) box.replaceChildren(failed("Couldn't load the stored avatars.", x, () => void draw())); }
  }
  const heard = (c: Record<string, unknown>, area: string) => { if (area === "local" && KEY in c) void draw(); };
  chrome.storage.onChanged.addListener(heard); ctx.undo(() => chrome.storage.onChanged.removeListener(heard));
  let gone = false;
  e.stage.on3D((engine) => { if (!engine) gone = true; else if (gone) { gone = false; grid.refresh(); } }, ctx.signal); // 3D is back: the pictures it owes
  void draw();
  return h("div", { class: "form", style: { maxWidth: "none" } }, h("div", { class: "actions" }, add.el, out.el, into.el, pick), box);
};
