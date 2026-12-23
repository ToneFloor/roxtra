// Opens the creator dashboard on /my/account: from the gear menu in place, from the page event, or from ?roxtra=creator. Until then it asks nothing.
import type { Feature, Start } from "../../core";
import { onGear } from "../accounts/public";
import { CREATOR_EVENT } from "./event";

export const feature: Feature = { on: "creator.enabled", pages: ["account"], when: "dom" };
export const start: Start = (ctx) => {
  const open = () => { void import("./dashboard").then((m) => { if (!ctx.signal.aborted) m.show(ctx); }).catch(async () => { (await import("../../ui/toast.shared")).toast({ text: "Couldn't open this. Try again.", kind: "bad" }); }).catch(() => {}); }; // the kit comes only then: this page starts without it
  ctx.undo(onGear("creator", open));
  for (const at of [window, document]) ctx.on(at, CREATOR_EVENT, (e) => { e.preventDefault(); open(); }); // read-only, so a page script may ask for it too
  const url = new URL(location.href);
  if (url.searchParams.get("roxtra") !== "creator") return;
  url.searchParams.delete("roxtra"); // a reload must not open it again
  history.replaceState(history.state, "", url);
  open();
};
