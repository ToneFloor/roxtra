// Where things are on Roblox's Home page.
import { userIdFromHref } from "./row-model";

export const FRIENDS = ".game-home-page-container .friend-carousel-container";
export const ROW = "#HomeContainer .react-friends-carousel-container";
/** "…-container" or "…-container-not-full", with a changing end. */
export const LIST = '[class*="friends-carousel-list-container"]';
export const TILE = ".friends-carousel-tile";
export const LABELS = '[data-testid="friends-carousel-tile-labels"]';
export const LINK = /* @__PURE__ */ [ROW, TILE, 'a.avatar-card-link[href*="/users/"]'].join(" ");
export const linkId = (a: Element): number => userIdFromHref(a.getAttribute("href") ?? "") ?? 0;
/** Roblox wraps each tile in a plain div. That one is the list's own child, so CSS `order` works on it and not on the tile. */
export const wrapOf = (tile: Element): HTMLElement | null => tile.closest<HTMLElement>(`${LIST} > *`);
/** The line under a friend: one row of name, two of status. Kept free from the start, so nothing below moves when they arrive. */
export const metaHeight = (names: boolean, status: boolean): number => (names ? 16 : 0) + (status ? 32 : 0);
