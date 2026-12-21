// ROXTRA's mark: a tilted tile with a pyramid of bricks.
const NS = "http://www.w3.org/2000/svg";
const TILE = { x: "7", y: "7", width: "50", height: "50", rx: "12", transform: "rotate(-10 32 32)" }, BRICKS = [[27, 15], [21, 27], [33, 27], [15, 39], [27, 39], [39, 39]] as const;
export function logo(size: number): SVGSVGElement {
  const s = document.createElementNS(NS, "svg");
  const rect = (o: Record<string, string>, fill: string) => { const r = document.createElementNS(NS, "rect"); for (const [k, v] of Object.entries(o)) r.setAttribute(k, v); r.style.fill = fill; s.append(r); };
  for (const [k, v] of [["viewBox", "0 0 64 64"], ["width", size], ["height", size], ["aria-hidden", "true"]] as const) s.setAttribute(k, String(v));
  s.style.flex = "none";
  rect(TILE, "var(--rx-brand,light-dark(#c8161d,#ff6b63))");
  for (const [x, y] of BRICKS) rect({ x: String(x), y: String(y), width: "10", height: "10" }, "var(--rx-on-brand,light-dark(#fff,#121215))");
  return s;
}
