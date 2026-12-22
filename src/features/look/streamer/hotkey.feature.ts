import { report, type Feature, type Start } from "../../../core";

// The switching itself loads with the first press: every page pays for this file
export const feature: Feature = { on: "streamer.hotkey", pages: "*", when: "dom" };

export const start: Start = (ctx) => ctx.on(window, "keydown", (e) => {
  if (e.code !== "KeyS" || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || !e.isTrusted || e.repeat) return;
  e.preventDefault();
  import("./toggle").then((m) => m.toggleStreamer()).catch(async (x) => { report("streamer", x); (await import("../../../ui/toast.shared")).toast({ text: "Couldn't switch streamer mode. Try again.", kind: "bad" }); }).catch(() => {});
}, { capture: true });
