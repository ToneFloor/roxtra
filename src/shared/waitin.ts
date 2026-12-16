// Like waitFor, but watches only `root` (one container) and gives up after `ms`. For waits that may never end well
// (an element Roblox only draws for some items): a short, scoped observer instead of a long page-wide one.
export function waitIn<T extends Element>(root: Element, selector: string, ms: number): Promise<T | null> {
  const found = root.querySelector<T>(selector);
  if (found) return Promise.resolve(found);
  return new Promise((resolve) => {
    const done = (el: T | null) => { clearTimeout(t); mo.disconnect(); resolve(el); };
    const mo = new MutationObserver(() => { const el = root.querySelector<T>(selector); if (el) done(el); });
    const t = setTimeout(() => done(root.querySelector<T>(selector)), ms);
    mo.observe(root, { childList: true, subtree: true });
  });
}
