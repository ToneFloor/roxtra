// A private server link was opened: the page-start script took its code out of the address and kept it. This only looks whether one waits.
import type { Feature, Start } from "../../../core";
import { want } from "../door.shared";

export const feature: Feature = { on: "games.psConfirm", pages: ["game"], when: "dom" };
export const start: Start = (ctx) => {
  let full: string | null = null;
  try { full = sessionStorage.getItem("rx.psInvite"); sessionStorage.removeItem("rx.psInvite"); } catch { return; }
  if (full) void want<(link: string) => void>("invite").then((ask) => { if (!ctx.signal.aborted && full) ask(full); }, () => { if (full) history.replaceState(history.state, "", full); }); // could not ask: put the link back and start nothing
};
