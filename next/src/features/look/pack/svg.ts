// SVG icons of a theme pack, rebuilt from an allow-list: what isn't on it never reaches the page. Needs a page (DOMParser), so not for the worker.
import { LIMITS } from "./css";

const NS = "http://www.w3.org/2000/svg", XLINK = "http://www.w3.org/1999/xlink", HEAD = "data:image/svg+xml;base64,";
const TAGS = new Set("svg g path circle ellipse rect line polyline polygon defs lineargradient radialgradient stop clippath mask title desc symbol use".split(" "));
const ATTRS = new Set(("viewbox width height x y x1 y1 x2 y2 cx cy r rx ry d points fill fill-rule fill-opacity clip-rule stroke stroke-width stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset stroke-opacity opacity transform id offset stop-color stop-opacity gradientunits gradienttransform" +
  " spreadmethod fx fy fr clip-path mask maskunits maskcontentunits clippathunits preserveaspectratio href xlink:href vector-effect shape-rendering color display visibility patternunits").split(" "));
/** A real icon has a few dozen elements, 3 to 5 deep. */
const MAX_NODES = 1000, MAX_DEPTH = 32, MAX_USES = 32;

/** url() may only point into the icon itself. No scheme, no escape. */
function badValue(name: string, v: string): boolean {
  const s = v.toLowerCase().replace(/[\s\u0000-\u001f]+/g, "");
  if (/javascript:|vbscript:|data:|expression\(|@import|\\/.test(s)) return true;
  if (name === "href" || name === "xlink:href") return !/^#[\w-]+$/.test(v.trim());
  return [...s.matchAll(/url\(([^)]*)\)/g)].some((m) => !/^['"]?#[\w-]+['"]?$/.test(m[1]!));
}
/** A <use> may only show something that holds no <use> itself, so nothing can grow without end. */
function limitUses(root: Element): void {
  const ids = new Map<string, Element>();
  for (const e of [root, ...root.getElementsByTagName("*")]) { const id = e.getAttribute("id"); if (id && !ids.has(id)) ids.set(id, e); }
  let kept = 0;
  const drop = [...root.getElementsByTagNameNS(NS, "use")].filter((u) => {
    const ref = (u.getAttribute("href") ?? u.getAttributeNS(XLINK, "href") ?? "").trim(), to = ref.startsWith("#") ? ids.get(ref.slice(1)) : undefined;
    return !to || to.localName === "use" || to.getElementsByTagNameNS(NS, "use").length > 0 || ++kept > MAX_USES;
  });
  for (const u of drop) u.remove();
}

const clean = (src: string, max: number): string | null => {
  if (!src.trim() || src.length > max || /<!doctype|<!entity|<\?xml-stylesheet/i.test(src)) return null;
  const doc = new DOMParser().parseFromString(src.trim(), "image/svg+xml"), from = doc.documentElement;
  if (from?.namespaceURI !== NS || from.localName !== "svg" || doc.getElementsByTagName("parsererror").length) return null;
  const out = document.implementation.createDocument(NS, "svg", null), root = out.documentElement;
  let count = 0;
  /** false: too deep or too many, refused as a whole. */
  const copy = (a: Element, b: Element, depth: number): boolean => {
    if (depth > MAX_DEPTH || ++count > MAX_NODES) return false;
    for (const { name, value } of a.attributes) {
      const n = name.toLowerCase();
      if (!ATTRS.has(n) || badValue(n, value)) continue;
      if (n === "xlink:href") b.setAttributeNS(XLINK, n, value); else b.setAttribute(name, value);
    }
    for (const c of a.childNodes) {
      if (c.nodeType === 3 && (a.localName === "title" || a.localName === "desc")) b.append(out.createTextNode(c.nodeValue ?? ""));
      if (!(c.nodeType === 1 && (c as Element).namespaceURI === NS && TAGS.has((c as Element).localName.toLowerCase()))) continue; // script, style, foreignObject, image, a, animate, comments
      const kid = out.createElementNS(NS, (c as Element).localName);
      b.append(kid);
      if (!copy(c as Element, kid, depth + 1)) return false;
    }
    return true;
  };
  if (!copy(from, root, 0)) return null;
  limitUses(root);
  if (!root.hasAttribute("viewBox") && !root.hasAttribute("viewbox")) root.setAttribute("viewBox", `0 0 ${parseFloat(root.getAttribute("width") ?? "") || 24} ${parseFloat(root.getAttribute("height") ?? "") || 24}`);
  return HEAD + btoa(String.fromCharCode(...new TextEncoder().encode(new XMLSerializer().serializeToString(root)).values()));
};
/** An SVG as text becomes a data: address. Null: broken, too big, or nothing safe left. */
export const sanitizeSvg = (src: unknown): string | null => typeof src === "string" ? clean(src, LIMITS.svg) : null;

/** The text inside an address sanitizeSvg made, for a pack file. Null for anything else. */
export function svgText(url: unknown): string | null {
  if (typeof url !== "string" || url.length > LIMITS.svg * 4 || !url.startsWith(HEAD)) return null;
  try { return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(url.slice(HEAD.length)), (c) => c.charCodeAt(0))); } catch { return null; }
}
/** An address from a saved or exported pack: taken apart and cleaned again, never trusted. A little longer than the source it came from. */
export const recleanSvg = (url: string): string | null => { const text = svgText(url); return text === null ? null : clean(text, LIMITS.svg * 2); };
