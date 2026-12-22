// Plays a video of Roblox's: a list of streams, a list of files, and the files one after the other, half a minute ahead of what you see.
// Derived from RoValra (GPL-3.0) src/content/core/utils/videoStreamer.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { download, read, type Life } from "../../core/net";
import { bestStream, fileOf, parts, type Trailer } from "./logic/media";

const MIME = 'video/webm; codecs="vp9,opus"', AHEAD = 30;
const text = async (life: Life, url: string) => new TextDecoder().decode(await download(life, url, 1e6));
const once = (life: Life, on: EventTarget, ...types: string[]) => new Promise<void>((done, stop) => {
  for (const t of types) on.addEventListener(t, () => done(), { once: true });
  life.signal.addEventListener("abort", stop, { once: true });
});

/** Rejects when it can't be played, or when `life` ends first. */
export async function play(life: Life, video: HTMLVideoElement, t: Trailer): Promise<void> {
  if (!MediaSource.isTypeSupported(MIME)) throw new Error("This browser can't play it");
  const where = (assetType: Trailer["type"]) => read(life, "https://assetdelivery.roblox.com/v1/assets/batch", { body: [{ assetId: t.id, assetType, requestId: "0" }], maxAge: 0, retry: false, parse: fileOf });
  const master = await where(t.type).catch(() => where(t.type === "Video" ? "GamePreviewVideo" : "Video")); // Roblox files some under the other name
  const stream = bestStream(await text(life, master), master);
  const files = stream ? parts(await text(life, stream), stream) : [];
  if (!files.length) throw new Error("No video in the answer");

  const media = new MediaSource(), url = URL.createObjectURL(media), open = once(life, media, "sourceopen");
  video.src = url;
  await open;
  URL.revokeObjectURL(url);
  const buffer = media.addSourceBuffer(MIME);
  buffer.mode = "sequence";
  for (const file of files) {
    const have = buffer.buffered;
    while (have.length && buffer.buffered.end(buffer.buffered.length - 1) - video.currentTime > AHEAD) await once(life, video, "timeupdate", "seeking");
    const data = await download(life, file, 5e7), added = once(life, buffer, "updateend");
    buffer.appendBuffer(data as Uint8Array<ArrayBuffer>); // shortcut: what was played stays in memory, drop it once trailers get longer than a few minutes
    await added;
  }
  media.endOfStream();
}
