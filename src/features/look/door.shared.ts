// The one thing the layout editor needs from the page: the menus must be tagged before the very first move, so that it glides.
export const door: { nav: (() => Promise<void>) | null; /** The mode a chosen look needs. After a change: `wear`. A worn pack decides alone. */ look: "" | "light" | "dark"; wear: (() => void) | null } = { nav: null, look: "", wear: null };
