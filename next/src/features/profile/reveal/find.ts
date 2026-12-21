// Which friend cards Roblox shows as deleted or blank. Only looks; changes nothing.
import { isDeletedLabel, isPlaceholderSrc, profileId } from "../person";

/** Home tiles and the cards of the Friends page. */
export const CARDS = ".friends-carousel-tile,.avatar-card,.friend-tile";
/** What Roblox changes when it uses a card again for someone else. We never change these on Roblox's own nodes. */
export const WATCHED = ["src", "href", "id"] as const;
export type Hit = {
  id: number; name: HTMLElement; pictures: HTMLImageElement[];
  /** sure: Roblox says "Account Deleted". maybe: only the grey picture. ask: a card without link or name, so Roblox must tell if it is a ban. */
  why: "sure" | "maybe" | "ask";
  /** A card of the Friends page, which has no link of its own when the account is gone. */
  bare: boolean;
};
export function inspect(card: Element): Hit | null {
  if (card.parentElement?.closest(CARDS)) return null; // a part of a card we already look at
  const links = [...card.querySelectorAll<HTMLAnchorElement>('a[href*="/users/"]:not([class*=rx-rv])')], id = links.map((a) => profileId(a.getAttribute("href"))).find((n) => n) ?? null;
  const pictures = [...card.querySelectorAll<HTMLImageElement>("img:not([class*=rx-rv])")], grey = pictures.filter((i) => isPlaceholderSrc(i.getAttribute("src")));
  if (id) {
    const name = card.querySelector<HTMLElement>('[data-testid="friends-carousel-tile-labels"] .text-truncate-end,.avatar-name:not([class*=rx-rv])') ?? links.find((a) => !a.querySelector("img") && a.textContent?.trim());
    const sure = isDeletedLabel(name?.textContent);
    return name && (sure || grey.length) ? { id, name, pictures: grey.length ? grey : pictures.slice(0, 1), why: sure ? "sure" : "maybe", bare: false } : null;
  }
  const own = /^[1-9]\d{0,14}$/.test(card.id) ? Number(card.id) : null, name = card.querySelector<HTMLElement>(".avatar-name:not([class*=rx-rv])");
  if (!own || !name) return null;
  const sure = isDeletedLabel(name.textContent), blank = /^unavailable$/i.test(name.textContent?.trim() ?? "") && /^@unavailable$/i.test(card.querySelector(".avatar-card-label")?.textContent?.trim() ?? "") && !!card.querySelector(".avatar-card-container.disabled");
  return sure || blank || grey.length ? { id: own, name, pictures: grey.length ? grey : pictures.slice(0, 1), why: sure ? "sure" : "ask", bare: true } : null;
}
