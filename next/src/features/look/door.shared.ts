// The one thing the layout editor needs from the page: the menus must be tagged before the very first move, so that it glides.
export const door: { nav: (() => Promise<void>) | null } = { nav: null };
