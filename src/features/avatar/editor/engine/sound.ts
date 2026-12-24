// The sounds of worn items: looped ones the file itself starts. One audio context of our own, made when the user has touched the page and sound is on.
import type { Ref, Sound, Spark } from "./sparks";

const LOUDEST = 0.6, BIGGEST = 16 << 20;
export function makeSounds(all: Spark[], get: (ref: Ref) => Promise<ArrayBuffer | null>, muted: boolean) {
  const sounds = all.filter((s): s is Sound => s.kind === "sound" && s.volume > 0); let ctx: AudioContext | null = null, dead = false, off = muted;
  const gestures = ["pointerdown", "keydown"] as const, forget = () => { for (const g of gestures) removeEventListener(g, start, true); };
  function start() {
    if (dead || off || ctx || !navigator.userActivation.hasBeenActive) return;
    forget(); const c = ctx = new AudioContext(), main = c.createGain(); main.gain.value = LOUDEST; main.connect(c.destination);
    for (const s of sounds) void get(s.ref).then(async (b) => {
      if (!b || b.byteLength > BIGGEST || dead) return; const data = await c.decodeAudioData(b); if (dead) return;
      const from = c.createBufferSource(), gain = c.createGain(); from.buffer = data; from.loop = true; from.playbackRate.value = s.pitch; gain.gain.value = s.volume; from.connect(gain).connect(main); from.start();
    }).catch(() => { /* a sound that can't be had is silence */ });
  }
  if (sounds.length) { for (const g of gestures) addEventListener(g, start, true); start(); }
  return {
    muted(on: boolean) { off = on; if (ctx) void (on ? ctx.suspend() : ctx.resume()).catch(() => { /* closed meanwhile */ }); else if (sounds.length) start(); },
    free() { dead = true; forget(); void ctx?.close(); ctx = null; },
  };
}
