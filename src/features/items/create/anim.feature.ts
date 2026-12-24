// The Creator Store shows a blank picture for an Animated Image. This plays the image in its place.
import { h, type Feature, type Start } from "../../../core";
import { enter, isStill } from "../../../ui";
import { asker } from "../ask";
import { economyOf } from "../data";
import { fileBytes } from "../files/fetch.shared";
import { assetFacts } from "../parse.shared";
import { ANIMATED_IMAGE, parseAnimation, storeAsset } from "./parse";

/** On the new store page, then on the old one. */
const PICTURE = '[data-testid="PLAYWRIGHT_assetMediaContainer"] img,[data-testid="PLAYWRIGHT_thumbnailColumn"] img';
export const feature: Feature = { on: "item.animPreview", pages: ["create"], when: { near: PICTURE } };
export const start: Start = async (ctx) => {
  const id = storeAsset(ctx.page.path), { signal } = ctx, file = { ask: asker, signal };
  if (!id || assetFacts(await economyOf(asker(ctx), id)).typeId !== ANIMATED_IMAGE) return;
  const frames = parseAnimation(new TextDecoder().decode(await fileBytes(file, id))), sheets = new Map<number, ImageBitmap>();
  ctx.undo(() => { for (const s of sheets.values()) s.close(); });
  // one after another: the file helper keeps the last file only
  for (const sheet of new Set(frames.map((f) => f.sheet))) {
    const picture = await createImageBitmap(new Blob([await fileBytes(file, sheet) as BlobPart]));
    if (signal.aborted) { picture.close(); return; }
    sheets.set(sheet, picture);
  }
  const theirs = await ctx.find<HTMLImageElement>(PICTURE), [first] = frames;
  if (!theirs || !first) return;
  const canvas = h("canvas", { "data-rx": "anim-preview", class: theirs.className, role: "img", "aria-label": "Animated preview" }), pen = canvas.getContext("2d");
  if (!pen) return;
  canvas.width = Math.round(first.w); canvas.height = Math.round(first.h);
  canvas.style.objectFit = "contain"; // all of it, not stretched
  const draw = (i: number) => {
    const f = frames[i], from = f && sheets.get(f.sheet);
    if (!from) return;
    pen.clearRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(from, f.x, f.y, f.w, f.h, 0, 0, canvas.width, canvas.height);
  };
  draw(0);
  ctx.style(`:is(${PICTURE}):has(+[data-rx=anim-preview]){display:none!important}`); // hidden only while ours stands behind it
  ctx.place(canvas, { at: PICTURE });
  void enter(canvas, { from: "fade" });
  if (frames.length < 2) return;

  let at = 0, timer = 0, seen = false;
  const next = () => { timer = window.setTimeout(() => { at = (at + 1) % frames.length; draw(at); next(); }, frames[at]?.ms); };
  const play = () => { clearTimeout(timer); if (seen && !document.hidden && !isStill()) next(); };
  const eye = new IntersectionObserver((all) => { seen = all.at(-1)?.isIntersecting ?? false; play(); });
  eye.observe(canvas);
  ctx.on(document, "visibilitychange", play);
  ctx.undo(() => { clearTimeout(timer); eye.disconnect(); });
};
