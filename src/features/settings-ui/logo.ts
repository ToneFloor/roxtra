// ROXTRA's mark: a tilted tile with a pyramid of bricks. And the way the header draws its icons, without the kit. Short: it counts at page start.
const NS = "http://www.w3.org/2000/svg";
export function svg(d: string, size: number, cls: string | null = null, box = "0 0 24 24"): SVGSVGElement {
  const s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
  for (const [k, v] of Object.entries({ viewBox: box, width: size, height: size, "aria-hidden": "true", class: cls })) if (v !== null) s.setAttribute(k, String(v));
  p.setAttribute("d", d); p.setAttribute("fill-rule", "evenodd"); s.append(p);
  return s;
}
/** The tile is 50 wide with corners of 12, a brick is 10. */
const TILE = "M19 7h26a12 12 0 0 1 12 12v26a12 12 0 0 1-12 12H19A12 12 0 0 1 7 45V19A12 12 0 0 1 19 7z";
const BRICKS = "M27 15h10v10H27zM21 27h10v10H21zM33 27h10v10H33zM15 39h10v10H15zM27 39h10v10H27zM39 39h10v10H39z";
export function logo(size: number): SVGSVGElement {
  const s = svg(TILE, size, null, "0 0 64 64"), tile = s.firstChild as SVGElement, bricks = tile.cloneNode() as SVGElement;
  tile.setAttribute("transform", "rotate(-10 32 32)");
  tile.style.fill = "var(--rx-brand,light-dark(#c8161d,#ff6b63))";
  bricks.setAttribute("d", BRICKS);
  bricks.style.fill = "var(--rx-on-brand,light-dark(#fff,#121215))";
  s.style.flex = "none"; s.append(bricks);
  return s;
}
