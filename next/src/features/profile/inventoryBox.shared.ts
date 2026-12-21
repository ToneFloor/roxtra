// What the Inventory header (at the page's start) and its content (loaded on opening) say to each other.
export const box: { /** Tab and outfit from a link: "#rx-outfits", "#rx-outfit-5". */ link: { outfit: number | null } | null; /** Set by the content once it is there. */ fold: ((open: boolean) => void) | null } = { link: null, fold: null };
