// A private note about another player: how it is kept, and the text on the page that turns into a box when you press it. It never leaves this browser.
import { h } from "../../core";
import { watchFor } from "../../core/store";
import { cleanNote, MAX_NOTE, parseNotes, withNote, type Notes } from "./aboutParse";
import { enter, real } from "./page.shared";
import { obj } from "./parse.shared";
import { changeMine, readMine } from "./public";

const KEY = "roxtra.profile.notes";

export const readNote = async (me: number, uid: number): Promise<string> => parseNotes(await readMine(me, KEY))[uid] ?? "";
export async function saveNote(me: number, uid: number, note: string): Promise<void> {
  const saved = await changeMine(me, KEY, (now) => {
    if (now != null && !obj(now)) throw new Error("The stored notes can't be read"); // never write over them
    return withNote((obj(now) ?? {}) as Notes, uid, note); // everybody else's stay exactly as stored
  });
  if (!saved) throw new Error("Not signed in");
}

// ── texts that could not be saved when their box went. They live as long as the page, also when the feature goes off and on ──
/** `over`: the stored note it was typed over. `offer`: something newer was there since, so it never goes into the box by itself again. */
export type Kept = { readonly me: number; readonly uid: number; readonly typed: string; readonly over: string; offer: boolean };
let kept: Kept[] = [];
const watched = new Set<number>();

/** `typed` "": the note was to be removed. */
export function keep(me: number, uid: number, typed: string, over: string): void {
  if (!kept.some((k) => k.me === me && k.uid === uid && k.typed === typed)) kept.push({ me, uid, typed, over, offer: false });
  if (watched.has(me)) return;
  watched.add(me);
  // another tab can store a newer note and put the old one back before About opens here again
  watchFor(me, [KEY], ({ [KEY]: now }) => {
    if (now != null && !obj(now)) return;
    const notes = parseNotes(now);
    for (const k of kept) if (k.me === me && (notes[k.uid] ?? "") !== k.over) k.offer = true;
  });
}
/** What to do with them now that `now` is stored. `draft`: the only one, and nothing changed: the box opens with it and has it from here on. */
export function keptFor(me: number, uid: number, now: string): { draft?: string; offers: Kept[] } {
  const all = kept.filter((k) => k.me === me && k.uid === uid), one = all[0];
  if (all.length === 1 && one?.typed && !one.offer && one.over === now) { drop(one); return { draft: one.typed, offers: [] }; }
  for (const k of all) k.offer = true;
  return { offers: all.filter((k) => k.typed !== now) };
}
export const drop = (it: Kept): void => { kept = kept.filter((k) => k !== it); };

const HINT = "Saves when you leave the box or press Ctrl+Enter. Esc brings the old text back.", FAILED = "Not saved. Your text is still here: try again.";
/** `first`: the note now. `save` rejects when it is not stored. `draft`: a text that could not be saved before; the box opens with it. `offers`: such
 *  texts that only stand beside the note, each with its button; `taken` when it was pressed. `flush` saves what is being typed. */
export function noteBox(first: string, save: (note: string) => Promise<void>, draft?: string, offers: readonly Kept[] = [], taken?: (it: Kept) => void): { el: HTMLElement; flush(): void } {
  let note = first, area: HTMLTextAreaElement | null = null, busy = false;
  const text = h("button", { type: "button", class: "rx-note", title: "Only on this computer. Press to change it." });
  const hint = h("p", { class: "rx-hint", role: "status" }), el = h("div", null, text, hint);

  const close = (said: string) => {
    const focused = area?.matches(":focus");
    text.textContent = note || "Write something about this player";
    text.classList.toggle("rx-empty", !note);
    hint.textContent = said;
    const old = area; area = null; // first: taking it out of the page makes it lose the focus, which would save
    old?.replaceWith(text);
    if (focused) text.focus({ preventScroll: true });
  };
  const open = (words: string, said: string) => {
    const box = area = h("textarea", { rows: "3", maxlength: MAX_NOTE, "aria-label": "Your note about this player" });
    box.value = words;
    box.addEventListener("blur", () => void done());
    box.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void done(); } });
    // Roblox's dialog listens for Escape on the document, before the box would get it
    const escape = (e: KeyboardEvent) => {
      if (area !== box || !box.isConnected) return removeEventListener("keydown", escape, true);
      if (e.key !== "Escape" || e.isComposing || !e.composedPath().includes(box)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (!busy) close("");
    };
    addEventListener("keydown", escape, true);
    hint.textContent = said;
    text.replaceWith(box);
    return box;
  };
  async function done(): Promise<void> {
    if (!area || busy) return;
    const box = area, typed = cleanNote(box.value);
    if (typed === note) return close("");
    busy = true; box.readOnly = true;
    try { await save(typed); note = typed; close(typed ? "Saved" : "Note removed"); }
    catch { box.readOnly = false; hint.textContent = typed ? FAILED : "The note is not removed. Try again."; }
    finally { busy = false; }
  }

  text.addEventListener("click", (e) => {
    if (!real(e)) return;
    open(note, HINT);
    area?.focus(); area?.setSelectionRange(note.length, note.length);
    if (area) void enter(area, { from: "fade" });
  });
  for (const it of offers) {
    const use = h("button", { type: "button" }, it.typed ? "Use this text" : "Remove the note");
    const line = h("p", { class: "rx-hint rx-kept" }, it.typed ? `This wasn't saved: “${it.typed}” ` : "You wanted to remove this note, but that wasn't saved. ", use);
    use.addEventListener("click", (e) => {
      if (!real(e) || area) return; // what is being typed now comes first
      taken?.(it); line.remove();
      open(it.typed, HINT).focus();
      if (!it.typed) void done();
    });
    el.append(line);
  }
  if (draft === undefined) close(""); else open(draft, FAILED);
  return { el, flush: () => void done() };
}
