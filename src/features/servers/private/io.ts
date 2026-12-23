// The connections of change.ts on a page.
import { h, hides, type Ctx } from "../../../core";
import { alone as only } from "../../../core/alone";
import { read, write } from "../../../core/net";
import { mask } from "../../../ui";
import type { ButtonState, Handle } from "../../../ui/api";
import { copy, toast } from "../../../ui/toast.shared";
import { confirm } from "../../../ui/window.shared";
import { payments } from "../../catalog-buying/public";
import { changeServer, WHY, type IO, type Result } from "./change";
import { safeInviteLink } from "./details";
import { normalizePs, psUrl, type Change, type Ps } from "./model";

/** One renewal of a server at a time, over all tabs. With the lock taken away the payment record still refuses a second one. */
export const alone = <T>(id: number, run: () => Promise<T>): Promise<T | null> => only(`renew@${id}`, run);

/** `now`: reads the server again, when the page can do more with the answer than the overview's strict reader.
 *  When the page was left after the user's yes, this says what became of the change: the caller's own place for it is gone. */
export async function change(ctx: Ctx, setting: "servers.privateManage" | "servers.psRegen" | "servers.psQuick" | "servers.psAutoFriends", seen: Ps, c: Change, as: number, now?: () => Promise<Ps | null>): Promise<Result> {
  let yes = false;
  const io: IO = {
    read: (id) => now ? now() : read(ctx, psUrl(id), { parse: normalizePs, fresh: true, private: true, retry: false }),
    confirm: async (d) => yes = await confirm({ signal: ctx.signal, title: c.kind === "remove" && hides("friends") ? "Remove this player?" : d.title, confirm: d.confirm, danger: d.danger, body: h("div", { style: { display: "grid", gap: "8px" } }, d.lines.map((l, i) => {
      const el = h("div", { class: i && i === d.lines.length - 1 ? "muted small" : null, style: { overflowWrap: "anywhere" } }, l);
      return !i || c.kind === "name" ? mask(el, "servers") : c.kind === "remove" ? mask(el, "friends") : el; // never the lines about money
    })) }),
    write: (r, who) => write(ctx, r.url, { as: who, method: r.method, body: r.body }),
    gate: () => payments(ctx), alone,
    allowed: () => !ctx.signal.aborted && ctx.get(setting) === true,
  };
  const r = await changeServer(io, seen, c, as), { name, id } = r.server ?? seen;
  if (yes && ctx.signal.aborted) toast({ text: r.text || WHY.cancelled, body: ["Private server ", mask(h("b", null, name.trim() || id), "servers")], kind: r.state === "done" ? "good" : "bad", ms: 0 });
  return r;
}

let newest = 0;
/** Copies the invite link of a server that was read after the press: one from before may be dead. Of two presses the later one counts. `now` null: it can't be read. */
export async function copyInvite(ctx: Ctx, now: Promise<{ link: string } | null>, from?: Handle<ButtonState>): Promise<void> {
  const mine = ++newest, server = await now.catch(() => null), link = server && safeInviteLink(server.link);
  if (ctx.signal.aborted || mine !== newest) return;
  if (link) await copy(link, from); else toast({ text: server ? "No invite link yet" : "Couldn't read the invite link", kind: "bad" });
}
