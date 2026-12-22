// Tells thumbs.early.ts, which can't read settings, what to leave out on the next page.
import type { Feature, Start } from "../../core";

export const feature: Feature = { on: { any: ["theme.noThumbBackground", "theme.noProfileFrame"] }, pages: "*", when: "now" };

export const start: Start = (ctx) => {
  const tell = () => { try { localStorage.setItem("rx.thumbs", [ctx.get("theme.noThumbBackground") && "includeBackground", ctx.get("theme.noProfileFrame") && "includeProfileFrame"].filter(Boolean).join(" ")); } catch { /* storage is blocked */ } };
  tell();
  ctx.watch(["theme.noThumbBackground", "theme.noProfileFrame"], tell);
  ctx.undo(() => { try { localStorage.removeItem("rx.thumbs"); } catch { /* storage is blocked */ } });
};
