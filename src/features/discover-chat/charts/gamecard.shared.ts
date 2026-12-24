// Roblox's game cards on Charts and Discover, in every kind of markup. The only file that knows their selectors.
//  signed out: li.game-card > .game-card-container > a.game-card-link#<universe id>
//  a full list ("Top Trending"): LIST > .game-card-container > a.game-card-link#<universe id>, and an unseen one without a link at its end
//  signed in:  div#collection-carousel-item (the id repeats on every card) > ... > .sdui-game-tile > a.sdui-game-tile-primary
import type { Game } from "../public";
import { posId } from "../lists/clean";
import { readCount, readLink, readPercent } from "./rules";

export const LIST = ".game-sort-detail-container>.game-grid"; // the one of Continue lies deeper: nobody's own games are hidden or sorted by the rules of Charts
/** The same list while our tools (bar.feature.ts) do not stand above it yet. */
export const BARE = ".game-sort-detail-container:not(:has(>[data-rx-tools]))>.game-grid";
export const UNIT = `li.game-card,div[id="collection-carousel-item"],${LIST}>.game-card-container:not(.invisible)`;
/** The place a button can go: beside the link, never in it. */
export const HOST = ".game-card-container,.sdui-game-tile";
const isNew = (card: Element) => card.id === "collection-carousel-item";
const one = (card: Element, classic: string, signedIn: string) => card.querySelector<HTMLElement>(isNew(card) ? signedIn : classic);

export const linkOf = (card: Element) => one(card, "a.game-card-link", "a.sdui-game-tile-primary") as HTMLAnchorElement | null;
export const nameOf = (card: Element): string => {
  const el = one(card, ".game-card-name", "div[data-sdui-text].text-title-medium");
  return el?.getAttribute("title") || el?.textContent?.trim() || "";
};
export const ratingOf = (card: Element) => one(card, ".vote-percentage-label", '[data-testid="tile-footer-left"] span[data-sdui-text]');
/** Where a rating goes when the card has none. */
export const footerOf = (card: Element) => one(card, ".game-card-info", '[data-testid="tile-footer-left"]');
export const playersOf = (card: Element): number | null => readCount(one(card, ".playing-counts-label", '[data-testid="tile-footer-right"] span[data-sdui-text]')?.textContent);
export const percentOf = (card: Element): number | null => readPercent(ratingOf(card)?.textContent);
export function universeOf(card: Element): number | null {
  const a = linkOf(card);
  const id = isNew(card) ? null : a?.id;
  return a ? posId(id) ?? readLink(id, a.href).universeId : null; // the id says it: no address to take apart for each of 200 cards
}
/** Read when the user presses: Roblox puts other games into cards that are already there. */
export function gameOf(card: Element): Game | null {
  const a = linkOf(card), universeId = universeOf(card), placeId = a ? readLink(null, a.href).placeId : null;
  return universeId && placeId ? { universeId, placeId, name: nameOf(card) } : null;
}
