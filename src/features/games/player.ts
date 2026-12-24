// Plays a trailer uploaded to Roblox: many small WebM files, fetched in order and handed to the browser.
// shortcut: what was played stays in memory. Fine for a few minutes of video, drop old parts if trailers get longer than that.
import { passes } from "../../core/again";
import { download, read, sleep, type Life } from "../../core/net";
import { bestStream, fileOf, parts, type Trailer } from "./logic/media";

const TYPE = 'video/webm; codecs="vp9,opus"';
const AHEAD = 20; // seconds: the two repeats of a lost file wait 2 s together, so there is room for them and a slow line; and who closes early has loaded little for nothing
const LIST = 1e6, FILE = 32e6; // bytes: a list is text of some KB; a file is some seconds of video

/** Resolves once every file is handed over. Rejects when it can't be played or `life` ends. */
export async function play(life: Life, video: HTMLVideoElement, t: Trailer): Promise<void> {
  if (typeof MediaSource === "undefined" || !MediaSource.isTypeSupported(TYPE)) throw new Error("This browser can't play Roblox's videos");
  // Roblox files some videos under the other of its two names
  const files = await filesOf(life, t.id, t.type).catch((e: unknown) => { life.signal.throwIfAborted(); return filesOf(life, t.id, t.type === "Video" ? "GamePreviewVideo" : "Video").catch(() => { throw e; }); });
  life.signal.throwIfAborted();
  const source = new MediaSource(), url = URL.createObjectURL(source), open = next(life, source, ["sourceopen"]);
  video.src = url;
  await open.finally(() => URL.revokeObjectURL(url));
  const buffer = source.addSourceBuffer(TYPE);
  buffer.mode = "sequence"; // their own time stamps don't follow on
  for (const file of files) {
    while (buffer.buffered.length && buffer.buffered.end(buffer.buffered.length - 1) - video.currentTime > AHEAD) await next(life, video, ["timeupdate", "seeking"]);
    buffer.appendBuffer((await get(life, file, FILE)) as Uint8Array<ArrayBuffer>);
    await next(life, buffer, ["updateend"]);
  }
  source.endOfStream();
}

async function filesOf(life: Life, id: number, assetType: Trailer["type"]): Promise<string[]> {
  const text = async (url: string) => new TextDecoder().decode(await get(life, url, LIST));
  const master = await read(life, "https://assetdelivery.roblox.com/v1/assets/batch", { body: [{ assetId: id, assetType, requestId: "0" }], retry: false, parse: fileOf });
  const stream = bestStream(await text(master), master), files = stream ? parts(await text(stream), stream) : [];
  if (!files.length) throw new Error("No video in the answer");
  return files;
}
/** A file whose answer got lost is asked for twice more. A clear no is not. */
async function get(life: Life, url: string, max: number): Promise<Uint8Array> {
  for (const wait of [500, 1500]) {
    try { return await download(life, url, max); } catch (e) { life.signal.throwIfAborted(); if (!passes(e)) throw e; }
    await sleep(life, wait);
  }
  return download(life, url, max);
}
/** The next one of these events. Rejects on an error of `on`, or when `life` ends. */
function next(life: Life, on: EventTarget, events: readonly string[]): Promise<void> {
  return new Promise((ok, no) => {
    if (life.signal.aborted) { no(life.signal.reason); return; }
    const off = new AbortController(), end = (run: () => void) => () => { off.abort(); run(); };
    for (const e of events) on.addEventListener(e, end(ok), { signal: off.signal });
    on.addEventListener("error", end(() => no(new Error("The browser can't read this video"))), { signal: off.signal });
    life.signal.addEventListener("abort", end(() => no(life.signal.reason)), { signal: off.signal });
  });
}
