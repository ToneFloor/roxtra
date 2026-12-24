// "Play trailer" on the game picture, for a trailer that is on Roblox but not on its page. Roblox's carousel goes on underneath, untouched.
import { h, type Feature, type Start } from "../../core";
import { read } from "../../core/net";
import { button, enter, exit, isStill, mount } from "../../ui";
import { iClose, iPlay } from "../../ui/icons";
import { gameOf, MINUTE } from "./game.shared";
import { mediaUrl, pickTrailer } from "./logic/media";

const BOX = "#game-details-carousel-container", THEIRS = `${BOX} :is(video,.carousel-video)`;
export const feature: Feature = { on: "games.trailer", pages: ["game"], when: { near: BOX } };

// above the ALT text (11) of alttext.feature.ts, whose button is in the other corner
// none on both: the kit's box takes no value from its host, and would lie over the ALT button and the carousel's own arrows
const CSS = `:host{position:absolute;inset:0;z-index:12;pointer-events:none}.rx{position:absolute;inset:0;pointer-events:none}.go{position:absolute;right:8px;bottom:8px;pointer-events:auto}.go .k-btn{background:rgb(0 0 0/.72);color:#fff}
.film{position:absolute;inset:0;display:grid;place-items:center;background:#000;color:#fff;pointer-events:auto}video{position:absolute;inset:0;width:100%;height:100%}.film p{margin:0;color:inherit}.shut{position:absolute;top:8px;right:8px}.shut .k-btn{background:rgb(0 0 0/.72);color:#fff}`;

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game) return;
  const trailer = await read(ctx, mediaUrl(game.universeId), { maxAge: 5 * MINUTE, retry: false, parse: pickTrailer });
  if (!trailer || ctx.signal.aborted) return;

  ctx.style(`${BOX}:has(video,.carousel-video)>.rx-trailer{display:none!important}`); // ours is in a shadow root, so only Roblox's own counts
  ctx.each<HTMLElement>(BOX, (box) => {
    if (getComputedStyle(box).position !== "static") return;
    box.style.position = "relative";
    return () => { box.style.position = ""; };
  });
  const host = h("div", { class: "rx-trailer" }), { box } = mount(host, { signal: ctx.signal, css: CSS });
  const go = button({ label: "Play trailer", icon: iPlay, size: "s", onPress: () => play(true) }), corner = h("div", { class: "go" }, go.el);
  box.append(corner);
  let close: ((byHand: boolean) => void) | null = null;

  function play(byHand: boolean): void {
    if (close) return;
    const stop = new AbortController(), life = { signal: AbortSignal.any([ctx.signal, stop.signal]) };
    const video = h("video", { controls: true, playsinline: true, "aria-label": "Trailer" }), shut = button({ label: "Close", icon: iClose, size: "s", onPress: () => close?.(true) });
    const film = h("div", { class: "film" }, video, h("div", { class: "shut" }, shut.el));
    video.muted = !byHand;
    void video.play().catch(() => {}); // by hand this is still inside the press: the browser then allows sound, however long loading takes
    corner.hidden = true;
    box.append(film); void enter(film, { from: "fade" });
    if (byHand) video.focus();
    const quiet = () => { video.pause(); video.removeAttribute("src"); video.load(); };
    close = (back) => {
      close = null; stop.abort();
      void exit(film, { to: "fade" });
      void enter(corner, { from: "fade" });
      if (back) go.el.focus();
    };
    life.signal.addEventListener("abort", quiet, { once: true });
    // in a hidden tab it rests until they are back. The browser's own small window over other tabs can still be seen
    let rests = false;
    const look = () => {
      if (!document.hidden) { if (rests) void video.play().catch(() => {}); rests = false; }
      else if (!video.paused && (video.getRootNode() as ShadowRoot).pictureInPictureElement !== video) { rests = true; video.pause(); }
    };
    document.addEventListener("visibilitychange", look, life);
    look();
    const failed = () => {
      if (life.signal.aborted) return;
      const had = film.contains((film.getRootNode() as ShadowRoot).activeElement);
      stop.abort();
      video.replaceWith(h("p", { role: "alert" }, "This trailer can't be played."));
      if (had) shut.el.focus();
    };
    import("./player").then((m) => m.play(life, video, trailer!)).catch(failed);
  }

  for (const type of ["click", "dblclick", "pointerdown", "mousedown", "touchstart", "keydown"]) ctx.on(host as EventTarget, type, (e) => {
    if ((e as KeyboardEvent).key === "Escape" && close) { e.preventDefault(); close(true); }
    e.stopPropagation(); // the carousel must not turn, and nothing else may close
  });
  let theirs = 0;
  ctx.each(THEIRS, () => { theirs++; close?.(false); return () => { theirs--; }; });
  ctx.place(host, { at: BOX, where: "last" });
  if (ctx.get("games.trailerAutoplay") && !ctx.get("ui.noVideoAutoplay") && !isStill() && !theirs) play(false);
};
