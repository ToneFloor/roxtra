// "Notify me" on an event: Roblox notes that you are going. Asks first, sends once.
import type { Ctx } from "../../core";
import { h } from "../../core";
import { viewer, write } from "../../core/net";
import { button } from "../../ui";
import { toast } from "../../ui/toast.shared";
import { confirm } from "../../ui/window.shared";
import { EVENTS } from "./eventlist.shared";
import type { GameEvent } from "./logic/events";

export function notifyButton(ctx: Ctx, e: GameEvent, changed: (by: 1 | -1) => void): HTMLElement {
  const label = () => (e.going ? "Stop notifying" : "Notify me"), b = button({ label: label(), size: "s", onPress: () => void press() });
  async function press(): Promise<void> {
    const as = viewer(), want = !e.going;
    if (as === null) return;
    b.set({ busy: true });
    try {
      if (!await confirm({ title: want ? "Get notified about this event?" : "Stop notifications for this event?", confirm: want ? "Notify me" : "Stop notifying",
        body: h("div", null, h("p", null, h("b", null, e.title)), h("p", null, want ? "Roblox counts you as going and tells you when it starts." : "Roblox no longer counts you as going.")) })) return;
      const r = await write(ctx, `${EVENTS}/v1/virtual-events/${e.id}/rsvps`, { as, body: { rsvpStatus: want ? "going" : "notGoing" } });
      if (r.state === "done") { e.going = want; b.set({ label: label() }); changed(want ? 1 : -1); toast({ text: want ? "Roblox will notify you" : "You won't be notified", kind: "good" }); }
      else if (r.state === "unknown") { b.set({ disabled: true }); toast({ text: "Roblox didn't answer, so it may have worked. Reload the page to see.", ms: 0 }); }
      else if (r.why !== "cancelled") toast({ text: r.why === "account" ? "You switched accounts. Nothing was changed." : r.why === "rate" ? "Roblox is rate limiting this. Try again in a minute." : "Roblox refused. Nothing was changed.", kind: "bad" });
    } finally { b.set({ busy: false }); }
  }
  return b.el;
}
