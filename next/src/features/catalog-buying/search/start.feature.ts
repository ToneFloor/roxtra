// Power Search's shortcut. The window loads when it is opened. On every page: keep it tiny.
import type { Feature, Start } from "../../../core";
import { matchesCombo, parseCombo } from "./combo";

export const feature: Feature = { on: { all: ["search.enabled", "search.shortcut"] }, pages: "*", when: "idle" };
export const start: Start = (ctx) => {
  ctx.on(window, "keydown", (e) => {
    if (!matchesCombo(e as KeyboardEvent, parseCombo(ctx.get("search.shortcut")))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    import("./window").then((w) => w.open(ctx), () => {});
  }, { capture: true });
};
