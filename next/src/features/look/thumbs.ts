/** Runs in Roblox's own world, as text: it may use nothing from outside. Roblox's page asks for headshots in the body of one request, POST
 *  thumbnails.roblox.com/v1/batch, with `includeBackground: true` and `includeProfileFrame: true` (read in its public scripts 2026-12-21).
 *  This drops the words in `drop`. Everything else passes as it was. */
export function plainPictures(drop: readonly string[]): void {
  const ours = (url: unknown) => /^(https:)?\/\/thumbnails\.roblox\.com\/v1\/batch(\?|$)/.test(String(url));
  const clean = <T>(body: T): T | string => {
    try {
      const list = JSON.parse(body as string) as Record<string, unknown>[], hit = list.filter((r) => drop.some((k) => r[k]));
      for (const r of hit) for (const k of drop) delete r[k];
      return hit.length ? JSON.stringify(list) : body;
    } catch { return body; }
  };
  const { fetch } = window, X = XMLHttpRequest.prototype, { open, send } = X, batches = new WeakSet<XMLHttpRequest>();
  window.fetch = (input, init) => fetch(input, init && ours(input) ? { ...init, body: clean(init.body) } as RequestInit : init);
  X.open = function (this: XMLHttpRequest, ...a: unknown[]) { batches[ours(a[1]) ? "add" : "delete"](this); return (open as (...a: unknown[]) => void).apply(this, a); } as typeof X.open;
  X.send = function (body) { send.call(this, batches.has(this) ? clean(body) : body); };
}
