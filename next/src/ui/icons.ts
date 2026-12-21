import type { IconPath } from "./api";
import { use } from "./style";

const NS = "http://www.w3.org/2000/svg";

/** A 24x24 line icon in the colour of the text around it. Decoration only: the control around it carries the name. */
export function icon(path: IconPath, size = 20): SVGSVGElement {
  use(`[aria-pressed=true]>.k-ic{fill:currentColor}`);
  const s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
  for (const [k, v] of Object.entries({ class: "k-ic", viewBox: "0 0 24 24", width: size, height: size, "aria-hidden": "true" })) s.setAttribute(k, String(v));
  p.setAttribute("d", path);
  s.append(p);
  return s;
}
const o = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

export const iClose = "M7 7l10 10M17 7L7 17";
export const iCheck = "M5.5 12.5l4 4 9-9.5";
export const iPlus = "M12 5.5v13M5.5 12h13";
export const iDown = "M7 10l5 5 5-5";
export const iMore = `${o(5.5, 12, 0.6)}${o(12, 12, 0.6)}${o(18.5, 12, 0.6)}`;
export const iGrip = `${o(9, 6.5, 0.5)}${o(15, 6.5, 0.5)}${o(9, 12, 0.5)}${o(15, 12, 0.5)}${o(9, 17.5, 0.5)}${o(15, 17.5, 0.5)}`;
export const iSearch = `${o(11, 11, 6)}M15.5 15.5L20 20`;
export const iWarn = "M12 4.5l8.5 15h-17zM12 10.5v4M12 17v.2";
export const iInfo = `${o(12, 12, 8.5)}M12 11.5v4.5M12 8v.2`;
export const iStar = "M12 4l2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8z";
export const iLink = "M10 14l4-4M9 9.5L6.8 11.7a3.7 3.7 0 0 0 5.3 5.3L14.3 14.8M15 14.5l2.2-2.2A3.7 3.7 0 0 0 11.9 7L9.7 9.2";
export const iRefresh = "M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9M19.5 4.5V9H15";
export const iTrash = "M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7M10.5 11v5M13.5 11v5";
export const iPeople = `${o(9, 8.5, 3)}M3.5 19c0-3 2.3-5 5.5-5s5.5 2 5.5 5M15.5 5.8a3 3 0 0 1 0 5.4M17.5 14.3c1.9.7 3 2.4 3 4.7`;
export const iPerson = `${o(12, 8.5, 3.5)}M5.5 20c0-3.6 2.7-6 6.5-6s6.5 2.4 6.5 6`;
export const iLock = "M7.5 11h9a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 18.5v-6A1.5 1.5 0 0 1 7.5 11zM8.5 11V8a3.5 3.5 0 0 1 7 0v3";
export const iPlay = "M8 5.5l10.5 6.5L8 18.5z";
export const iPin = "M9 4.5h6l-1 6 3 3H7l3-3zM12 13.5V20";
export const iGear = `${o(12, 12, 3)}M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6 6l2.1 2.1M15.9 15.9L18 18M18 6l-2.1 2.1M8.1 15.9L6 18`;
export const iPalette = `M12 3.5a8.5 8.5 0 1 0 0 17c1.5 0 2-1 1.5-2.2-.6-1.5.3-2.8 2-2.8h1.7c2 0 3.3-1.3 3.3-3.3C20.5 7.3 16.7 3.5 12 3.5z${o(8, 11, 0.5)}${o(11, 7.5, 0.5)}${o(15.5, 9, 0.5)}`;
export const iBolt = "M13 3.5L6 13.5h5l-1 7 7-10h-5z";
export const iServer = "M5.5 5h13a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM5.5 13h13a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1zM8 8v.1M8 16v.1";
