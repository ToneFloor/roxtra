// Power Search's shortcut and its button in the top bar. The window loads when it is opened (or the button is pointed at).
import { h, type Feature, type Start } from "../../../core";
import { matchesCombo, parseCombo, shortcutLabel } from "./combo";

export const feature: Feature = { on: "search.enabled", pages: "*", when: "idle" };
export const start: Start = (ctx) => {
  const load = () => import("./window"), open = () => void load().then((w) => w.open(ctx), () => {});
  ctx.on(window, "keydown", (e) => {
    if (!matchesCombo(e, parseCombo(ctx.get("search.shortcut")))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    open();
  }, { capture: true });

  // Roblox's own icon, round like its neighbours
  ctx.style(`#rx-ps-btn{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;margin:0 4px;padding:0;border:0;border-radius:50%;background:none;color:inherit;cursor:pointer;vertical-align:middle;float:left}#rx-ps-btn:hover{background:var(--rx-hover)}#rx-ps-btn:focus-visible{outline:2px solid var(--rx-focus);outline-offset:1px}#rx-ps-btn .icon{width:20px;height:20px}`);
  const b = h("button", { id: "rx-ps-btn", type: "button", "aria-label": "Power Search" }, h("span", { class: "icon icon-regular-magnifying-glass", "aria-hidden": "true" }));
  ctx.on(b, "click", open);
  ctx.on(b, "pointerenter", () => void load().catch(() => {}), { once: true });
  let gone: (() => Promise<void>) | null = null;
  const show = () => {
    const keys = shortcutLabel(ctx.get("search.shortcut"));
    b.title = keys ? `Power Search (${keys})` : "Power Search";
    if (ctx.get("search.button")) gone ??= ctx.place(b, { at: "#right-navigation-header > .navbar-search", where: "after" }); else { void gone?.(); gone = null; }
  };
  show(); ctx.watch(["search.button", "search.shortcut"], show);
};
