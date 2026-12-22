// Streamer mode while it is on: the masks, and their copy for the next page. A mask never fades in. The pill is pill.feature.ts.
import { h, type Feature, type SettingId, type Start } from "../../../core";
import { CACHE_KEY, maskCss, STYLE_ID } from "./css";
import { PARTS } from "./parts";

export const feature: Feature = { on: "streamer.preset", pages: "*", when: "now" };

const store = (css: string) => { try { if (css) localStorage.setItem(CACHE_KEY, css); else localStorage.removeItem(CACHE_KEY); } catch { /* storage is blocked */ } };

export const start: Start = (ctx) => {
  const early = document.getElementById(STYLE_ID), el = early instanceof HTMLStyleElement ? early : h("style", { id: STYLE_ID });
  const draw = () => {
    const css = maskCss(ctx.get);
    store(css);
    if (el.textContent !== css) el.textContent = css;
    if (!css) el.remove(); // Custom with nothing ticked
    else if (!el.isConnected) (document.head ?? document.documentElement).append(el);
  };
  draw();
  ctx.watch(["streamer.preset", ...PARTS.map((p): SettingId => `streamer.p.${p}`)], draw);
  ctx.undo(() => { el.remove(); store(""); });
};
