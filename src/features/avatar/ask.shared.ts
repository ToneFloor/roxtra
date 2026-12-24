// Every change to the avatar that needs a yes: show what would change, ask, send, say what happened. Used by all tools of this area.
import { h } from "../../core";
import { ALWAYS, change, preview, viewer, type Edit, type Look, type Outcome, type Preview } from "./api/avatar.shared";
import type { Life } from "./net";
import type { WearOutcome } from "./public";
import { confirm } from "../../ui/window.shared";

export type Answer = { state: WearOutcome; /** One sentence for the user. */ text: string; look: Look | null; /** Nothing was asked or sent: it is worn already. */ same?: true };
export type Ask = { title: string; confirm: string; edit: Edit; /** Above the list of changes. */ note?: string | HTMLElement; label?: string; danger?: boolean };
const MAX_ASKS = 3;
const body = (p: Preview, note?: string | HTMLElement, first?: string) => h("div", null, first ? h("p", null, first) : null, note ? h("div", null, note) : null,
  h("p", null, "This changes your Roblox avatar:"), h("ul", null, p.lines.map((l) => h("li", null, l))));

/** Call it from a kit control: those answer only to a real press. The yes is a second one, in confirm(). */
export async function askAndWear(life: Life, o: Ask): Promise<Answer> {
  const me = viewer();
  if (!me) return { state: "refused", text: "Log in to Roblox first.", look: null };
  let p = await preview(life, o.edit), again = "";
  if (life.signal.aborted) return { state: "cancelled", text: "", look: null }; // left before there was a question
  for (let i = 0; i < MAX_ASKS; i++) {
    if ("error" in p) return { state: "refused", text: p.error, look: null };
    if (p.diff.noop) return { state: "done", text: "You already wear this.", look: p.cur, same: true };
    if (!await confirm({ title: o.title, body: body(p, o.note, again), confirm: o.confirm, ...(o.danger ? { danger: true } : {}) })) return { state: "cancelled", text: "", look: p.cur };
    const r = await change(ALWAYS, me, o.edit, { shown: p, ...(o.label ? { label: o.label } : {}) }).catch(failedTurn); // the yes counts, also when what it was asked in is closed right after it
    if (r.state !== "changed") return finish(me, r);
    p = r.preview; again = "Your avatar changed somewhere else in the meantime. Look again:";
  }
  return { state: "refused", text: "Your avatar keeps changing somewhere else. Nothing was sent. Try again in a moment.", look: null };
}
/** How to show it. "Cancelled" with a text: it was on for a moment, and was taken back. */
export const toneOf = (r: Answer): "good" | "bad" | undefined => r.state === "done" ? "good" : r.state === "cancelled" ? undefined : "bad";
/** A change that is plain from the button itself (one item on or off, one step up): no question. */
export async function wearNow(life: Life, edit: Edit, label?: string): Promise<Answer> {
  const me = viewer();
  if (!me) return { state: "refused", text: "Log in to Roblox first.", look: null };
  return finish(me, await change(life, me, edit, label ? { label } : {}).catch(failedTurn));
}
/** The lock was busy: nothing was sent. */
const failedTurn = (e: unknown): Outcome => ({ state: "refused", why: e instanceof Error ? e.message : "Nothing was sent. Try again." });

async function finish(me: number, r: Outcome): Promise<Answer> {
  if (r.state === "done") return { state: "done", text: "Your avatar is changed.", look: r.look };
  if (r.state === "unknown") return { state: "unknown", text: r.why, look: r.look };
  if (r.state !== "partly") return { state: "refused", text: r.state === "refused" ? r.why : "", look: null };
  // half of it went through: one offer to go back, never by itself. Also when the pane is gone
  const { before } = r, part = r.unseen ? r.why : `Only part of it worked. ${r.why}`, back = await preview(ALWAYS, () => before);
  if ("error" in back) return { state: "refused", text: part, look: r.look };
  if (back.diff.noop) return { state: "refused", text: r.why, look: r.look };
  const yes = await confirm({ title: r.unseen ? "Maybe only part of it worked" : "Only part of it worked", confirm: "Go back", cancel: "Leave it",
    body: h("div", null, h("p", null, r.why), h("p", null, "Go back to what you wore before?"), h("ul", null, back.lines.map((l) => h("li", null, l)))) });
  if (!yes) return { state: "refused", text: part, look: r.look };
  const b = await change(ALWAYS, me, () => before, { shown: back }).catch(failedTurn);
  if (b.state === "partly" && b.unseen) return { state: "unknown", text: "Going back may have worked: Roblox did not answer the last request. Look at your avatar before you try again.", look: null }; // its own "all of it" would read as the new look
  return b.state === "done" ? { state: "cancelled", text: "You wear what you wore before.", look: b.look } : { state: b.state === "unknown" ? "unknown" : "refused", text: b.state === "unknown" ? b.why : `${r.unseen ? "Going back did not work." : "Only part of it worked, and going back did not."} ${"why" in b ? b.why : "Your avatar changed somewhere else, so nothing more was sent."}`, look: "look" in b ? b.look : null };
}
