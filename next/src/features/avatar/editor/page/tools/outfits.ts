// Your outfits at Roblox: save, rename, replace, delete. Replace and delete ask first, with the name and contents read fresh.
import { h } from "../../../../../core";
import { button } from "../../../../../ui";
import { textField } from "../../../../../ui/forms.shared";
import { confirm, openDialog } from "../../../../../ui/window.shared";
import { describeDiff, diffLooks, send, type Step } from "../../../api/avatar.shared";
import { checkOutfitName } from "../../../look/steps";
import { deleteOutfitStep, NAME_MAX, newOutfitStep, renameOutfitStep, updateOutfitStep } from "../../steps";
import { outfitDoc } from "../add";
import type { Editor } from "../app";

const UNSURE = "Roblox did not answer, so it may have worked. Look at your outfits before you try again.";
async function go(e: Editor, build: () => Promise<Step | { error: string }>, good: string, after: () => void): Promise<boolean> {
  const r = await send(e.ctx, e.me, build).catch((x: unknown) => ({ state: "refused" as const, why: x instanceof Error ? x.message : "Nothing was sent. Try again." }));
  e.say(r.state === "done" ? good : r.state === "unknown" ? UNSURE : r.why, r.state === "done" ? "good" : "bad");
  if (r.state !== "refused") { e.host({ rxEditor: "saved" }); after(); } // Roblox's own list is old now
  return r.state !== "refused";
}
/** Asks for a name. The window stays open until it worked. */
export function askName(title: string, label: string, first: string, max: number, note: string | null, run: (name: string) => Promise<boolean>, check: (name: string) => string | null = (n) => n.trim() ? null : "Type a name."): void {
  let busy = false;
  const submit = async () => {
    const name = field.input.value.trim(), wrong = check(name);
    field.set({ error: wrong });
    if (wrong || busy) return;
    busy = true; ok.set({ busy: true });
    try { if (await run(name)) win.close(); } finally { busy = false; ok.set({ busy: false }); }
  };
  const field = textField({ label: "Name", value: first, maxLength: max, onSubmit: () => void submit() }), ok = button({ label, kind: "primary", onPress: () => void submit() });
  const win = openDialog({ title, size: "s", closed: true, body: h("div", null, note ? h("p", null, note) : null, field.el), actions: [button({ label: "Cancel", kind: "quiet", onPress: () => win.close() }).el, ok.el] });
  field.input.focus(); field.input.select();
}
export function create(e: Editor, after: () => void): void {
  const wrong = e.issues()[0], d = e.store.doc;
  if (!e.store.ready) return;
  if (wrong) return e.say(wrong.text, "bad");
  askName("Save as a new outfit", "Save", "Untitled Avatar", NAME_MAX, d.bg === undefined ? "Roblox did not say which background you use, so the outfit has none." : null, (name) => go(e, () => Promise.resolve(newOutfitStep(name, d.look, d.bg?.id ?? 0)), `"${name}" is saved.`, after), checkOutfitName);
}
export function rename(e: Editor, id: number, now: string, after: () => void): void {
  askName("Rename this outfit", "Rename", now, NAME_MAX, null, (name) => go(e, async () => { const o = await outfitDoc(e.ctx, id, true); return renameOutfitStep(id, name, o.look, bgId(o.bg)); }, `It is called "${name}" now.`, after), checkOutfitName);
}
/** null: not known. 0: none. */
const bgId = (bg: { id: number } | null | undefined): number | null => bg === undefined ? null : bg?.id ?? 0;
const lines = (l: readonly string[]) => h("ul", { class: "lines" }, l.map((x) => h("li", null, x)));
export async function replace(e: Editor, id: number, after: () => void): Promise<void> {
  const wrong = e.issues()[0], d = e.store.doc;
  if (!e.store.ready) return;
  if (wrong) return e.say(wrong.text, "bad");
  try {
    const old = await outfitDoc(e.ctx, id, true), diff = diffLooks(old.look, d.look), back = d.bg !== undefined && bgId(old.bg) !== bgId(d.bg);
    if (diff.noop && !back) return e.say(`"${old.name}" already is this avatar.`, "good");
    if (!await confirm({ title: `Replace "${old.name}"?`, confirm: "Replace", danger: true, body: h("div", null, h("p", null, "The avatar in the editor takes its place. What was in this outfit is gone."), lines([...describeDiff(diff, { add: "New in it", remove: "Gone from it" }), ...(back ? [`Background: ${d.bg?.name ?? "none"}`] : [])])) })) return;
    await go(e, async () => {
      const now = await outfitDoc(e.ctx, id, true);
      if (now.name !== old.name || !diffLooks(old.look, now.look).noop) return { error: "This outfit was changed somewhere else in the meantime. Nothing was sent. Try again." };
      return updateOutfitStep(id, now.name, d.look, bgId(d.bg));
    }, `"${old.name}" is replaced.`, after);
  } catch (x) { e.oops("The outfit could not be read, so nothing was changed.", x); }
}
export async function remove(e: Editor, id: number, after: () => void): Promise<void> {
  try {
    const o = await outfitDoc(e.ctx, id, true);
    if (!await confirm({ title: `Delete "${o.name}"?`, confirm: "Delete", danger: true, body: h("p", null, `This outfit with ${o.look.assets.length} ${o.look.assets.length === 1 ? "item" : "items"} is gone for good. You keep the items.`) })) return;
    await go(e, () => Promise.resolve(deleteOutfitStep(id)), `"${o.name}" is deleted.`, after);
  } catch (x) { e.oops("The outfit could not be read, so nothing was deleted.", x); }
}
