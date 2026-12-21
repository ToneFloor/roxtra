// The question before Roblox's own Unfriend. After a real Yes, Roblox's button is pressed once: ROXTRA sends no request of its own here.
import { h, type Ctx } from "../../../core";
import { mask } from "../../../ui";
import { toast } from "../../../ui/toast.shared";
import { confirm } from "../../../ui/window.shared";
import { forget } from "../data/store.shared";
import { labelOf, nameOf, sameAccount, target } from "./header";
import { isUnfriendLabel } from "./labels";

/** They never show up as "no longer your friend": that was you. If Roblox did not remove them after all, the next visit lists them as a friend again. */
export const removed = (me: number, user: number): Promise<unknown> => forget(me, [user]).catch(() => {});

export async function ask(ctx: Ctx, el: HTMLElement, me: number, user: number): Promise<void> {
  const name = await nameOf(ctx, user);
  if (ctx.signal.aborted) return;
  const yes = await confirm({ title: "Unfriend?", confirm: "Unfriend", danger: true, body: h("p", null, "You will no longer be friends with ", mask(h("b", null, name), "friends"), ". To be friends again, you would have to send a new friend request.") });
  if (!yes || ctx.signal.aborted) return;
  if (!await sameAccount(ctx, me) || target() !== user) return void toast({ text: "Another account or page is open now. Nothing was changed.", kind: "bad", ms: 0 });
  if (!el.isConnected || !isUnfriendLabel(labelOf(el))) return void toast({ text: "Roblox closed its menu. Open it and press Unfriend again.", kind: "bad", ms: 0 });
  el.click(); // not a user's click, so the guard lets it through
  await removed(me, user);
}
