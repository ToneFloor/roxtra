// Power Search's button, right of Roblox's own search box.
import { h, type Feature, type Start } from "../../../core";
import { doors } from "../doors.shared";

const BOX = "#right-navigation-header > .navbar-search";
export const feature: Feature = { on: "search.enabled", pages: "*", when: { near: BOX } };
export const start: Start = (ctx) => {
  const load = () => import("./window").catch(() => null), open = doors.search = async (c, text) => { (await import("./window")).open(c, text); };
  ctx.undo(() => { if (doors.search === open) doors.search = null; });
  ctx.style("#rx-ps-btn{float:left;width:36px;height:36px;margin:0 4px;padding:8px;border:0;border-radius:50%;background:none;color:inherit;cursor:pointer}#rx-ps-btn:hover{background:var(--rx-hover)}#rx-ps-btn:focus-visible{outline:2px solid var(--rx-focus)}#rx-ps-btn .icon{display:block;width:20px;height:20px}");
  const b = h("button", { id: "rx-ps-btn", type: "button", "aria-label": "Power Search" }, h("span", { class: "icon icon-regular-magnifying-glass", "aria-hidden": "true" })); // Roblox's own icon
  ctx.on(b, "click", () => void load().then((w) => w?.open(ctx)));
  ctx.on(b, "pointerenter", () => void load());
  const name = () => { const keys = ctx.get("search.shortcut"); b.title = "Power Search" + (keys === "off" ? "" : ` (${keys.replace(/\b[a-z]/g, (c) => c.toUpperCase())})`); };
  name(); ctx.watch(["search.shortcut"], name);
  let gone: (() => unknown) | null = null;
  const show = () => { gone?.(); gone = ctx.get("search.button") ? ctx.place(b, { at: BOX, where: "after" }) : null; };
  show(); ctx.watch(["search.button"], show);
};
