// "Restart old servers" and "Shut down all servers" in the "..." menu, for people who can manage the game. Every check is in logic/manage.ts; this connects it to the page.
import { h, type Feature, type Start } from "../../core";
import { read, viewer, write } from "../../core/net";
import { real } from "../../ui";
import { toast } from "../../ui/toast.shared";
import { confirm } from "../../ui/window.shared";
import { gameOf, managed } from "./game.shared";
import { canManage, parseUniverse, runServerAction, SERVER_ACTIONS, type ServerAction, type ServerDeps } from "./logic/manage";
import { placeIdFromPath } from "./logic/places";
import { parseGameName } from "./logic/stats";

const MENU = "#game-context-menu ul.dropdown-menu", THEIRS = "#rbx-configure-game";
export const feature: Feature = { on: "games.serverControls", pages: ["game"], when: { appears: MENU } };

/** Games whose last action got no clear answer. Kept while the page lives, until one is confirmed done. */
const unsure = new Set<number>();

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game || !(await managed(ctx, game.universeId)) || ctx.signal.aborted) return;
  ctx.style(".rx-srvctl>button{display:block;width:100%;padding:10px 12px;border:0;background:none;color:inherit;font:inherit;text-align:start;cursor:pointer}.rx-srvctl>button:is(:hover,:focus-visible){background:rgb(128 128 128/.16)}.rx-srvctl>button:focus-visible{outline:2px solid currentColor;outline-offset:-2px}");

  let asked: number | null = null, sign: ReturnType<typeof toast> | null = null;
  const say = (text: string) => { sign?.close(); sign = text ? toast({ text, ms: 0 }) : null; }; // Roblox can take 20 s to answer
  // what decides over live servers is read past every cache, and a busy Roblox is told at once: a question long after the press would surprise
  const fresh = { fresh: true, private: true, retry: false } as const;
  const deps: ServerDeps = {
    placeId: () => placeIdFromPath(location.pathname), viewer,
    universeOf: (place) => read(ctx, `https://apis.roblox.com/universes/v1/places/${place}/universe`, { ...fresh, parse: parseUniverse }),
    mayManage: (id) => read(ctx, `https://develop.roblox.com/v1/universes/multiget/permissions?ids=${id}`, { ...fresh, parse: (r) => canManage(r, id) }),
    nameOf: (id) => read(ctx, `https://games.roblox.com/v1/games?universeIds=${id}`, { ...fresh, parse: (r) => parseGameName(r, id) }),
    ask: async (action, name, id) => {
      const a = SERVER_ACTIONS[action];
      asked = id; say("");
      const yes = await confirm({ title: a.title, confirm: a.go, danger: a.danger, signal: ctx.signal, body: [h("p", null, h("b", null, name)), h("p", null, a.body),
        unsure.has(id) ? h("p", null, h("b", null, "Roblox didn't answer last time, so that may have worked already. Check your servers first.")) : null] });
      if (yes) say("Asking Roblox…");
      return yes;
    },
    send: (url, body, as) => write(ctx, url, { as, body }),
  };
  let busy = false;
  async function run(action: ServerAction): Promise<void> {
    if (busy) return;
    busy = true; say("Checking your game…");
    try {
      const end = await runServerAction(action, deps);
      if (asked !== null && end.kind === "unknown") unsure.add(asked);
      if (asked !== null && end.kind === "done") unsure.delete(asked);
      if (end.kind !== "cancelled") toast({ text: end.text, kind: end.kind === "done" ? "good" : end.kind === "refused" ? "bad" : "info", ms: end.kind === "done" ? 6000 : 0 }); // long enough to read one sentence twice
    } finally { say(""); busy = false; asked = null; }
  }

  const entry = (action: ServerAction): HTMLElement => {
    const b = h("button", { type: "button", role: "menuitem" }, SERVER_ACTIONS[action].label);
    ctx.on(b, "click", (e) => { if (real(e)) void run(action); });
    return h("li", { class: "rx-srvctl", role: "none", "data-rx": action }, b);
  };
  const first = entry("restart"), second = entry("shutdown");
  ctx.place(first, { at: () => document.querySelector(`${MENU} ${THEIRS}`)?.closest("li") ?? [...document.querySelectorAll(`${MENU}>li:not(.rx-srvctl)`)].at(-1) ?? null, where: "after" });
  ctx.place(second, { at: first, where: "after" });
  ctx.each(`${MENU} ${THEIRS}`, (el) => { const li = el.closest("li"); if (li && li.nextElementSibling !== first) li.after(first, second); }); // Roblox drew its entry after ours
};
