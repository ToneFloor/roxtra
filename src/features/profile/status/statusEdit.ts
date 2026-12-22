// CHANGES THE ACCOUNT: writes the "s:" line of your own About text. The text is read right before the question, shown whole, read again after the yes,
// and written only if nobody changed it meanwhile. An About text that can't be read is never written.
import { h, type Ctx } from "../../../core";
import { alone } from "../../../core/alone";
import { read, write, type Life } from "../../../core/net";
import { button } from "../../../ui";
import { textField } from "../../../ui/forms.shared";
import { toast } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { obj } from "../parse.shared";
import { ABOUT_MAX, STATUS_MAX, statusFrom, withStatus } from "../statusText";

const URL = "https://users.roblox.com/v1/description"; // the signed-in account's own, not the public copy that may be older
/** The About text as Roblox has it now. Throws when the answer has none. */
export const parseAbout = (v: unknown): string => { const t = obj(v)?.["description"]; if (typeof t !== "string") throw new Error("no About text"); return t; };
const about = (life: Life) => read(life, URL, { fresh: true, private: true, retry: false, parse: parseAbout });

export type Saved = { ok: true; status: string } | { ok: false; text: string };
/** One change from question to answer. `ask` shows the whole new text. null: the user said no. */
export async function saveStatus(life: Life, me: number, wanted: string, ask: (next: string) => Promise<boolean>): Promise<Saved | null> {
  const no = (text: string): Saved => ({ ok: false, text });
  const old = await about(life).catch(() => null);
  if (old === null) return no("Your About text can't be read right now. Nothing was changed.");
  const next = withStatus(old, wanted);
  if (next === null) return no(`Your About text would get longer than the ${ABOUT_MAX} letters Roblox allows. Nothing was changed.`);
  if (next === old) return { ok: true, status: statusFrom(old) };
  if (!await ask(next) || life.signal.aborted) return null;
  const end = await alone(`account@${me}`, async (): Promise<Saved> => {
    // Roblox has no compare-and-save: an edit made elsewhere between this read and the write is lost
    if (await about(life).catch(() => null) !== old) return no("Your About text changed meanwhile, or can't be read. Nothing was changed. Try again.");
    const o = await write(life, URL, { as: me, body: { description: next } });
    if (o.state === "unknown") return no("Roblox did not answer, so this may have worked. Reload the page to see.");
    if (o.state === "refused") return no(o.why === "account" ? "Another account is logged in now. Nothing was changed." : o.why === "rate" ? "Roblox asks you to wait a moment. Nothing was changed." : "Roblox refused the text. Nothing was changed.");
    return { ok: true, status: statusFrom(await about(life).catch(() => next)) }; // Roblox may have put # over words
  });
  return end ?? no("Another change to your account is still running. Nothing was changed. Try again when it is done.");
}

export function editStatus(ctx: Ctx, me: number, onSaved: (status: string) => void): void {
  let busy = false;
  const field = textField({ label: "Status", placeholder: "What are you up to?", maxLength: STATUS_MAX, onInput: () => field.set({ error: null }), onSubmit: () => void save() });
  const go = button({ label: "Save", kind: "primary", onPress: () => void save() });
  const win = openDialog({ title: "Your status", size: "s", closed: true, body: h("div", { style: { display: "grid", gap: "8px" } }, field.el, h("p", { class: "small muted", style: { margin: "0" } }, "Everybody can read it: it is the line “s:” in your Roblox About text. Leave it empty to remove it.")), actions: [go.el] });
  const life = { signal: AbortSignal.any([ctx.signal, win.root.signal]) }, end = () => win.close();
  ctx.undo(end);
  about(life).then((t) => { if (!field.input.value) field.set({ value: statusFrom(t) }); }, () => {});
  const save = async () => {
    if (busy) return;
    busy = true; go.set({ busy });
    const r = await saveStatus(life, me, field.input.value, (next) => confirm({ title: "Change your About text?", confirm: "Save", body: [h("p", null, next ? "This is your whole new About text:" : "Your About text will be empty."),
      next && h("p", { style: { whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: "40vh", overflow: "auto" } }, next)] }));
    busy = false;
    if (life.signal.aborted) return;
    go.set({ busy });
    if (!r) return;
    if (!r.ok) return field.set({ error: r.text });
    onSaved(r.status); win.close();
    toast({ text: r.status ? "Status saved" : "Status removed", kind: "good" });
  };
}
