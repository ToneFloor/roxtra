import { shared } from "./shared";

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
    // Features can wait for the same host with different deadlines. Query it once per mutation batch.
    const group = W.list.get(selector) ?? new Set();
    W.list.set(selector, group);
    const done = (el: Element | null) => {
      clearTimeout(t);
      group.delete(done);
      if (!group.size) W.list.delete(selector);
      if (!W.list.size) { W.obs?.disconnect(); W.obs = null; }
      resolve(el as T | null);
    };
    const t = setTimeout(() => done(null), timeoutMs);
    group.add(done);
    if (!W.obs) {
      W.obs = new MutationObserver((records) => {
        // Text updates and removals can affect :empty or adjacent siblings, but cannot add a host.
        const added = records.some(({ addedNodes }) => {
          for (const node of addedNodes) if (node.nodeType === 1) return true;
          return false;
        });
        for (const [sel, waiters] of W.list) {
          if (!added && !/[:+]/.test(sel)) continue;
          const el = document.querySelector(sel);
          if (el) for (const finish of waiters) finish(el);
        }
      });
      W.obs.observe(document.documentElement, { childList: true, subtree: true });
    }
  });
}

const closing = new WeakMap<Element, () => void>(); // element -> cancel() while its exit animation runs

function exitMs(el: Element): number {
  const cs = getComputedStyle(el);
  const t = (v: string) => v.split(',').map((x) => (x.trim().endsWith('ms') ? parseFloat(x) : parseFloat(x) * 1000) || 0);
  const d = t(cs.transitionDuration), dl = t(cs.transitionDelay);
  let m = 0;
  for (let i = 0; i < d.length; i++) m = Math.max(m, d[i] + (dl[i % dl.length] || 0));
  return m;
}

/** Animated exit for a ROXTRA UI root (panel, modal, popover, toast, card). Adds `rx-closing` (theme.ts: opacity + small
 *  translate/scale on the exit easing), then removes the element (`remove: true`) or sets `hidden` once the transition ended
 *  (`transitionend`, or a timeout equal to the measured exit duration). Instant when the exit duration is 0 (the
 *  prefers-reduced-motion media query zeroes --rx-dur-*, the perf.reduceMotion setting forces ~0 ms on every transition),
 *  when the element is not rendered, or already detached. Safe to call twice (the second call is ignored). Never blocks:
 *  the element is pointer-events:none while it leaves, and everything the caller does next runs immediately.
 *  `backdrop: true` fades the root only and animates its first child (a modal inside its scrim). `done` runs after the exit. */
export function closeAnimated(el: HTMLElement | null | undefined, opts: { remove?: boolean; backdrop?: boolean; done?: () => void } = {}): void {
  if (!el || closing.has(el)) return;
  const finish = () => {
    closing.delete(el);
    el.classList.remove('rx-closing', 'rx-closing-bd');
    if (opts.remove) el.remove(); else el.hidden = true;
    opts.done?.();
  };
  if (!el.isConnected || el.hidden || !el.getClientRects().length) return finish();
  let t = 0, over = false;
  const end = () => { if (over) return; over = true; clearTimeout(t); el.removeEventListener('transitionend', onEnd); finish(); };
  const onEnd = (e: Event) => { if (e.target === el && (e as TransitionEvent).propertyName === 'opacity') end(); };
  // the entry animation (rx-pop-in, `both`) still pins opacity/transform when it has ended: drop it and flush the style, or the exit's opacity would jump instead of transition
  for (const a of el.getAnimations()) if ('animationName' in a) a.cancel();
  void el.offsetWidth;
  el.classList.add('rx-closing');
  if (opts.backdrop) el.classList.add('rx-closing-bd');
  const ms = exitMs(el);
  if (ms <= 1) return end();
  closing.set(el, () => { over = true; clearTimeout(t); el.removeEventListener('transitionend', onEnd); closing.delete(el); el.classList.remove('rx-closing', 'rx-closing-bd'); });
  el.addEventListener('transitionend', onEnd);
  t = window.setTimeout(end, ms + 40);
}

/** Show a hidden element again; cancels a pending closeAnimated on it (a quick reopen must not be hidden by the old exit). */
export function reopen(el: HTMLElement): void {
  closing.get(el)?.();
  el.hidden = false;
}

/** Run `fn` (debounced) whenever `root`'s subtree changes. Scoped to one list, never the page. */
export function watchList(root: Element, fn: () => void, ms = 200, attributeFilter?: string[]): MutationObserver {
  let t = 0;
  const mo = new MutationObserver(() => { clearTimeout(t); t = window.setTimeout(fn, ms); });
  mo.observe(root, { childList: true, subtree: true, attributeFilter });
  return mo;
}

