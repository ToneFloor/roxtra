// Experience trailer in the game picture area (lazy module content/trailer-ui.js, pages/game.ts, games.trailer, default OFF).
// A "Play trailer" button sits on the carousel; a click (or games.trailerAutoplay, muted, default OFF) covers the picture area with Roblox's
// uploaded video: full screen, speed and picture-in-picture come from the browser's own controls. Does nothing when Roblox already shows a
// video there. One media read per game page; the video files are fetched only while the trailer plays.
// Differences from RoValra: an overlay instead of taking over the first carousel slot (no per-frame loop fighting Roblox's carousel).
// Adapted from RoValra (GPL-3.0) src/content/features/games/thumbnails/gametrailers.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/core/utils/videoStreamer.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { rbx } from "../shared/api";
import { bestStream, pickTrailer, segments, videoLocation, type Trailer } from "../shared/rovalraGames";
import { gameContext } from "./gameTab";

const CSS = `
.rx-tr-btn{position:absolute;right:8px;bottom:8px;z-index:12;height:30px;padding:0 12px;border:0;border-radius:var(--rx-r2);background:rgba(0,0,0,.7);color:#fff;font:700 13px/30px var(--rx-font);cursor:pointer}
.rx-tr-btn:hover{background:rgba(0,0,0,.88)}
.rx-tr{position:absolute;inset:0;z-index:13;background:#000}
.rx-tr video{display:block;width:100%;height:100%;object-fit:contain;background:#000}
.rx-tr-x{position:absolute;top:8px;right:8px;z-index:14;height:28px;padding:0 10px;border:0;border-radius:var(--rx-r2);background:rgba(0,0,0,.7);color:#fff;font:700 12px/28px var(--rx-font);cursor:pointer}
.rx-tr-err{position:absolute;left:0;right:0;top:45%;text-align:center;color:#fff;font:14px var(--rx-font)}
`;
const MIME = 'video/webm; codecs="vp9,opus"';
const AHEAD = 30;

async function resolve(t: Trailer): Promise<string> {
  const ask = (assetType: string) => rbx<unknown>("https://assetdelivery.roblox.com/v1/assets/batch",
    { method: "POST", body: [{ assetId: t.videoId, assetType, requestId: "0" }], ttl: 0, retry429: false }).then(videoLocation).catch(() => "");
  return (await ask(t.assetType)) || (await ask(t.assetType === "Video" ? "GamePreviewVideo" : "Video"));
}
const get = async (url: string, signal: AbortSignal) => {
  const r = await fetch(url, { credentials: "omit", signal });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r;
};

/** RoValra's streamer: HLS playlists -> WebM segments appended to a MediaSource, about 30 s ahead of the playhead. */
async function stream(master: string, video: HTMLVideoElement, signal: AbortSignal) {
  if (!("MediaSource" in window) || !MediaSource.isTypeSupported(MIME)) throw new Error("unsupported");
  const list = bestStream(await (await get(master, signal)).text(), master);
  if (!list) throw new Error("no stream");
  const { init, parts } = segments(await (await get(list, signal)).text(), list);
  if (!parts.length) throw new Error("no segments");
  const ms = new MediaSource();
  const url = URL.createObjectURL(ms);
  await new Promise<void>((res) => { ms.addEventListener("sourceopen", () => res(), { once: true }); video.src = url; });
  URL.revokeObjectURL(url);
  const buf = ms.addSourceBuffer(MIME);
  buf.mode = "sequence";
  const append = (data: ArrayBuffer) => new Promise<void>((res, rej) => {
    buf.addEventListener("updateend", () => res(), { once: true });
    try { buf.appendBuffer(data); } catch (e) { rej(e); }
  });
  const ahead = () => {
    for (let i = 0; i < video.buffered.length; i++) if (video.currentTime >= video.buffered.start(i) - 0.5 && video.currentTime <= video.buffered.end(i)) return video.buffered.end(i) - video.currentTime;
    return 0;
  };
  for (const part of init ? [init, ...parts] : parts) {
    while (!signal.aborted && ahead() > (video.paused ? 10 : AHEAD)) await new Promise((r) => setTimeout(r, 500));
    if (signal.aborted || ms.readyState !== "open") return;
    await append(await (await get(part, signal)).arrayBuffer());
  }
  if (ms.readyState === "open") ms.endOfStream();
}

async function main() {
  const s = await loadSettings();
  if (!s["games.trailer"]) return;
  const ctx = await gameContext();
  if (!ctx) return;
  const trailer = pickTrailer(await rbx<unknown>(`https://games.roblox.com/v2/games/${ctx.universeId}/media?fetchAllExperienceRelatedMedia=false`, { ttl: 600_000, retry429: false }).catch(() => null));
  if (!trailer) return;
  const box = await waitFor<HTMLElement>("#game-details-carousel-container", 20000);
  if (!box || box.querySelector("video, .rx-tr-btn")) return; // Roblox already plays it
  injectStyle("roxtra-trailer", CSS);
  if (getComputedStyle(box).position === "static") box.style.position = "relative";
  const btn = h("button", { type: "button", class: "rx-tr-btn" }, "Play trailer");
  const open = async (muted: boolean) => {
    if (box.querySelector(".rx-tr")) return;
    const stop = new AbortController();
    const video = h("video", { controls: true, playsinline: true, "aria-label": "Experience trailer" });
    video.muted = muted; video.autoplay = true;
    const close = () => { stop.abort(); video.pause(); video.removeAttribute("src"); video.load(); wrap.remove(); btn.hidden = false; };
    const wrap = h("div", { class: "rx-tr" }, video, h("button", { type: "button", class: "rx-tr-x", "aria-label": "Close trailer", onclick: (e: Event) => { e.stopPropagation(); close(); } }, "Close"));
    wrap.addEventListener("click", (e) => e.stopPropagation()); // the carousel must not page on these clicks
    btn.hidden = true;
    box.append(wrap);
    try {
      const master = await resolve(trailer);
      if (!master) throw new Error("no location");
      if (stop.signal.aborted) return;
      video.play().catch(() => {});
      await stream(master, video, stop.signal);
    } catch {
      if (!stop.signal.aborted) wrap.append(h("div", { class: "rx-tr-err", role: "alert" }, "Couldn't play this trailer."));
    }
  };
  btn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); void open(false); });
  box.append(btn);
  if (s["games.trailerAutoplay"]) void open(true);
}
void main();
