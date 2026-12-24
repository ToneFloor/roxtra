/** The texts in an element, one per line, without the parts to leave out: words and numbers of neighbours never run together. */
export const texts = (el: Node, without: (part: Element) => boolean): string =>
  [...el.childNodes].map((n) => (n.nodeType === 3 ? n.nodeValue ?? "" : n.nodeType === 1 && !without(n as Element) ? texts(n, without) : "")).join("\n");
