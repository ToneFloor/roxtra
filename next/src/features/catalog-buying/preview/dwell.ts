// "Somebody means this card": the pointer rests on it, or the focus is on it. Leaving, another item in the card, a hidden tab: over.
export type DwellIO = { still(): boolean; run(card: HTMLElement, link: HTMLAnchorElement, ac: AbortController): void };
export const DWELL_MS = 350;
const LINK = 'a[href*="/catalog/"],a[href*="/bundles/"]';

export function createDwell(cards: string, io: DwellIO) {
  let active: AbortController | null = null;
  const stop = () => { active?.abort(); active = null; };
  return {
    stop,
    enter(e: Event): void {
      if (document.hidden || io.still() || !(e.target instanceof Element) || (e as PointerEvent).pointerType === "touch") return;
      const card = e.target.closest<HTMLElement>(cards), from = (e as PointerEvent).relatedTarget;
      if (!card || (from instanceof Element && card.contains(from))) return;
      const link = card.matches("a") ? card as HTMLAnchorElement : card.querySelector<HTMLAnchorElement>(LINK);
      if (!link) return;
      stop();
      const ac = active = new AbortController(), { signal } = ac, href = link.href;
      card.addEventListener(e.type === "focusin" ? "focusout" : "pointerleave", stop, { signal });
      for (const t of ["pagehide", "hashchange", "blur"]) window.addEventListener(t, stop, { signal });
      document.addEventListener("visibilitychange", stop, { signal });
      const timer = setTimeout(() => {
        if (!card.isConnected || link.href !== href || !card.contains(link) || card.querySelector(".catalog-item-card-animated-thumbnail-visible")) return ac.abort();
        io.run(card, link, ac);
      }, DWELL_MS);
      signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
    },
  };
}
