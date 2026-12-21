import { report, type Feature, type Start } from "../../../core";
import { toggleStreamer } from "./toggle";

export const feature: Feature = { on: "streamer.hotkey", pages: "*", when: "dom" };

export const start: Start = (ctx) => ctx.on(window, "keydown", (e) => {
  if (e.code !== "KeyS" || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || !e.isTrusted || e.repeat) return;
  e.preventDefault();
  toggleStreamer().catch((x) => report("streamer", x));
}, { capture: true });
