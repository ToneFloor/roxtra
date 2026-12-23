import type { Child } from "./api";

export { h } from "../core";
export function attr(el: Element, k: string, v: unknown): void {
  if (v === null || v === undefined || v === false) el.removeAttribute(k);
  else el.setAttribute(k, v === true ? "" : String(v));
}
export function add(el: Node, kid: Child): void {
  if (kid === null || kid === undefined || kid === false) return;
  if (Array.isArray(kid)) for (const k of kid as readonly Child[]) add(el, k);
  else el.appendChild(kid instanceof Node ? kid : document.createTextNode(String(kid)));
}
/** Where a scroll around `el` can be heard: the page doesn't hear what scrolls inside a window of ours. */
export const around = (el: Node): Node[] => { const at = el.getRootNode(); return at instanceof ShadowRoot ? [at, ...around(at.host)] : [at]; };
let n = 0;
export const uid = (): string => `rx-${++n}`;
/** The focused element, through open and closed roots alike as long as `el` is inside the same one. */
export const focused = (el: Node): Element | null => (el.getRootNode() as Document | ShadowRoot).activeElement;
