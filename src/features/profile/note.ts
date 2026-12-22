// The private note in About: text that turns into a text box. It stays in this browser. Adapted from RoValra (GPL-3.0) profileNotes.js. Modified for Roxtra.
import { h } from "../../core";
import { enter, real } from "./page.shared";
import { cleanNote, parseNotes, withNote, type Notes } from "./aboutParse";
import { obj } from "./parse.shared";
import { changeMine, readMine } from "./public";

const KEY = "roxtra.profile.notes";
export const readNote = async (me: number, uid: number): Promise<string> => parseNotes(await readMine(me, KEY))[uid] ?? "";
/** Changes this one note, in what is stored at that moment. Something we can't read is left alone. */
export async function saveNote(me: number, uid: number, note: string): Promise<void> {
  const ok = await changeMine(me, KEY, (now) => {
    if (now !== undefined && !obj(now)) throw new Error("notes can't be read");
    return withNote((now ?? {}) as Notes, uid, note);
  });
  if (!ok) throw new Error("not logged in");
}

/** `save` rejects when the note is not stored: the box stays open with the text in it. */
export function noteBox(first: string, save: (note: string) => Promise<void>): { el: HTMLElement; flush(): void } {
  let saved = first, box: HTMLTextAreaElement | null = null, busy = false;
  const hint = h("div", { class: "rx-hint", role: "status" }), el = h("div");
  const show = (tell = "") => {
    box = null; hint.textContent = tell;
    const b = h("button", { type: "button", class: `rx-note${saved ? "" : " rx-empty"}`, title: "Private note, only stored in this browser. Click to edit." }, saved || "Add a private note (only you can see it)");
    b.addEventListener("click", (e) => { if (real(e)) edit(); });
    el.replaceChildren(b, hint); void enter(b, { from: "fade" });
  };
  const done = async () => {
    if (!box || busy) return;
    const next = cleanNote(box.value);
    if (next === saved) return show();
    busy = true;
    try { await save(next); saved = next; show(next ? "Saved" : "Note removed"); } catch { hint.textContent = "Not saved. Your text is still here: try again."; }
    busy = false;
  };
  const edit = () => {
    const t = box = h("textarea", { maxlength: 256, rows: 2, "aria-label": "Private note about this user" });
    t.value = saved;
    t.addEventListener("blur", () => void done());
    t.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); show(); el.querySelector("button")?.focus(); } // Escape leaves the box, not the dialog
      else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void done(); }
    });
    hint.textContent = "Ctrl+Enter or click away to save, Esc to cancel. Private: stays in this browser.";
    el.replaceChildren(t, hint); void enter(t, { from: "fade" });
    t.focus(); t.setSelectionRange(t.value.length, t.value.length);
  };
  show();
  return { el, flush: () => void done() };
}
