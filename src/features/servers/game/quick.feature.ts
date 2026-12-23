// The dice and the arrow beside Play. They sit in Roblox's own box, flush with its button; everything behind them loads on the first press.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:112756-112800 + 145127 (Random Server Button).
import { h, type Feature, type Start } from "../../../core";
import { oops } from "../../../ui";
import { chevron, dice, PLAY_BOX } from "./buttons";

export const feature: Feature = { on: "servers.quick", pages: ["game"], when: { appears: `${PLAY_BOX} > button` } };

const CSS = `${PLAY_BOX}:has(>#rx-quick-chev){display:flex;flex-direction:row}
${PLAY_BOX}:has(>#rx-quick-chev)>button:not(.rx-qb){flex:1;min-width:0;border-top-right-radius:0!important;border-bottom-right-radius:0!important}
.rx-qb{order:8;flex:none;align-self:stretch;width:44px;display:flex;align-items:center;justify-content:center;padding:0;border:0;border-left:1px solid rgb(0 0 0/.22);border-radius:0;cursor:pointer}
#rx-quick-chev{order:9;width:40px;border-radius:0 var(--rx-r2,8px) var(--rx-r2,8px) 0}
.rx-qb:is(:hover,[aria-expanded=true]):not(:disabled){box-shadow:inset 0 0 0 99px rgb(255 255 255/.1)}
.rx-qb:focus-visible{outline:2px solid currentColor;outline-offset:-4px}.rx-qb:disabled{opacity:.6;cursor:default}
.rx-qb>svg{transition:rotate var(--rx-dur-2,200ms) var(--rx-ease,ease)}.rx-qb[aria-expanded=true]>svg{rotate:180deg}.rx-qb:active>svg{scale:.9}`;

export const start: Start = (ctx) => {
  if (!ctx.page.id) return;
  ctx.style(CSS);
  const at = { at: PLAY_BOX, where: "last" } as const, look = "rx-qb bg-action-emphasis content-action-emphasis";
  const arrow = h("button", { id: "rx-quick-chev", type: "button", class: look, "aria-haspopup": "dialog", "aria-expanded": "false", "aria-label": "More ways to join", title: "More ways to join" }, chevron());
  const roll = h("button", { id: "rx-quick-rand", type: "button", class: look, "aria-label": "Join a random server", title: "Join a random server" }, dice());

  // the servers' store comes when the pointer or the focus does, so it is there for the press
  const load = async () => {
    const m = await import("./store.shared"), store = m.serverStore(ctx)!;
    store.watch(ctx, () => { roll.disabled = store.busy || store.wait > 0; roll.title = store.wait ? store.waitText : "Join a random server"; });
    return { store, quickJoin: m.quickJoin };
  };
  let loaded: ReturnType<typeof load> | null = null;
  const need = () => loaded ??= load().catch((e) => { loaded = null; throw e; }), early = () => { need().catch(() => {}); };
  for (const b of [arrow, roll]) { ctx.on(b, "pointerenter", early); ctx.on(b, "focus", early); }
  ctx.on(arrow, "click", (e) => { if (e.isTrusted) void Promise.all([import("./menu"), need()]).then(([m, { store }]) => { if (!ctx.signal.aborted) m.toggle(ctx, store, arrow); }).catch(oops); });
  ctx.on(roll, "click", (e) => {
    if (!e.isTrusted) return;
    void need().then(({ store, quickJoin }) => quickJoin(ctx, store, "random", 0, e, (text, failed) => { if (failed) void import("../launch/join").then((j) => j.say(text), () => {}); })).catch(oops); // without that file the join fails too, and says so
  });

  let gone: (() => Promise<void>) | null = null;
  const both = () => {
    const on = ctx.get("servers.randomButton");
    if (on && !gone) gone = ctx.place(roll, at);
    if (!on && gone) { void gone(); gone = null; }
  };
  both(); ctx.watch(["servers.randomButton"], both);
  ctx.place(arrow, at);
};
