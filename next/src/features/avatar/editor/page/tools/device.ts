// Avatars kept on this computer: no limit from Roblox, nobody else sees them. Same list and shape as in 0.8.0. Every change reads the stored list first and
// writes it under the storage lock, so two open editors never erase each other's.
import { h } from "../../../../../core";
import { readKeys } from "../../../../../core";
import { update } from "../../../../../core/store";
import { button } from "../../../../../ui";
import { emptyState, skeleton } from "../../../../../ui/flow.shared";
import { confirm } from "../../../../../ui/window.shared";
import { failed } from "../../../view.shared";
import type { Editor, Screen } from "../app";
import { cardEl, drawnPicture } from "../cards";
import type { LocalJson } from "../engine";
import { showLook } from "./contents";
import { saveFile } from "../file";
import { askName } from "./outfits";

export const KEY = "localOutfits", MAX = 1000, NAME = 100;
const ok = (v: unknown): v is LocalJson => { const j = v as Partial<LocalJson> | null; return !!j && typeof j === "object" && typeof j.name === "string" && typeof j.buffer === "string" && j.buffer.length > 0 && typeof j.date === "number"; };
/** null: something is stored that is not a list. Then nothing is ever written over it. */
export const readList = (v: unknown): unknown[] | null => v === undefined || v === null ? [] : Array.isArray(v) ? v : null;
/** The same avatar in the stored list. Ids are all alike in old records, so name, time and contents decide. */
export const sameAvatar = (a: LocalJson, b: unknown): boolean => ok(b) && a.name === b.name && a.date === b.date && a.buffer === b.buffer;
/** `file` into `have`: what is there already (same name and time) stays as it is. */
export function merge(have: readonly unknown[], file: unknown): { list: unknown[]; added: number; known: number; bad: number; full: number } {
  if (!Array.isArray(file)) throw new Error("This is not a list of avatars.");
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
  await update([KEY], (have) => { const l = readList(have[KEY]); if (!l) { why = "The stored avatars could not be read, so nothing was changed."; return null; } const next = run([...l]); if (!next) { why ||= "This avatar was changed in another tab. Look again."; return null; } return { [KEY]: next }; });
  if (why) throw new Error(why);
}
const at = (l: unknown[], j: LocalJson) => l.findIndex((x) => sameAvatar(j, x));
async function shoot(e: Editor, name: string): Promise<LocalJson> {
  const g = await e.stage.started, d = e.store.doc, j = g.pack(d, name, e.me), image = await g.picture(`now ${Date.now()}`, () => Promise.resolve(d), 0.6);
  j.date = Date.now();
  if (image) j.image = image; else delete j.image;
  return j;
}
const words = (x: unknown) => /quota|space/i.test(String(x)) ? "This computer has no room left for it. Nothing was saved." : x instanceof Error ? x.message : "It could not be saved.";

