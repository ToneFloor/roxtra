// "No backgrounds" and "no frames" on headshots, the part in Roblox's own world. Roblox's page asks for them in the body of one request,
// POST thumbnails.roblox.com/v1/batch, as `includeBackground: true` and `includeProfileFrame: true` (read in its public scripts 2026-12-21).
// This drops those two. Everything else passes as it was. Off, it reads one key and ends.
// Derived from RoValra (GPL-3.0) @4c2206d, https://github.com/NotValra/RoValra: xhr/intercept.js. Modified for ROXTRA.
import type { Early } from "../../core/types";
export const early: Early = { pages: "*", world: "MAIN" };

export function run(): void {
  const KEY = "rx.thumbs"; // from thumbs.feature.ts, for one page: it writes it again on every page while a switch is on
  let drop: string[] = [];
  try { drop = (localStorage.getItem(KEY) ?? "").split(" ").filter(Boolean); localStorage.removeItem(KEY); } catch { /* storage is blocked */ }
  if (!drop.length) return;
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
