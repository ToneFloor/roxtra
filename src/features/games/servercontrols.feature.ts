// "Restart servers for updates" and "Shut down all servers" in the game's "..." menu, for people who manage it. Every rule about what may be
// sent is in logic/manage.ts, with its tests.
// Adapted from RoValra (GPL-3.0) src/content/features/games/serverControls.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { read, viewer, write } from "../../core/net";
import { real } from "../../ui";
import { toast } from "../../ui/toast.shared";
import { confirm } from "../../ui/window.shared";
import { managed } from "./game.shared";
import { canManage, parseUniverse, runServerAction, SERVER_ACTIONS, type ServerAction, type ServerDeps } from "./logic/manage";
import { placeIdFromPath } from "./logic/places";
import { parseGameName } from "./logic/stats";

const MENU = "#game-context-menu ul.dropdown-menu";
export const feature: Feature = { on: "games.serverControls", pages: ["game"], when: { appears: MENU } };

const placeId = () => placeIdFromPath(location.pathname);
const universeOf = (ctx: Ctx, place: number, fresh: boolean) => read(ctx, `https://apis.roblox.com/universes/v1/places/${place}/universe`, { fresh, retry: false, parse: parseUniverse });

export const start: Start = async (ctx) => {
  const place = placeId();
  if (place === null || viewer() === null || !await managed(ctx, await universeOf(ctx, place, false))) return;
  ctx.style("li.rx-srvctl>button{display:block;width:100%;text-align:start;border:0;background:none;color:inherit;font:inherit;cursor:pointer}");
  let unsure = false; // the last one may have happened: the next dialog says so
  const deps: ServerDeps = {
    placeId, viewer, universeOf: (p) => universeOf(ctx, p, true),
    mayManage: (u) => read(ctx, `https://develop.roblox.com/v1/universes/multiget/permissions?ids=${u}`, { private: true, fresh: true, retry: false, parse: (r) => canManage(r, u) }),
    nameOf: (u) => read(ctx, `https://games.roblox.com/v1/games?universeIds=${u}`, { fresh: true, retry: false, parse: (r) => parseGameName(r, u) }),
    ask: (action, name) => { const a = SERVER_ACTIONS[action]; return confirm({ title: a.title, body: h("div", null, h("p", null, h("b", null, name)), h("p", null, a.body), unsure ? h("p", null, h("b", null, "Roblox didn't answer last time, so that may have worked already. Check your servers first.")) : null), confirm: a.go, danger: a.danger }); },
    send: (url, body, as) => write(ctx, url, { as, body }),
  };
  let busy = false;
  const run = async (action: ServerAction) => {
    if (busy) return;
    busy = true;
    try {
      const r = await runServerAction(action, deps);
      if (r.kind === "unknown") unsure = true; else if (r.kind === "done") unsure = false;
      if (r.kind !== "cancelled") toast({ text: r.text, kind: r.kind === "done" ? "good" : r.kind === "unknown" ? "info" : "bad", ms: r.kind === "done" ? 5000 : 0 });
    } finally { busy = false; }
  };
  ctx.each<HTMLElement>(MENU, (menu) => {
    const items = (["restart", "shutdown"] as const).map((k) => h("li", { class: "rx-srvctl", "data-rx": k }, h("button", { type: "button", role: "menuitem", onclick: (e: Event) => { e.preventDefault(); if (real(e)) void run(k); } }, SERVER_ACTIONS[k].label)));
    const after = menu.querySelector("#rbx-configure-game")?.closest("li");
    if (after) after.after(...items); else menu.append(...items);
    return () => { for (const el of items) el.remove(); };
  });
  ctx.undo(() => { for (const el of document.querySelectorAll("li.rx-srvctl")) el.remove(); });
};
