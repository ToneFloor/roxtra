import { grouped } from "../../core/whole";
import type { RollingNumber } from "../api";
import { EASE, h, isStill as still, MS, run, use } from "../index";

/** Only needed by itself where the number stands in Roblox's page, outside a root of ours: the kit's sheets do not reach there. */
export const ROLL = `
.k-roll{display:inline-flex;font-variant-numeric:tabular-nums;white-space:pre}
.k-roll>span{position:relative;display:inline-block;overflow:clip;overflow-clip-margin:1px}
.k-roll i{display:block;font-style:normal}
.k-roll i[data-out]{position:absolute;inset:0 auto auto 0}`;

/** Only the digits that change roll: up when the number grows, down when it shrinks. Screen readers get the plain number. */
export const rollingNumber: RollingNumber = (value, format = grouped) => {
  use(ROLL);
  const cells = h("span", { class: "k-roll", "aria-hidden": "true" }), plain = h("span", { class: "sr" }, format(value));
  const el = h("span", null, plain, cells);
  const cell = (c: string) => h("span", null, h("i", null, c));
  cells.append(...[...format(value)].map(cell));
  return { el, set({ value: next }) {
    if (next === undefined || next === value) return;
    const dir = next > value ? 1 : -1, text = [...format(next)];
    value = next;
    plain.textContent = format(next);
    if (still()) { cells.replaceChildren(...text.map(cell)); return; }
    while (cells.children.length < text.length) cells.prepend(cell(" ")); // digits line up on the right
    while (cells.children.length > text.length) cells.firstElementChild?.remove();
    const tall = cells.getBoundingClientRect().height;
    text.forEach((c, i) => {
      const box = cells.children[i], old = box?.querySelector<HTMLElement>("i:not([data-out])");
      if (!box || !old || old.textContent === c) return;
      for (const g of box.querySelectorAll("[data-out]")) g.remove();
      const now = h("i", null, c);
      old.dataset.out = "";
      box.append(now);
      void run([{ el: old, to: { y: -dir * tall, o: 0 }, ms: MS.slow }], () => old.remove());
      void run([{ el: now, from: { y: dir * tall, o: 0 }, ms: MS.slow, ease: EASE.enter }]);
    });
  } };
};