export const screen: Screen = (e, ctx) => {
  const box = h("div", null, skeleton("box", { height: 240 }));
  const attempt = async (run: () => Promise<void>, good: string): Promise<boolean> => { try { await run(); e.say(good, "good"); await draw(); return true; } catch (x) { e.say(words(x), "bad"); return false; } };
  const add = button({ label: "Keep this avatar", onPress: () => { if (e.store.ready) askName("Keep this avatar on this computer", "Keep", "Untitled Avatar", NAME, "It stays on this computer and is not sent to Roblox.", (name) => attempt(async () => { const j = await shoot(e, name); await change((l) => { if (l.length >= MAX) throw new Error(`There is room for ${MAX} avatars. Delete one first.`); return [j, ...l]; }); }, `"${name}" is kept on this computer.`)); } });
  const out = button({ label: "Export", kind: "quiet", onPress: () => void readKeys([KEY]).then((v) => { const l = readList(v[KEY]) ?? []; if (!l.length) return e.say("There is nothing to export yet."); saveFile("localOutfits.json", new Blob([JSON.stringify(l)], { type: "application/json" })); }) });
  const pick = h("input", { type: "file", accept: ".json,application/json", hidden: true }), into = button({ label: "Import", kind: "quiet", onPress: () => pick.click() });
  pick.addEventListener("change", () => { const f = pick.files?.[0]; pick.value = ""; if (f) void (async () => {
    try {
      let r = { added: 0, known: 0, bad: 0, full: 0 };
      const data = JSON.parse(await f.text()) as unknown;
      await change((l) => { const m = merge(l, data); r = m; return m.list; });
      e.say([`${r.added} added`, r.known ? `${r.known} were already here` : "", r.bad ? `${r.bad} could not be read` : "", r.full ? `${r.full} did not fit` : ""].filter(Boolean).join(", ") + ".", r.added ? "good" : "info");
      await draw();
    } catch (x) { e.say(x instanceof SyntaxError ? "This file could not be read." : words(x), "bad"); }
  })(); });
  async function draw(): Promise<void> {
    try {
      const stored = readList((await readKeys([KEY]))[KEY]);
      if (ctx.signal.aborted) return;
      if (!stored) { box.replaceChildren(h("p", { class: "muted" }, "The stored avatars could not be read. They are left as they are.")); return; }
      const all = stored.filter(ok);
      if (!all.length) { box.replaceChildren(emptyState({ title: "Nothing kept yet", text: "Avatars you keep here stay on this computer. Roblox and other people don't see them." })); return; }
      box.replaceChildren(h("div", { class: "items" }, all.map((j) => {
        const doc = async () => (await e.stage.started).unpack(j), image = j.image && /^data:image\//.test(j.image) ? j.image : null;
        const img = image ? h("span", { class: "pic" }, h("img", { alt: "", class: "on", src: image })) : drawnPicture(ctx, async () => (await e.stage.started).picture(`kept ${j.date} ${j.name}`, doc));
        return cardEl(e, { name: j.name, line: new Date(j.date).toLocaleDateString(), pic: img, press: async () => { const d = await doc(), now = e.store.doc; e.store.set({ bg: d.bg, look: { ...d.look, type: d.look.type ?? now.look.type, colors: d.look.colors ?? now.look.colors, scales: d.look.scales ?? now.look.scales } }); }, menu: () => [
          { label: "What is in it", onPress: () => showLook(e, j.name, async () => (await doc()).look) },
          { label: "Rename", onPress: () => askName("Rename this avatar", "Rename", j.name, NAME, null, (name) => attempt(() => change((l) => { const i = at(l, j); if (i < 0) return null; l[i] = { ...j, name }; return l; }), `It is called "${name}" now.`)) },
          { label: "Replace with this avatar", onPress: () => void (async () => { if (await confirm({ title: `Replace "${j.name}"?`, confirm: "Replace", danger: true, body: h("p", null, "The avatar in the editor takes its place on this computer.") })) await attempt(async () => { const n = await shoot(e, j.name); n.date = j.date; await change((l) => { const i = at(l, j); if (i < 0) return null; l[i] = n; return l; }); }, `"${j.name}" is replaced.`); })() },
          "line", { label: "Delete", danger: true, onPress: () => void (async () => { if (await confirm({ title: `Delete "${j.name}"?`, confirm: "Delete", danger: true, body: h("p", null, "It is only on this computer, so it can't be brought back.") })) await attempt(() => change((l) => { const i = at(l, j); if (i < 0) return null; l.splice(i, 1); return l; }), `"${j.name}" is deleted.`); })() },
        ] });
      })));
    } catch (x) { if (!ctx.signal.aborted) box.replaceChildren(failed("The stored avatars could not be loaded.", x, () => void draw())); }
  }
  const heard = (c: Record<string, unknown>, area: string) => { if (area === "local" && KEY in c) void draw(); };
  chrome.storage.onChanged.addListener(heard); ctx.undo(() => chrome.storage.onChanged.removeListener(heard));
  void draw();
  return h("div", { class: "form", style: { maxWidth: "none" } }, h("div", { class: "actions" }, add.el, out.el, into.el, pick), box);
};
