// Roblox's Requests tab: when each request was sent, and a panel to sort and filter them. Nothing is asked before that tab is open. Reads only.
import type { Feature, Start } from "../../../core";
import { onRequests, ownPage } from "./cards";

export const feature: Feature = { on: "friends.tools", pages: ["friends"], when: "idle" };

export const start: Start = (ctx) => {
  let on = false;
  const look = () => { if (on || !ownPage() || !onRequests()) return; on = true; import("./requests-tab").then((m) => m.showRequests(ctx)).then((ok) => { on = ok; }, () => { on = false; }); };
  ctx.url(look); look();
};
