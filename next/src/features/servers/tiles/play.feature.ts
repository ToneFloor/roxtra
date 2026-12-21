// "Quick play": a Play button on the game tile under the pointer (Home, Charts, Discover). One button for the whole page, moved along.
// The game is read from the tile at the press: Roblox reuses its tiles for other games. Nothing loads before the first tile is pointed at.
// A tile whose picture already has the Play of the tile buttons (catalog-buying) gets no second one.
import { h, type Feature, type Start } from "../../../core";
import { experience } from "../../../core/lookups";
import { enter } from "../../../ui";
import { tileHasPlay } from "../../catalog-buying/public";
import { join, shownThumb } from "../public";

const UNIT = 'li.game-card, li.grid-tile, div[id="collection-carousel-item"]', WIDE = "li.grid-tile";
const TITLE = ".game-card-name, [data-sdui-text].text-title-medium", LINK = 'a[href*="/games/"], a[href*="placeId="]';
const PICTURE = '.thumbnail-2d-container img, .game-card-thumb-container img, [data-testid="sdui-tile-image-container"] img';
export const feature: Feature = { on: "discover.quickPlay", pages: ["home", "charts"], when: { hover: UNIT } };

// :where() keeps Roblox's own emphasis classes in charge of the colour
const CSS = `:where([data-rx-qp]){position:relative}:where(.rx-qp){background:var(--rx-primary);color:var(--rx-on-primary)}
.rx-qp{display:none;position:absolute;z-index:4;box-sizing:border-box;margin:0;padding:0;border:0;border-radius:var(--rx-r1);font:600 13px/1 var(--rx-font);cursor:pointer;align-items:center;justify-content:center}
.rx-qp:hover{box-shadow:inset 0 0 0 99px rgb(0 0 0/.14)}.rx-qp:focus-visible{outline:2px solid var(--rx-text-strong);outline-offset:1px}
[data-rx-qp]:hover>.rx-qp,[data-rx-qp]:focus-within>.rx-qp{display:flex}`;

const link = (tile: Element) => tile.querySelector(LINK);
const placeOf = (tile: Element): number => { const m = /\/games\/(\d+)|[?&]placeId=(\d+)/.exec(link(tile)?.getAttribute("href") ?? ""); return Number(m?.[1] ?? m?.[2] ?? 0); };
const universeOf = (tile: Element): number => Number(/[?&]universeId=(\d+)/.exec(link(tile)?.getAttribute("href") ?? "")?.[1] ?? tile.querySelector("a.game-card-link[id]")?.id) || 0;

/** Under the title of a narrow tile, in the title's own columns. On a wide one over the foot of the picture, which stays put when the tile grows. */
function measure(tile: HTMLElement): Record<string, string> | null {
  // rectangles are in screen pixels; inside a zoomed row (Game card size) the button's own pixels are scaled by that zoom
  const z = (tile as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || 1, box = (el: Element) => { const r = el.getBoundingClientRect(); return { left: r.left / z, top: r.top / z, bottom: r.bottom / z, width: r.width / z, height: r.height / z }; };
  const t = box(tile), wide = tile.matches(WIDE), col = (wide ? tile.querySelector(".featured-game-icon-container, .thumbnail-2d-container, img") : null) ?? link(tile), c = col && box(col);
  if (!t.width) return null;
  const at = { left: `${c ? c.left - t.left : 0}px`, width: `${c?.width || t.width}px` };
  if (wide && c) { const high = Math.min(30, c.height); return { ...at, height: `${high}px`, top: `${c.bottom - t.top - high}px` }; }
  const stats = tile.querySelector('[data-testid="tile-footer-left"]')?.parentElement ?? tile.querySelector(".game-card-info");
  // a classic link wraps the numbers too: under it would be outside the row
  const top = Math.max(c && !col?.contains(stats) ? c.bottom - t.top : 0, stats ? box(stats).top - t.top : t.height - 28);
  return { ...at, top: `${top}px`, height: `${Math.min(30, Math.max(22, t.height - top))}px` };
}

export const start: Start = (ctx) => {
  ctx.style(CSS);
  const btn = h("button", { type: "button", class: "rx-qp bg-action-emphasis content-action-emphasis", title: "Start in any server" }, "Play");
  let tile: HTMLElement | null = null, universe = 0, found = 0;
  const fit = () => ctx.frame(() => tile && measure(tile), (at) => { if (at) Object.assign(btn.style, at); });
  const grow = new ResizeObserver(fit); // wide tiles grow under the pointer
  const drop = () => { grow.disconnect(); tile?.removeAttribute("data-rx-qp"); btn.remove(); tile = null; universe = found = 0; };
  ctx.undo(drop);

  function show(at: Element | null): void {
    const next = at?.closest<HTMLElement>(UNIT) ?? null;
    if (!next) return;
    const place = placeOf(next), uni = place ? 0 : universeOf(next);
    if (!place && !uni || tileHasPlay(ctx.get, next)) return drop();
    if (next !== tile || !btn.isConnected) { drop(); tile = next; next.setAttribute("data-rx-qp", ""); next.append(btn); grow.observe(next); void enter(btn, { from: "fade" }); fit(); }
    if (uni !== universe) { // also when Roblox put another game into the same tile
      universe = uni; found = 0;
      if (uni) void experience(ctx, uni).then((g) => { const id = Number(g?.["rootPlaceId"]); if (universe === uni && Number.isSafeInteger(id)) found = id; }, () => { if (universe === uni) universe = 0; });
    }
  }
  ctx.on(document, "pointerover", (e) => { if (e.pointerType !== "touch") show(e.target as Element | null); }, { passive: true });
  ctx.on(document, "focusin", (e) => { const at = e.target as Element | null; if (at !== btn && at?.matches?.(":focus-visible")) show(at); }, { passive: true }); // by keyboard; a finger never gets it
  ctx.on(document, "click", (e) => {
    if (e.target !== btn) return;
    e.preventDefault(); e.stopPropagation(); // never also the tile's link
    if (!tile || !e.isTrusted) return;
    const placeId = placeOf(tile) || (universeOf(tile) === universe ? found : 0);
    if (placeId) void join({ kind: "public", placeId }, { press: e, notice: { kind: "auto", title: tile.querySelector(TITLE)?.textContent ?? "", thumb: shownThumb(tile.querySelector<HTMLImageElement>(PICTURE)) } });
  }, { capture: true });
  ctx.watch(["discover.tileButtons", "discover.tilePlay"], drop);
  show(ctx.hit ?? null);
};
