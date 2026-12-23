// A row of ours in Roblox's left menu: a copy of one of its own, so size, hover, focus and the tiny menu are right in every theme.
import { icon, type IconPath } from "../../../ui";

/** One of Roblox's rows with an icon and a name. Not the one with your own name, which holds more. */
export const isRow = (li: Element) => li.querySelectorAll(":scope>a>span").length > 1 && !li.querySelector(":scope>a>div:not([role=presentation])");

export function rowLike(model: Element, path: IconPath, label: string): { li: HTMLElement; a: HTMLAnchorElement } {
  const li = model.cloneNode(true) as HTMLElement, a = li.querySelector("a")!, [pic, name, ...rest] = a.querySelectorAll<HTMLElement>(":scope>span");
  for (const x of [li, ...li.querySelectorAll("*")]) for (const at of [...x.attributes]) if (at.name === "id" || at.name === "title" || at.name === "aria-current" || at.name.startsWith("data-rx")) x.removeAttribute(at.name);
  for (const x of rest) x.remove(); // a count belongs to the row it was copied from
  const svg = icon(path, 24);
  svg.setAttribute("style", "display:block;margin:auto;fill:none;stroke:currentColor;stroke-width:2;stroke-linejoin:round");
  pic?.replaceChildren(svg);
  pic?.style.setProperty("background", "none");
  if (name) name.textContent = label; else a.textContent = label;
  return { li, a };
}
