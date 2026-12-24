/** The invite, if it belongs to the page that is open. Pure. */
export function inviteFor(full: string, here: { origin: string; pathname: string }): { code: string; placeId: number; href: string } | null {
  if (!URL.canParse(full)) return null;
  const u = new URL(full), code = u.searchParams.get("privateServerLinkCode") ?? "", placeId = Number(/\/games\/(\d+)/i.exec(u.pathname)?.[1]) || 0;
  return code && placeId && u.origin === here.origin && u.pathname === here.pathname ? { code, placeId, href: u.href } : null;
}
