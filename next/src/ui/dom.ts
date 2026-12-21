import type { Child } from "./api";

type Props = Record<string, unknown> | null;

/** Build an element. `on...` adds a listener, true and false set or drop an attribute, text is never read as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (typeof v === "function") el.addEventListener(k.slice(2), v as EventListener);
    else attr(el, k, v);
  }
  add(el, kids);
  return el;
}
export function attr(el: Element, k: string, v: unknown): void {
  if (v === null || v === undefined || v === false) el.removeAttribute(k);
  else el.setAttribute(k, v === true ? "" : String(v));
}
export function add(el: Node, kid: Child): void {
  if (kid === null || kid === undefined || kid === false) return;
  if (Array.isArray(kid)) for (const k of kid as readonly Child[]) add(el, k);
  else el.appendChild(kid instanceof Node ? kid : document.createTextNode(String(kid)));
}
let n = 0;
export const uid = (): string => `rx-${++n}`;
/** The focused element, through open and closed roots alike as long as `el` is inside the same one. */
export const focused = (el: Node): Element | null => (el.getRootNode() as Document | ShadowRoot).activeElement;
