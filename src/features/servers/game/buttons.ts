// The Play box on a game page, and small icons for buttons that stand in Roblox's own row. No kit: this loads with the page.
export const PLAY_BOX = "#game-details-play-button-container";

/** Roblox's Play and nothing else in that box: not a Buy button, not a waiting list. When in doubt the click stays Roblox's. */
export function isPlay(b: { className: string; dataset: Readonly<Record<string, string | undefined>>; textContent: string | null; innerHTML: string }): boolean {
  const name = `${b.className} ${b.dataset["testid"] ?? ""}`;
  return /play/i.test(name) && !/buy|purchase|robux/i.test(name + b.innerHTML) && !/\d/.test(b.textContent ?? "");
}
const SVG = "http://www.w3.org/2000/svg";
function icon(draw: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg"), path = document.createElementNS(SVG, "path");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: "20", height: "20", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(k, v);
  path.setAttribute("d", draw); svg.append(path);
  return svg;
}
export const chevron = () => icon("m6 9 6 6 6-6");
export const dice = () => icon("M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3ZM8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01");
