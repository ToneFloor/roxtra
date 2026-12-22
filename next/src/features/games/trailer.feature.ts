// "Play trailer" on the game picture, for a trailer that was uploaded to Roblox but that Roblox does not show. The player and the video load on Play.
// An overlay: Roblox's own carousel goes on below it. Where Roblox shows a video itself, ours is not there.
// Derived from RoValra (GPL-3.0) src/content/features/games/thumbnails/gametrailers.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../core";
import { read } from "../../core/net";
import { button, enter, exit, isStill, mount } from "../../ui";
import { iClose, iPlay } from "../../ui/icons";
import { gameOf } from "./game.shared";
import { mediaUrl, pickTrailer } from "./logic/media";

const BOX = "#game-details-carousel-container";
export const feature: Feature = { on: "games.trailer", pages: ["game"], when: { near: BOX } };

const CSS = `:host{position:absolute;inset:0;z-index:12;pointer-events:none}.rx{position:relative;height:100%;pointer-events:none}.go{position:absolute;right:8px;bottom:8px;border-radius:var(--rx-r2);background:var(--rx-surface-1);pointer-events:auto}
.stage{position:absolute;inset:0;background:#000;pointer-events:auto}video{display:block;width:100%;height:100%;object-fit:contain}.stage .k-btn{position:absolute;top:8px;right:8px;background:var(--rx-surface-1)}
.stage p{position:absolute;inset:45% 16px auto;margin:0;text-align:center;color:#fff}`; // a video is on black in every theme

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx), box = await ctx.find(BOX);
  if (!game || !box) return;
  const trailer = await read(ctx, mediaUrl(game.universeId), { maxAge: 600_000, retry: false, parse: pickTrailer });
  if (!trailer) return;
  if (getComputedStyle(box).position === "static") { box.style.position = "relative"; ctx.undo(() => { box.style.position = ""; }); }
  ctx.style(`${BOX}:has(video,.carousel-video)>.rx-trailer{display:none}`);
  const host = h("div", { class: "rx-trailer" }), root = mount(host, { signal: ctx.signal, css: CSS });
  ctx.on(host, "click", (e) => e.stopPropagation()); // the carousel must not page
  const go = button({ label: "Play trailer", icon: iPlay, size: "s", onPress: () => play(false) }), corner = h("div", { class: "go" }, go.el);
  root.box.append(corner);
  ctx.place(host, { at: BOX, where: "last" });
  void enter(corner, { from: "fade" });

  function play(muted: boolean): void {
    const over = new AbortController(), life = { signal: AbortSignal.any([ctx.signal, over.signal]) };
    const video = h("video", { controls: true, autoplay: true, playsinline: true, "aria-label": "Trailer" }), stage = h("div", { class: "stage" }, video);
    video.muted = muted;
    const close = () => { over.abort(); video.pause(); void exit(stage, { to: "fade" }); corner.hidden = false; go.el.focus({ preventScroll: true }); };
    stage.append(button({ label: "Close", icon: iClose, size: "s", onPress: close }).el);
    stage.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } });
    corner.hidden = true;
    root.box.append(stage);
    void enter(stage, { from: "fade" });
    if (!muted) video.focus({ preventScroll: true });
    void import("./player").then((m) => m.play(life, video, trailer!)).catch(() => { if (!life.signal.aborted) video.replaceWith(h("p", { role: "alert" }, "This trailer can't be played.")); });
  }
  if (ctx.get("games.trailerAutoplay") && !ctx.get("ui.noVideoAutoplay") && !isStill()) play(true); // the switch against moving videos wins
};
