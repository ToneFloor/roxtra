// What other areas may import from the game pages. Types and tiny pure helpers only: nothing runs on import.
export { exactText } from "./logic/ago";
export { rarityLabel } from "./logic/rarity";

/** Roblox's data of game page `place`. After a move inside the page the old game's element can stand there a while: that one does not match. */
export const gameMeta = (place: number | null): string => `#game-detail-meta-data:is([data-place-id="${place}"],:not([data-place-id]))`;

/** The empty line in the overview strip for the playtime chip (`servers`). It exists only while `games.overview` is on:
 *  `ctx.place(chip, { at: PLAYTIME_SPOT, where: "last" })` puts the chip there, whichever of the two comes first. */
export const PLAYTIME_SPOT = "#rx-ov-pt";
