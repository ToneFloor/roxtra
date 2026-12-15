import { shared } from "./shared";
import { ensureTheme } from "./theme";

type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, unknown> | null;

/** Tiny hyperscript. Text children are always text nodes, never HTML (no injection). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, attrs?: Attrs, ...kids: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = String(v);
      else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      else el.setAttribute(k, v === true ? "" : String(v));
    }
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

/** Create or update `<style id>`. Empty CSS never creates a node (an existing one is emptied). */
export function injectStyle(id: string, css: string): HTMLStyleElement | null {
  let el = document.getElementById(id) as HTMLStyleElement | null;
  if (!el) {
    if (!css) return null;
    ensureTheme(); // ROXTRA tokens (theme.ts), once per page, before the first feature stylesheet
    el = document.createElement("style");
    el.id = id;
    (document.head ?? document.documentElement).append(el);
  }
  if (el.textContent !== css) el.textContent = css;
  return el;
}

/** Resolve when `selector` exists (null after `timeoutMs`). Every waiter of every Roxtra bundle on the page shares ONE
 *  document observer (shared.ts), which disconnects as soon as no waiters remain. */
export function waitFor<T extends Element>(selector: string, timeoutMs = 15000): Promise<T | null> {
  const found = document.querySelector<T>(selector);
  if (found) return Promise.resolve(found);
  const W = shared().waits;
  return new Promise((resolve) => {
    const w = {
      sel: selector,
      done: (el: Element | null) => { clearTimeout(t); W.list.delete(w); if (!W.list.size) { W.obs?.disconnect(); W.obs = null; } resolve(el as T | null); },
    };
    const t = setTimeout(() => w.done(null), timeoutMs);
    W.list.add(w);
    if (!W.obs) {
      W.obs = new MutationObserver(() => {
        for (const x of [...W.list]) { const el = document.querySelector(x.sel); if (el) x.done(el); }
      });
      W.obs.observe(document.documentElement, { childList: true, subtree: true });
    }
  });
}
