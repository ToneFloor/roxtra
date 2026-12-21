import type { Enter, EnterAll, Exit, Morph, Side } from "../api";
import { EASE, MS, run, still, type Pose } from "./engine";

const AWAY: Record<Side | "scale" | "fade", Pose> = {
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

const STEP = 15, WAIT = 8; // the last one lands after 8 * 15 + 180 = 300 ms, however long the list is
export const enterAll: EnterAll = (els) => {
  if (still()) return Promise.resolve(true);
  const shown = [...els].filter((el) => onScreen(el.getBoundingClientRect()));
  return run(shown.map((el, i) => ({ el, from: AWAY.down, ease: EASE.enter, delay: Math.min(i, WAIT) * STEP })));
};

// Card to window. The window's `.sheet` (its background, nothing else in it) stretches out of the card's box; the text on top only fades, so it is never squashed.
function growth(el: HTMLElement, card: Element): { sheet: HTMLElement | null; rest: HTMLElement[]; pose: Pose } {
  const sheet = el.querySelector<HTMLElement>(":scope > .k-sheet"), c = card.getBoundingClientRect(), r = el.getBoundingClientRect();
  if (!sheet) return { sheet, rest: [el], pose: AWAY.scale };
  return { sheet, rest: [...el.children].filter((k): k is HTMLElement => k instanceof HTMLElement && k !== sheet), pose: { x: c.left - r.left, y: c.top - r.top, sx: c.width / r.width, sy: c.height / r.height } };
}
export const morph: Morph = (el, card) => {
  const { sheet, rest, pose } = growth(el, card);
  return run([...(sheet ? [{ el: sheet, from: pose, ms: MS.long, ease: EASE.enter }] : []), ...rest.map((k) => ({ el: k, from: { y: 8, o: 0 }, ms: MS.slow, ease: EASE.enter, delay: sheet ? 60 : 0 }))]);
};
/** Back into the card, or a plain exit when the card is gone or scrolled away. */
export const unmorph = (el: HTMLElement, card: Element | undefined, end: () => void): Promise<boolean> => {
  const g = card?.isConnected && onScreen(card.getBoundingClientRect()) ? growth(el, card) : null;
  if (!g?.sheet) return run([{ el, to: AWAY.scale, ms: MS.fast, ease: EASE.exit }], end);
  return run([{ el: g.sheet, to: { ...g.pose, o: 0 }, ms: MS.base, ease: EASE.move }, ...g.rest.map((k) => ({ el: k, to: { o: 0 }, ms: MS.fast, ease: EASE.exit }))], end);
};
