// Which list this page shows. Alone, because the button's file needs nothing else of the inventory.
import type { Mode } from "./categories";

/** /users/{id}/inventory and /users/{id}/favorites, also behind a language. Without an id it is `me`, whoever is logged in. */
export function parsePath(pathname: string, me: number | null = null): { uid: number; mode: Mode } | null {
  const m = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?users\/(?:(\d{1,15})\/)?(inventory|favorites)(?:\/|$)/i.exec(pathname), uid = Number(m?.[1] ?? me);
  return m && uid > 0 ? { uid, mode: m[2]!.toLowerCase() as Mode } : null;
}
