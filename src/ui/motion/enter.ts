import type { Enter, Exit, Glide, Side } from "../api";
import { EASE, MS, moving, pose, run, type Pose } from "./engine";

export const AWAY: Record<Side | "scale" | "fade", Pose> = {
  up: { y: -8, o: 0 }, down: { y: 8, o: 0 }, left: { x: -12, o: 0 }, right: { x: 12, o: 0 }, scale: { sx: 0.96, sy: 0.96, o: 0 }, fade: { o: 0 },
};
export const onScreen = (r: DOMRect): boolean => r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && r.width > 0;

export const enter: Enter = (el, o = {}) => {
  el.hidden = false; el.inert = false;
  return run([{ el, from: AWAY[o.from ?? "down"], ease: EASE.enter, delay: o.delay }]);
};

/** The element can't be pressed or focused from the first moment it leaves. */
export const exit: Exit = (el, o = {}) => {
  el.inert = true;
  return run([{ el, to: AWAY[o.to ?? "down"], ms: MS.fast, ease: EASE.exit }], () => { if (o.remove === false) { el.hidden = true; el.inert = false; } else el.remove(); });
};

export const glide: Glide = (hl, to) => {
  const box = (e: HTMLElement) => ({ x: e.offsetLeft, y: e.offsetTop, w: e.offsetWidth, h: e.offsetHeight }), b = box(to), a = hl.style.width ? box(hl) : null, now = moving(hl) ? pose(hl) : null;
  Object.assign(hl.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px`, transformOrigin: "0 0" });
  if (!a?.w || (a.x === b.x && a.y === b.y && a.w === b.w)) return;
  // from the size and place it is drawn at now, even in the middle of an older glide
  void run([{ el: hl, from: { x: a.x + (now?.x ?? 0) - b.x, y: a.y + (now?.y ?? 0) - b.y, sx: (a.w * (now?.sx ?? 1)) / b.w, sy: (a.h * (now?.sy ?? 1)) / b.h }, exact: true, ms: MS.base, ease: EASE.enter }]);
};
