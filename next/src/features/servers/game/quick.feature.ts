// The dice and the arrow beside Play. They sit in Roblox's own box, flush with its button; everything behind them loads on the first press.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:112756-112800 + 145127 (Random Server Button).
import { h, type Feature, type Start } from "../../../core";
import { want } from "../late.shared";
import { chevron, dice, PLAY_BOX } from "./buttons";
import { quickJoin, serverStore } from "./store.shared";

export const feature: Feature = { on: "servers.quick", pages: ["game"], when: { appears: `${PLAY_BOX} > button` } };

const CSS = `${PLAY_BOX}:has(>#rx-quick-chev){display:flex;flex-direction:row}
${PLAY_BOX}:has(>#rx-quick-chev)>button:not(.rx-qb){flex:1;min-width:0;border-top-right-radius:0;border-bottom-right-radius:0}
.rx-qb{order:8;flex:none;align-self:stretch;width:44px;display:flex;align-items:center;justify-content:center;padding:0;border:0;border-left:1px solid rgb(0 0 0/.22);border-radius:0;cursor:pointer}
#rx-quick-chev{order:9;width:40px;border-radius:0 8px 8px 0}
.rx-qb:is(:hover,[aria-expanded=true]):not(:disabled){box-shadow:inset 0 0 0 99px rgb(255 255 255/.1)}
.rx-qb:focus-visible{outline:2px solid currentColor;outline-offset:-4px}.rx-qb:disabled{opacity:.6;cursor:default}
.rx-qb>svg{transition:rotate var(--rx-dur-2,200ms) var(--rx-ease,ease)}.rx-qb[aria-expanded=true]>svg{rotate:180deg}.rx-qb:active>svg{scale:.9}`;

export const start: Start = (ctx) => {
  const store = serverStore(ctx);
  if (!store) return;
  ctx.style(CSS);
  const at = { at: PLAY_BOX, where: "last" } as const, look = "rx-qb bg-action-emphasis content-action-emphasis";
  const arrow = h("button", { id: "rx-quick-chev", type: "button", class: look, "aria-haspopup": "dialog", "aria-expanded": "false", "aria-label": "More ways to join", title: "More ways to join" }, chevron());
  ctx.on(arrow, "click", (e) => { if (e.isTrusted) void want("menu").then((m) => { if (!ctx.signal.aborted) m.toggle(arrow); }, () => {}); });

  const roll = h("button", { id: "rx-quick-rand", type: "button", class: look, "aria-label": "Join a random server", title: "Join a random server" }, dice());
  ctx.on(roll, "click", (e) => {
    if (!e.isTrusted) return;
    void quickJoin(ctx, store, "random", 0, e, (text, failed) => { if (failed) void want("join").then((j) => j.say(text)); });
  });
  store.watch(ctx, () => { roll.disabled = store.busy || store.wait > 0; roll.title = store.wait ? store.waitText : "Join a random server"; });

  let gone: (() => Promise<void>) | null = null;
  const both = () => {
    const on = ctx.get("servers.randomButton");
    if (on && !gone) gone = ctx.place(roll, at);
    if (!on && gone) { void gone(); gone = null; }
  };
  both(); ctx.watch(["servers.randomButton"], both);
  ctx.place(arrow, at);
};
