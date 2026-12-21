// A tooltip with something private in it. Blurring an element does not blur its tooltip, so streamer mode takes the words away.
import { hides, type Part } from "../../../core";

/** The words are set when the pointer arrives, so a switch made after this was drawn counts too. */
export function tip<E extends HTMLElement>(el: E, part: Part, text: string): E {
  el.onpointerenter = () => { el.title = hides(part) ? "" : text; };
  return el;
}
