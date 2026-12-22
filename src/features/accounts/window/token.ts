// The window's frame gets a secret from our script on the page (switcher.feature.ts). Only the first good one counts, only from the window
// right above, and only when that window is www.roblox.com itself. Anywhere else this frame asks the worker nothing.
export const WWW = "https://www.roblox.com";
type Place = { parent: unknown; top: unknown; self: unknown; ancestors?: ArrayLike<string>; listen(run: (e: { source: unknown; origin: string; data: unknown }) => void): void };

/** false: this page is not in our window. */
export function frameToken(p: Place, got: (token: string) => void): boolean {
  if (p.parent === p.self || p.parent !== p.top || (p.ancestors && (p.ancestors.length !== 1 || p.ancestors[0] !== WWW))) return false;
  let done = false;
  p.listen((e) => {
    const d = e.data as { rxAcct?: unknown; token?: unknown } | null;
    if (done || e.source !== p.parent || e.origin !== WWW || d?.rxAcct !== 1 || typeof d.token !== "string" || !/^[0-9a-f]{32}$/.test(d.token)) return;
    done = true; got(d.token);
  });
  return true;
}
