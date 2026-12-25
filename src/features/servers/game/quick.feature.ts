// The dice and the arrow in Roblox's own Play box: a random server, and the menu of quick joins. Nothing is asked of Roblox before a press.
import { h, type Feature, type Start } from "../../../core";
import { oops, pageCss } from "../../../ui";
import { chevron, dice, PLAY_BOX } from "./buttons";
import type { ServerStore } from "./store.shared";

export const feature: Feature = { on: "servers.quick", pages: ["game"], when: { appears: `${PLAY_BOX} > button` } };

// Only while the arrow stands in the box, and never beside Roblox's "Unavailable": no server lets anyone in then. `order`: Roblox may put a new Play behind ours. The ring lies inside, where no neighbour covers it
const CLOSED = ":has(>.game-play-button-unplayable)", BOX = `${PLAY_BOX}:has(>#rx-quick-chev):not(${CLOSED})`, LINE = "inset 1px 0 0 color-mix(in srgb,currentColor 25%,transparent)";
const shade = (part: number) => `box-shadow:${LINE},inset 0 0 0 99px color-mix(in srgb,currentColor ${part}%,transparent)`;
const CSS = `${PLAY_BOX}${CLOSED}>.rx-qb{display:none}${BOX}{display:flex;flex-flow:row nowrap;align-items:stretch;gap:0}
${BOX}>button:not(.rx-qb){flex:1 1 auto;width:auto!important;min-width:0!important;margin:0!important}
${BOX} [data-rx-edge],${BOX}>:has([data-rx-edge]){border-top-right-radius:0!important;border-bottom-right-radius:0!important}
${BOX}>.rx-qb{flex:0 0 clamp(28px,14%,44px);order:1;display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:auto;min-width:0;height:auto;min-height:0;margin:0;padding:0;border:0;border-radius:0;cursor:pointer;box-shadow:${LINE};transition:box-shadow var(--rx-dur-1) var(--rx-ease)}
${BOX}>#rx-quick-chev{order:2;border-radius:0 var(--rx-r2) var(--rx-r2) 0}
${BOX}>.rx-qb:hover{${shade(12)}}${BOX}>.rx-qb:is(:active,[aria-expanded=true]){${shade(22)}}
${BOX}>.rx-qb:focus-visible{outline:2px solid currentColor;outline-offset:-5px}
${BOX}>.rx-qb:disabled{cursor:default;box-shadow:${LINE}}.rx-qb:disabled>svg{opacity:.45}
.rx-qb>svg{flex:none;transition:rotate var(--rx-dur-2) var(--rx-ease)}.rx-qb[aria-expanded=true]>svg{rotate:180deg}`;
const RANDOM = "Join a random server";

export const start: Start = (ctx) => {
  if (!ctx.page.id) return;
  pageCss(CSS);
  let rand: HTMLButtonElement | null = null, out: (() => Promise<void>) | null = null, known: ServerStore | null = null;
  const draw = () => {
    if (!rand || !known) return;
    rand.disabled = known.locked;
    rand.title = known.wait ? known.waitText : RANDOM;
  };
  /** Not kept when it fails: the next pointer, focus or press asks for the file again. */
  const load = async () => {
    const m = await import("./store.shared"), store = ctx.signal.aborted ? null : m.serverStore(ctx);
    if (store && !known) { known = store; store.watch(ctx, draw); }
    return { ...m, store };
  };
  const make = (id: string, label: string, icon: SVGSVGElement, press: (e: MouseEvent) => Promise<unknown>) => {
    const b = h("button", { type: "button", id, class: "rx-qb bg-action-emphasis content-action-emphasis", title: label, "aria-label": label }, icon);
    ctx.on(b, "click", (e) => { if (e.isTrusted) void press(e).catch(oops); });
    for (const t of ["pointerenter", "focus"] as const) ctx.on(b, t, (e) => { if (e.isTrusted) void load().catch(() => { /* the press says so */ }); });
    return b;
  };

  const chev = make("rx-quick-chev", "Choose which server to join", chevron(), async () => {
    const [{ store }, { toggle }] = await Promise.all([load(), import("./menu")]);
    if (store && !ctx.signal.aborted) toggle(ctx, store, chev);
  });
  chev.setAttribute("aria-haspopup", "dialog"); chev.setAttribute("aria-expanded", "false");
  ctx.place(chev, { at: PLAY_BOX, where: "last" });

  // Which of Roblox's buttons touches ours is measured: a hidden one, or a container, may stand after Play. A button that gets hidden or shown changes size
  const theirs = new Set<HTMLElement>(), right = (b: HTMLElement) => b.offsetWidth ? b.getBoundingClientRect().right : -Infinity;
  const edge = () => {
    const ends = [...theirs].map((b) => [b, right(b)] as const), most = Math.max(...ends.map((x) => x[1]));
    for (const [b, x] of ends) b.toggleAttribute("data-rx-edge", x > most - 1);
  };
  const size = new ResizeObserver(edge);
  ctx.undo(() => size.disconnect());
  ctx.each<HTMLElement>(`${PLAY_BOX} button:not(.rx-qb)`, (b) => {
    theirs.add(b); size.observe(b);
    return () => { theirs.delete(b); size.unobserve(b); b.removeAttribute("data-rx-edge"); edge(); };
  });

  const show = () => {
    if (!ctx.get("servers.randomButton")) { void out?.(); rand = out = null; return; }
    if (rand) return;
    rand = make("rx-quick-rand", RANDOM, dice(), async (e) => {
      const { store, quickJoin, shout } = await load();
      if (store) await quickJoin(ctx, store, "random", 1, e as MouseEvent, (text, now) => { if (now !== "goes") shout(text); }); // found one: the launch notice says it
    });
    out = ctx.place(rand, { at: chev, where: "before" });
    draw();
  };
  show(); ctx.watch(["servers.randomButton"], show);
};
