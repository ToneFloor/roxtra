// Which links open a hover card, and where the card may stand. Rules only.
import { id } from "../data/read";

export const LINK = "a[href*='/users/'],a[href*='/communities/'],a[href*='/groups/']";
/** Same answers as `groupIdOf` of communities (the test compares them); its file is only fetched for a community's card. */
const groupIn = (href: string | null): number | null => id(Number(/^(?:https?:\/\/(?:[\w-]+\.)*roblox\.com)?(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(?:communities|groups)\/(\d{1,15})(?:[/?#]|$)/i.exec(href ?? "")?.[1]));
export type Who = { readonly kind: "player" | "community"; readonly id: number };
/** `ours`: the link is in one of ROXTRA's own lists. `page`: the path of this page. Whoever it belongs to, a person or a community, needs no card there. */
export function whoIn(href: string | null, o: { groups: boolean; ours: boolean; page: string }): Who | null {
  const user = id(Number(/^[^?#]*\/users\/(\d{1,15})(?:\/profile)?\/?(?:[?#]|$)/.exec(href ?? "")?.[1])); // their profile, not their trade window, inventory or friends
  if (user) return user === id(Number(/\/users\/(\d{1,15})(?:\/|$)/.exec(o.page)?.[1])) ? null : { kind: "player", id: user };
  const group = groupIn(href);
  return group && o.groups && !o.ours && group !== groupIn(o.page) ? { kind: "community", id: group } : null;
}

export type Box = { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };
const EDGE = 8, GAP = 8;
export const meets = (a: Box, b: Box): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
/** Below the link, or above it when there is no room. Beside Roblox's own cards when they are open. null: no free place, so the card hides. */
export function placeFor(link: Box, size: { w: number; h: number }, view: { w: number; h: number }, taken: readonly Box[]): { left: number; top: number } | null {
  const x = (v: number) => Math.max(EDGE, Math.min(v, view.w - size.w - EDGE)), y = (v: number) => Math.max(EDGE, Math.min(v, view.h - size.h - EDGE));
  const below = link.bottom + GAP, first = { left: x(link.left), top: below + size.h > view.h - EDGE ? Math.max(EDGE, link.top - size.h - GAP) : below };
  if (!taken.length) return first;
  const all = { left: Math.min(...taken.map((t) => t.left)), top: Math.min(...taken.map((t) => t.top)), right: Math.max(...taken.map((t) => t.right)), bottom: Math.max(...taken.map((t) => t.bottom)) };
  const top = Math.min(link.top, all.top);
  return [first, { left: all.right + GAP, top }, { left: all.left - size.w - GAP, top }, { left: link.left, top: Math.max(link.bottom, all.bottom) + GAP }, { left: link.left, top: top - size.h - GAP }]
    .map((s) => ({ left: x(s.left), top: y(s.top) }))
    .find((s) => !taken.some((t) => meets({ ...s, right: s.left + size.w, bottom: s.top + size.h }, t))) ?? null;
}
