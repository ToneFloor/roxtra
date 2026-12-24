// The question before a private server link starts Roblox. Nothing is asked for or started before Join.
import type { Ctx } from "../../../core";
import { button, h, oops } from "../../../ui";
import { openDialog } from "../../../ui/window.shared";
import { join } from "../../servers/public";
import { inviteFor } from "./link";

/** The game's name as the page says it, "" when it doesn't. */
function gameName(): string {
  const heading = document.querySelector(".game-title-container h1")?.textContent?.trim();
  if (heading) return heading;
  const tab = document.title.split(" - ");
  if (tab.at(-1) === "Roblox") tab.pop();
  return tab.join(" - ").trim();
}

export function ask(ctx: Ctx, full: string): void {
  const invite = inviteFor(full, location);
  if (!invite) return;
  const { code, placeId, href } = invite, name = gameName();
  let pressed = false;
  const start = (press: MouseEvent) => {
    if (pressed || ctx.signal.aborted) return;
    pressed = true;
    win.close();
    join({ kind: "private", placeId, linkCode: code }, { press, notice: { kind: "server", title: name, names: [] }, fallback: () => {
      try { sessionStorage.setItem("rx.psAllow", code); } catch { /* blocked: then hold.early.ts holds nothing either */ }
      location.replace(href);
    } }).catch((e: unknown) => { oops(e); return "none" as const; }).then((r) => {
      if (r === "none" && !ctx.signal.aborted) history.replaceState(history.state, "", href); // nothing started: the invite is not lost, a reload asks again
    });
  };
  const cancel = button({ label: "Cancel", onPress: () => win.close() }).el;
  cancel.setAttribute("data-rx-first", "");
  const win = openDialog({
    title: "Play in this private server?", size: "s", closed: true, signal: ctx.signal,
    body: h("p", null, "You opened an invite link to a private server of ", name ? h("b", null, name) : "this game", ". Roblox starts only after you press Join."),
    actions: [cancel, button({ label: "Join", kind: "primary", onPress: start }).el],
  });
}
