// Point at a link to a player or a community, or reach it with the keyboard, and a card opens beside it. This file only waits and closes; the card is fetched
// with the first one. Reads only.
import type { Feature, Start } from "../../../core";
import { LINK, whoIn } from "./rules";

export const feature: Feature = { on: "peek.enabled", pages: "*", when: { hover: LINK } };

/** Roblox's own hover cards, menus and windows. A link inside one gets no card of ours. */
const NATIVE = "[class*='friend-tile-dropdown'],[data-testid*='friend-tile-dropdown'],[class*='friend-card-dropdown'],.popover,.rbx-popover-content,.popover-content,[data-radix-popper-content-wrapper],[role='dialog'],[role='tooltip'],[role='menu']";
const ours = (el: Element) => el.getRootNode() instanceof ShadowRoot || !!el.closest("[id^='rx-'],[class^='rx-'],[data-rx]");

export const start: Start = (ctx) => {
  type Card = import("./card").Card;
  let part: Promise<Card> | null = null, card: Card | null = null, link: HTMLElement | null = null, timer = 0, turn = 0, back = false;
  const wait = () => clearTimeout(timer);
  const watch = new MutationObserver(() => close()); // Roblox gives the same link to another person: never show the one before
  ctx.undo(() => { wait(); turn++; watch.disconnect(); card?.gone(); });
  const close = () => { wait(); watch.disconnect(); link = null; turn++; card?.close(); };
  const later = (ms: number, run: () => void) => { wait(); timer = window.setTimeout(run, ms); };
  const load = () => part ??= import("./card").then((m) => card = m.makeCard(ctx, NATIVE, ours, close)).catch((e) => { part = null; throw e; });

  const at = (e: Event) => {
    const path = e.composedPath(), a = path.find((n): n is HTMLElement => n instanceof HTMLElement && n.matches(LINK));
    return { inCard: !!card && path.includes(card.host), a };
  };
  const over = (a: HTMLElement, ms: number) => {
    if (a === link) { if (card?.isOpen()) wait(); return; }
    const mine = ours(a), who = whoIn(a.getAttribute("href"), { groups: ctx.get("peek.groups"), ours: mine, page: location.pathname });
    if (!who || (!mine && a.closest(NATIVE))) return leave();
    if (card?.isOpen()) close();
    link = a; watch.disconnect(); watch.observe(a, { attributeFilter: ["href"] });
    const now = ++turn;
    void load().catch(() => {}); // while the pointer rests
    later(ms, () => void load().then((c) => { if (now === turn && a.isConnected) c.open(a, who); }, () => {}));
  };
  const leave = () => { if (link) if (card?.isOpen()) later(350, close); else close(); }; // the way to the card can lead over the status dot or a gap

  const moved = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    const { inCard, a } = at(e);
    if (inCard) return wait();
    if (a) return over(a, ctx.get("peek.delay"));
    if (link && card?.isOpen() && card.inNative(e.clientX, e.clientY)) return close(); // into Roblox's own card: that one has the Join button
    leave();
  };
  const focused = (e: FocusEvent) => {
    if (back) return; // Escape put the focus back on the link: that must not open the card again
    const { inCard, a } = at(e);
    if (inCard) return wait();
    if (a?.matches(":focus-visible")) over(a, ctx.get("peek.delay")); else if (link && document.activeElement !== link) leave();
  };
  ctx.on(document, "pointerover", moved, { passive: true });
  ctx.on(document.documentElement, "pointerleave", leave);
  ctx.on(document, "focusin", focused);
  ctx.on(document, "pointerdown", (e) => { if (!at(e).inCard) close(); }, { capture: true, passive: true });
  ctx.on(document, "scroll", close, { capture: true, passive: true }); // also a list inside the page. Scrolling in the card itself stays in the card
  ctx.on(document, "keydown", (e) => {
    if (!link || !card?.isOpen()) return;
    if (e.key === "Escape") { const to = card.focused() ? link : null; e.preventDefault(); close(); back = true; to?.focus({ preventScroll: true }); back = false; }
    else if (e.key === "ArrowDown" && document.activeElement === link && card.enter()) e.preventDefault();
  }, { capture: true });
  ctx.url(close);
  ctx.watch(["peek.groups", "peek.outfits"], close);

  // the pointer or the focus that started us
  const hit = ctx.hit as HTMLElement | null;
  if (hit?.isConnected && (hit.matches(":hover") || hit.matches(":focus-visible"))) over(hit, ctx.get("peek.delay"));
};
