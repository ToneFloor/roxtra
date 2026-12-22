import type { IconPath } from "./api";
import { use } from "./style";

const NS = "http://www.w3.org/2000/svg";

/** A 24x24 line icon in the colour of the text around it, also outside our own roots. Decoration only: the control around it carries the name. */
export function icon(path: IconPath, size = 20): SVGSVGElement {
  use(`[aria-pressed=true]>.k-ic{fill:currentColor}`);
  const s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
  for (const [k, v] of Object.entries({ class: "k-ic", viewBox: "0 0 24 24", width: size, height: size, "aria-hidden": "true", fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" })) s.setAttribute(k, String(v));
  p.setAttribute("d", path);
  s.append(p);
  return s;
}
