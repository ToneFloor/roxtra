// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by ROXTRA's GPL grant.
// src/main-1.js:111771-111823 (GameCardSize, LockScroll).
export const CARD_ZOOM: Readonly<Record<string, number>> = { compact: 0.82, large: 1.18 };

/** Rows and their scrollers are tagged. A locked row still moves with Roblox's arrows, just not under a swipe or a tilt wheel. */
export function listCss(o: { size: string; lock: boolean }): string {
  const z = CARD_ZOOM[o.size];
  return (z ? `[data-rx-gl]{zoom:${z}}` : "") + (o.lock ? "[data-rx-lock]{overflow-x:hidden!important;overscroll-behavior-x:none!important}" : "");
}
