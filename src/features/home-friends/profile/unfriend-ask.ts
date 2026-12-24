// CHANGES THE ACCOUNT: the question before Unfriend on a profile. After a real Yes the unfriend is sent for the id in the question.
// Roblox's own button is never pressed for you: its page swaps profiles without a reload, so that button may still belong to somebody else.
import { h, hides, type Ctx } from "../../../core";
import { toast } from "../../../ui/toast.shared";
import { confirm } from "../../../ui/window.shared";
import { must, NotDone } from "../data/outcome";
import { forget } from "../data/store.shared";
import { unfriend } from "../friends/unfriend";
import { nameOf, target } from "./header";

/** They never show up as "no longer your friend": that was you. If Roblox did not remove them after all, the next visit lists them as a friend again. */
export const removed = (me: number, user: number): Promise<unknown> => forget(me, [user]).catch(() => {});

/** `ui` is there for the unit test. */
export async function ask(ctx: Pick<Ctx, "signal">, me: number, user: number, ui = { confirm, toast }): Promise<void> {
  const name = await nameOf(ctx, user);
  if (ctx.signal.aborted) return;
  const yes = await ui.confirm({ title: "Unfriend?", confirm: "Unfriend", danger: true, signal: ctx.signal, body: h("p", null, "You will no longer be friends with ", h("b", null, name), ". To be friends again, you would have to send a new friend request.") });
  if (!yes || ctx.signal.aborted) return;
  if (target() !== user) return void ui.toast({ text: "Another page is open now. Nothing was changed.", kind: "bad", ms: 0 });
  const who = hides("friends") ? "" : ` ${name}`, reload = () => ctx.signal.aborted ? {} : { action: { label: "Reload the page", onPress: () => location.reload() } }; // another profile may be open when the answer comes
  const busy = ui.toast({ text: `Unfriending${who}…`, ms: 0 });
  try {
    must(await unfriend(ctx, me, user)); // checks first that `me` is still signed in
    await removed(me, user);
    ui.toast({ text: `Unfriended${who}.${ctx.signal.aborted ? "" : " Roblox's buttons show it after a reload."}`, kind: "good", ms: 0, ...reload() });
  } catch (e) {
    const unclear = e instanceof NotDone && e.unclear;
    if (unclear) await removed(me, user);
    ui.toast({ text: unclear ? `Unfriending${who} may have worked, Roblox did not answer. ${ctx.signal.aborted ? "Open their profile" : "Reload the page"} to see.` : `Not unfriended${who && `:${who}`}. ${e instanceof NotDone ? e.message : "Couldn't reach Roblox. Nothing was changed."}`, kind: "bad", ms: 0, ...(unclear ? reload() : {}) });
  } finally { busy.close(); }
}
