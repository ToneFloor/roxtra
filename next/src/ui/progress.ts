import type { Progress } from "./api";
import { attr, bar } from "./index";

export const progress: Progress = (o) => {
  const b = bar(o.value), say = (v: number | null) => attr(b.el, "aria-valuenow", v === null ? null : Math.round(v * 100));
  for (const [k, v] of Object.entries({ role: "progressbar", "aria-label": o.label, "aria-valuemin": 0, "aria-valuemax": 100 })) attr(b.el, k, v);
  say(o.value);
  return { el: b.el, set(p) { b.set(p); if (p.value !== undefined) say(p.value); } };
};
