// The CSS for rows of games on Home and Charts: the size of the cards, and no sliding sideways by accident.
/** Compact: a fifth smaller, so a row of five has room for a sixth and the text stays readable. Large: as much bigger. */
export const CARD_ZOOM: Readonly<Record<string, number>> = { compact: .8, large: 1.2 };

export function listCss({ size, lock }: { size: string; lock: boolean }): string {
  const zoom = Object.hasOwn(CARD_ZOOM, size) ? `[data-rx-gl]{zoom:${CARD_ZOOM[size]}}` : "";
  // hidden, not clip: Roblox's arrows still scroll it by script. The second: a swipe over it is not the browser's "back"
  return zoom + (lock ? "[data-rx-lock]{overflow-x:hidden!important;overscroll-behavior-x:none!important}" : "");
}
