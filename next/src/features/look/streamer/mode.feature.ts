// Streamer mode while it is on: the masks, their copy for the next page, and the red pill that says so. Nothing here fades in: a mask or a
// warning light that takes its time is worth less. (It also keeps the UI kit off pages that don't need it.)
import { h, report, type Feature, type SettingId, type Start } from "../../../core";
import { CACHE_KEY, maskCss, PILL_ID, STYLE_ID } from "./css";
import { PARTS } from "./parts";
import { toggleStreamer } from "./toggle";

export const feature: Feature = { on: "streamer.preset", pages: "*", when: "now" };

const store = (css: string) => { try { if (css) localStorage.setItem(CACHE_KEY, css); else localStorage.removeItem(CACHE_KEY); } catch { /* storage is blocked */ } };

export const start: Start = (ctx) => {
  const early = document.getElementById(STYLE_ID), el = early instanceof HTMLStyleElement ? early : h("style", { id: STYLE_ID });
  const pill = h("button", { id: PILL_ID, type: "button", "aria-label": "Streamer mode is on. Press to turn it off.", title: "Streamer mode is on. Click to turn it off.",
    onclick: (e: Event) => { if (e.isTrusted) toggleStreamer().catch((x) => report("streamer", x)); } }, "Streamer mode");
  let out: (() => Promise<void>) | null = null;
  const draw = () => {
    const css = maskCss(ctx.get);
    store(css);
    if (el.textContent !== css) el.textContent = css;
    if (!css) el.remove(); // Custom with nothing ticked
    else if (!el.isConnected) (document.head ?? document.documentElement).append(el);
    if (css && !out) out = ctx.place(pill, { at: "body", where: "last" });
    else if (!css) { void out?.(); out = null; }
  };
  draw();
  ctx.watch(["streamer.preset", ...PARTS.map((p): SettingId => `streamer.p.${p}`)], draw);
  ctx.undo(() => { el.remove(); store(""); });
};
