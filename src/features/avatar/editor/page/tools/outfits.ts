// Your outfits at Roblox: save, rename, replace, delete. Replace and delete ask first, with the name and contents read fresh.
import { h } from "../../../../../core";
import { many } from "../../../../../core/format";
import { forgetPictures } from "../../../../../core/lookups";
import { button } from "../../../../../ui";
import { textField } from "../../../../../ui/forms.shared";
import { confirm, openDialog } from "../../../../../ui/window.shared";
import { describeDiff, diffLooks, send, whole, type Step } from "../../../api/avatar.shared";
import { checkOutfitName } from "../../../look/steps";
import { deleteOutfitStep, NAME_MAX, newOutfitStep, renameOutfitStep, updateOutfitStep } from "../../steps";
import { outfitDoc } from "../add";
import type { Editor } from "../app";
import { alike, changedParts } from "../state";
import { COVERED, sawIt, watchBar } from "../visible";

const UNSURE = "Roblox did not answer, so it may have worked. Look at your outfits before you try again.";
type Sent = Awaited<ReturnType<typeof send>>;
function tell(e: Editor, r: Sent, good: string, after: () => void): boolean {
  e.say(r.state === "done" ? good : r.state === "unknown" ? UNSURE : r.why, r.state === "done" ? "good" : "bad");
  if (r.state !== "refused") { forgetPictures("users/outfits"); e.host({ rxEditor: "saved" }); after(); } // Roblox's own list and our pictures are old now
  return r.state !== "refused";
}
const go = async (e: Editor, build: () => Promise<Step | { error: string }>, good: string, after: () => void): Promise<boolean> => tell(e, await send(e.ctx, e.me, build), good, after);
/** Asks for a name. The window stays open until it worked. */
export function askName(title: string, label: string, first: string, max: number, note: string | null, run: (name: string) => Promise<boolean>, check: (name: string) => string | null = (n) => n.trim() ? null : "Type a name"): void {
  let busy = false;
  const stop = new AbortController(), opened = performance.now(), submit = async () => {
    const name = field.input.value.trim(), wrong = check(name);
    if (wrong) field.set({ error: wrong });
    if (wrong || busy) return;
    busy = true; ok.set({ busy: true });
    try {
      await new Promise((r) => setTimeout(r, opened + 1200 - performance.now())); // Enter right away: the window is still sliding in, not covered
      const seen = await sawIt(box);
      if (stop.signal.aborted) return; // closed meanwhile: that was a no
      field.set({ error: seen ? null : COVERED }); // not before that: a line that goes away moves the window, and one that moved was not seen
      if (seen && await run(name)) win.close();
    } finally { busy = false; ok.set({ busy: false }); }
  };
  const field = textField({ label: "Name", value: first, maxLength: max, onSubmit: () => void submit() }), ok = button({ label, kind: "primary", onPress: () => void submit() });
  const win = openDialog({ title, size: "s", closed: true, body: h("div", null, note ? h("p", null, note) : null, field.el), actions: [button({ label: "Cancel", onPress: () => win.close() }).el, ok.el], onClose: () => stop.abort() });
  const box = watchBar(win.el.querySelector<HTMLElement>(".k-wn")!, stop.signal);
  field.input.focus(); field.input.select();
}
export function create(e: Editor, after: () => void): void {
  const wrong = e.issues()[0];
  if (!e.loaded()) return;
  if (wrong) return e.say(wrong.text, "bad");
  askName("Save as outfit", "Save", "Untitled Avatar", NAME_MAX, e.store.doc.bg === undefined ? "Roblox did not say which background you use, so the outfit has none." : null, (name) => go(e, async () => { const { look, bg } = e.store.doc, [no] = e.issues(); return no ? { error: no.text } : newOutfitStep(name, look, bg?.id ?? 0); }, `"${name}" is saved`, after), checkOutfitName); // what is on now: a set may have come while the name was typed
}
export function rename(e: Editor, id: number, now: string, after: () => void): void {
  askName("Rename this outfit", "Rename", now, NAME_MAX, null, (name) => go(e, async () => { const o = await outfitDoc(e.ctx, id, true); return renameOutfitStep(id, name, o.look, bgId(o.bg)); }, `It is called "${name}" now`, after), checkOutfitName);
}
/** null: not known. 0: none. */
const bgId = (bg: { id: number } | null | undefined): number | null => bg === undefined ? null : bg?.id ?? 0;
const lines = (l: readonly string[]) => h("ul", { class: "lines" }, l.map((x) => h("li", null, x)));
type Outfit = Awaited<ReturnType<typeof outfitDoc>>;
const CHANGED = "It was changed somewhere else just now, so nothing was sent. Look again:";
/** Asks, and right before the request reads the whole outfit again: name, items, body and background. Is it not what the user said yes to, it asks again. */
async function agreed(e: Editor, id: number, ask: (o: Outfit, again: boolean) => Promise<boolean>, step: (o: Outfit) => Step, good: (o: Outfit) => string, after: () => void): Promise<void> {
  let o = await outfitDoc(e.ctx, id, true);
  for (let again = false; await ask(o, again); again = true) {
    let other: Outfit | null = null;
    const r = await send(e.ctx, e.me, async () => { const now = await outfitDoc(e.ctx, id, true); if (now.name === o.name && alike(now, o)) return step(now); other = now; return { error: CHANGED }; });
    if (!other) return void tell(e, r, good(o), after);
    o = other;
  }
}
export async function replace(e: Editor, id: number, after: () => void): Promise<void> {
  let d = e.store.doc;
  if (!e.loaded()) return;
  try {
    await agreed(e, id, async (o, again) => {
      const wrong = e.issues()[0]; d = e.store.doc; // of now: what the question shows is what is sent
      if (wrong) { e.say(wrong.text, "bad"); return false; }
      const parts = changedParts(o, d), diff = diffLooks(o.look, whole(d.look));
      if (!parts.length) { e.say(`"${o.name}" already is this avatar`, "good"); return false; }
      return confirm({ title: `Replace "${o.name}"?`, confirm: "Replace", danger: true, body: h("div", null, again ? h("p", null, CHANGED) : null, h("p", null, "The avatar in the editor takes its place. What was in this outfit is gone."),
        lines([...(diff.noop ? [] : describeDiff(diff, { add: "New in it", remove: "Gone from it" })), ...(parts.includes("UpdateBackground") ? [`Background: ${d.bg?.name ?? "none"}${o.bg === undefined ? " (Roblox did not say which one it has now)" : ` instead of ${o.bg?.name ?? "none"}`}`] : [])])) });
    }, (o) => updateOutfitStep(id, o.name, d.look, bgId(d.bg)), (o) => `"${o.name}" is replaced`, after);
  } catch (x) { e.oops("The outfit couldn't be read, so nothing was changed.", x); }
}
export async function remove(e: Editor, id: number, after: () => void): Promise<void> {
  try {
    await agreed(e, id, (o, again) => confirm({ title: `Delete "${o.name}"?`, confirm: "Delete", danger: true, body: h("div", null, again ? h("p", null, CHANGED) : null, again ? lines(o.look.assets.map((a) => a.name)) : null,
      h("p", null, `This outfit with ${many(o.look.assets.length, "item")} is gone for good. You keep the items.${o.bg === undefined ? " Roblox did not say which background it has." : ""}`)) }), () => deleteOutfitStep(id), (o) => `"${o.name}" is deleted`, after);
  } catch (x) { e.oops("The outfit couldn't be read, so nothing was deleted.", x); }
}
