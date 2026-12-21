import type { Mount } from "./api";
import { h } from "./dom";
import { BASE, TOKENS } from "./tokens";

// One parsed sheet per CSS text, shared by every root on the page: 100 cards cost one parse.
const parsed = new Map<string, CSSStyleSheet>();
const kit: string[] = [];
const roots = new Set<WeakRef<ShadowRoot>>();

function adopt(root: ShadowRoot, css: string): void {
  try {
    let s = parsed.get(css);
    if (!s) { s = new CSSStyleSheet(); s.replaceSync(css); parsed.set(css, s); }
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, s];
  } catch { root.append(h("style", null, css)); } // Firefox refuses shared sheets from a content script
}

/** A component's own rules, added the first time that component is built. In a layer, so an area's `css` always wins. */
export function use(css: string): void {
  const text = `@layer base,kit;@layer kit{${css}}`;
  if (kit.includes(text)) return;
  kit.push(text);
  for (const ref of roots) { const r = ref.deref(); if (r) adopt(r, text); else roots.delete(ref); }
}

export function ensureTokens(): void {
  if (!document.getElementById("rx-tokens")) (document.head ?? document.documentElement).append(h("style", { id: "rx-tokens" }, TOKENS));
}

export const mount: Mount = (host, o = {}) => {
  ensureTokens();
  const root = host.attachShadow({ mode: o.closed ? "closed" : "open" });
  const ref = new WeakRef(root), off = new AbortController(), box = h("div", { class: "rx" });
  adopt(root, `@layer base,kit;@layer base{${BASE}}`);
  for (const css of kit) adopt(root, css);
  if (o.css) adopt(root, o.css);
  roots.add(ref);
  root.append(box);
  const destroy = () => { if (off.signal.aborted) return; off.abort(); roots.delete(ref); host.remove(); };
  if (o.signal?.aborted) destroy();
  o.signal?.addEventListener("abort", destroy, { once: true, signal: off.signal });
  return { host, box, signal: off.signal, destroy };
};
