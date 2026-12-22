// What other areas may import from the game pages. Types and tiny pure helpers only: nothing runs on import.
export { agoText, exactText } from "./logic/ago";

/** The empty line in the overview strip for the playtime chip (`servers`). It exists only while `games.overview` is on:
 *  `ctx.place(chip, { at: PLAYTIME_SPOT, where: "last" })` puts the chip there, whichever of the two comes first. */
export const PLAYTIME_SPOT = "#rx-ov-pt";
