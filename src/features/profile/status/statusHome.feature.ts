// A friend's status message on Home, above the tile you point at. Only while ROXTRA's hover card is off: with it on, the card shows the status itself.
import { h, type Feature, type Start } from "../../../core";
import { mask } from "../../../ui";
import { enter, exit, pageCss } from "../page.shared";
import { profileId } from "../person";
import { readStatus } from "../statusText";

const TILE = "#HomeContainer .friends-carousel-tile";
export const feature: Feature = { on: { all: ["profile.status", "profile.statusHome", { id: "peek.enabled", not: true }] }, pages: ["home"], when: { hover: TILE } };

export const start: Start = (ctx) => {
  pageCss(`.rx-say{position:fixed;z-index:1000;box-sizing:border-box;max-width:240px;padding:8px 12px;border-radius:var(--rx-r3);background:var(--rx-surface-2);box-shadow:var(--rx-shadow-2);color:var(--rx-text-strong);font:500 13px/18px var(--rx-font);overflow-wrap:anywhere;pointer-events:none}`);
  let over: Element | null = null, pop: HTMLElement | null = null, stop = () => {};
  const rest = (tile: Element | null) => {
    if (tile === over) return;
    stop(); over = tile;
    if (pop) { void exit(pop, { to: "fade" }); pop = null; }
    const uid = profileId(tile?.querySelector('a[href*="/users/"]')?.getAttribute("href"));
    if (tile && uid) stop = ctx.after(350, async () => { // a passing mouse costs no request
      const status = await readStatus(ctx, uid).catch(() => "");
      if (!status || pop || over !== tile || !tile.isConnected) return; // pop: the pointer went away and came back, and the first question was answered already
      const at = tile.getBoundingClientRect();
      document.body.append(pop = mask(h("div", { class: "rx-say", role: "status", style: { bottom: `${innerHeight - at.top + 8}px`, left: `${Math.max(8, Math.min(at.left, innerWidth - 256))}px` } }, status), "friends"));
      void enter(pop, { from: "up" });
    });
  };
  const at = (e: Event) => rest(e.target instanceof Element ? e.target.closest(TILE) : null);
  ctx.on(document, "pointerover", at, { passive: true });
  ctx.on(document, "focusin", at);
  ctx.on(document, "scroll", () => rest(null), { capture: true, passive: true });
  ctx.undo(() => pop?.remove());
  rest(ctx.hit?.closest(TILE) ?? null);
};
