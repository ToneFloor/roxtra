// Animated Images have a blank picture on their Creator Store page: play the image there. Its file lists the frames, which are parts of a few pictures.
// Derived from RoValra (GPL-3.0) src/content/features/create.roblox.com/animatedImageDownload.js @4c2206d, https://github.com/NotValra/RoValra. Written new for Roxtra.
import { h, type Feature, type Start } from "../../../core";
import { enter, isStill } from "../../../ui";
import { asker } from "../ask";
import { economyOf } from "../data";
import { fileBytes } from "../files/fetch.shared";
import { assetFacts } from "../parse.shared";
import { ANIMATED_IMAGE, parseAnimation, storeAsset } from "./parse";

const PICTURE = '[data-testid="PLAYWRIGHT_thumbnailColumn"] img';
export const feature: Feature = { on: "item.animPreview", pages: ["create"], when: { near: PICTURE } };

export const start: Start = async (ctx) => {
  const id = storeAsset(ctx.page.path);
  if (!id || assetFacts(await economyOf(asker(ctx), id)).typeId !== ANIMATED_IMAGE) return;
  const file = (asset: number) => fileBytes({ ask: asker, signal: ctx.signal }, asset), frames = parseAnimation(new TextDecoder().decode(await file(id)));
  const sheets = new Map(await Promise.all([...new Set(frames.map((f) => f.sheet))].map(async (s) => [s, await createImageBitmap(new Blob([await file(s) as BlobPart]))] as const)));
  ctx.undo(() => { for (const s of sheets.values()) s.close(); });
  const img = document.querySelector<HTMLImageElement>(PICTURE), first = frames[0]!;
  if (!img || ctx.signal.aborted) return;
  // Roblox's classes give the canvas the size and shape of the picture it stands in for, so nothing moves
  const canvas = h("canvas", { class: img.className, "data-rx": "anim-preview", role: "img", "aria-label": "Animated preview", width: first.w, height: first.h, style: { objectFit: "contain" } }), brush = canvas.getContext("2d");
  if (!brush) return;
  ctx.style(`${PICTURE}:has(+[data-rx=anim-preview]){display:none!important}`);

  let at = 0, due = 0, next = 0;
  const draw = () => { const f = frames[at]!; brush.clearRect(0, 0, first.w, first.h); brush.drawImage(sheets.get(f.sheet)!, f.x, f.y, f.w, f.h, 0, 0, first.w, first.h); };
  const step = (now: number) => {
    next = requestAnimationFrame(step); // rests in a hidden tab
    if (now < due) return;
    due = now + frames[at]!.ms; draw(); at = (at + 1) % frames.length;
  };
  draw();
  ctx.place(canvas, { at: () => document.querySelector(PICTURE) });
  void enter(canvas, { from: "fade" });
  if (frames.length < 2 || isStill()) return;
  const seen = new IntersectionObserver((list) => { cancelAnimationFrame(next); if (list.at(-1)?.isIntersecting) next = requestAnimationFrame(step); });
  seen.observe(canvas);
  ctx.undo(() => { seen.disconnect(); cancelAnimationFrame(next); });
};
