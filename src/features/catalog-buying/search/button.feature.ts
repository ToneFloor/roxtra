// Power Search's button, right of Roblox's own search box, and its shortcut. The window loads when it is opened or the button is pointed at.
// It starts with Roblox's top bar, not with the search box: a narrow window hides that box, and the shortcut must still work.
import { h, type Feature, type Start } from "../../../core";
import { keyNames, matchesCombo, parseCombo } from "./combo";
import { doors } from "../doors.shared";

const BAR = "#right-navigation-header", BOX = `${BAR} > .navbar-search`;
export const feature: Feature = { on: "search.enabled", pages: "*", when: { near: BAR } };
export const start: Start = (ctx) => {
  const press = () => void import("./window").then((w) => w.open(ctx)).catch(() => import("../../../ui/toast.shared").then((m) => m.toast({ text: "Couldn't open this. Try again.", kind: "bad" }))), open = doors.search = async (c, text) => { (await import("./window")).open(c, text); };
  ctx.on(window, "keydown", (e) => {
    if (!matchesCombo(e as KeyboardEvent, parseCombo(ctx.get("search.shortcut")))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    press();
  }, { capture: true });
  ctx.undo(() => { if (doors.search === open) doors.search = null; });
  ctx.style("#rx-ps-btn{float:left;width:36px;height:36px;margin:0 4px;padding:8px;border:0;border-radius:50%;background:none;color:inherit;cursor:pointer}#rx-ps-btn:hover{background:var(--rx-hover,rgba(128,128,128,.12))}#rx-ps-btn:focus-visible{outline:2px solid var(--rx-focus,currentColor)}#rx-ps-btn .icon{display:block;width:20px;height:20px}"); // it can be the first of ours on the page: the kit's colours may come later
  const b = h("button", { id: "rx-ps-btn", type: "button", "aria-label": "Power Search" }, h("span", { class: "icon icon-regular-magnifying-glass", "aria-hidden": "true" })); // Roblox's own icon
  ctx.on(b, "click", press);
  ctx.on(b, "pointerenter", () => void import("./window").catch(() => {}));
  const name = () => { const keys = ctx.get("search.shortcut"); b.title = "Power Search" + (keys === "off" ? "" : ` (${keyNames(keys).join("+")})`); };
  name(); ctx.watch(["search.shortcut"], name);
  let gone: (() => unknown) | null = null;
  const show = () => { gone?.(); gone = ctx.get("search.button") ? ctx.place(b, { at: BOX, where: "after" }) : null; };
  show(); ctx.watch(["search.button"], show);
};
