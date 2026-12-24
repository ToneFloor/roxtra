// "Quick play": a Play button on the game tile under the pointer (Home, Charts, Discover, game pages, community pages, profiles, Favorites). One button for the whole page, moved along.
// The game is read from the tile at the press: Roblox reuses its tiles for other games. Nothing loads before the first tile is pointed at.
// A tile whose picture already has the Play of the tile buttons (catalog-buying) gets no second one.
import { h, type Feature, type Start } from "../../../core";
import { experience } from "../../../core/lookups";
import { viewer } from "../../../core/net";
import { enter, icon, oops, pageCss } from "../../../ui";
import { iLock } from "../../../ui/icons";
import { TILE, tileHasPlay } from "../../catalog-buying/public";
import { join, shownThumb } from "../public";

const UNIT = TILE, WIDE = "li:is(.grid-tile,.event-tile),.featured-grid-item-container";
const TITLE = ".game-card-name, .item-card-name, [data-sdui-text].text-title-medium", LINK = 'a[href*="/games/"], a[href*="placeId="]';
const PICTURE = '.thumbnail-2d-container img, .game-card-thumb-container img, [data-testid="sdui-tile-image-container"] img';
export const feature: Feature = { on: "discover.quickPlay", pages: ["home", "charts", "communities", "profile", "inventory", "game"], when: { hover: UNIT } };

// :where() keeps Roblox's own emphasis classes in charge of the colour
const CSS = `:where([data-rx-qp]){position:relative}:where(.rx-qp){background:var(--rx-primary);color:var(--rx-on-primary)}
:is(.rx-qp,.rx-qpl){display:none;position:absolute;z-index:4;box-sizing:border-box;margin:0;padding:0;border:0;border-radius:var(--rx-r1);font:600 13px/1 var(--rx-font);cursor:pointer;align-items:center;justify-content:center}
:is(.rx-qp,.rx-qpl):hover{box-shadow:inset 0 0 0 99px rgb(0 0 0/.14)}:is(.rx-qp,.rx-qpl):focus-visible{outline:2px solid var(--rx-text-strong);outline-offset:1px}
[data-rx-qp]:is(:hover,:focus-within,[data-rx-qp=open])>:is(.rx-qp,.rx-qpl){display:flex}
.rx-qpl{background:var(--rx-surface-2);color:var(--rx-text-strong)}.rx-qpl>.k-ic{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}`;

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
  pageCss(CSS); // brings the kit's colours: this can be the first thing of ours on the page
  const btn = h("button", { type: "button", class: "rx-qp bg-action-emphasis content-action-emphasis", title: "Start in any server" }, "Play");
  // private servers sit beside Play while there are no buttons over the picture; with them it is one of those (private.feature.ts)
  const lock = h("button", { type: "button", class: "rx-qpl", "data-act": "private", title: "Private servers", "aria-label": "Private servers" }, icon(iLock, 16));
  const locked = () => !!viewer() && ctx.get("discover.quickPlayPrivate") && !ctx.get("discover.tileButtons");
  let tile: HTMLElement | null = null, universe = 0, open = 0;
  /** The start place of a universe, 0 when Roblox names none. Joins a lookup that runs and repeats a failed one. */
  const rootOf = async (uni: number): Promise<number> => { const id = uni ? Number((await experience(ctx, uni))?.["rootPlaceId"]) : 0; return Number.isSafeInteger(id) ? id : 0; };
  const fit = () => ctx.frame(() => tile && measure(tile), (at) => {
    if (!at) return;
    Object.assign(btn.style, at);
    if (lock.parentElement !== tile) return;
    const left = parseFloat(at["left"]!), width = parseFloat(at["width"]!);
    btn.style.width = `${width - 40}px`; Object.assign(lock.style, { ...at, left: `${left + width - 36}px`, width: "36px" });
  });
  const grow = new ResizeObserver(fit); // wide tiles grow under the pointer
  const drop = () => { grow.disconnect(); tile?.removeAttribute("data-rx-qp"); btn.remove(); lock.remove(); tile = null; universe = 0; };
  ctx.undo(drop);

  function show(at: Element | null): void {
    const next = at?.closest<HTMLElement>(UNIT) ?? null;
    if (!next || open) return;
    const place = placeOf(next), uni = place ? 0 : universeOf(next);
    if (!place && !uni || tileHasPlay(ctx.get, next)) return drop();
    if (next !== tile || !btn.isConnected) { drop(); tile = next; next.setAttribute("data-rx-qp", ""); next.append(btn, ...(locked() ? [lock] : [])); grow.observe(next); void enter(btn, { from: "fade" }); if (locked()) void enter(lock, { from: "fade" }); fit(); }
    if (uni !== universe) { // also when Roblox put another game into the same tile
      universe = uni;
      void rootOf(uni).catch(() => {}); // so that a press has it at once
    }
  }
  /** Both buttons stay while the list is open. Another press on the lock comes here too, and closes it. */
  async function list(at: HTMLElement, title: string, place: () => Promise<number>, picture: HTMLImageElement | null): Promise<void> {
    open++; at.setAttribute("data-rx-qp", "open");
    try { await (await import("./privateMenu")).privateMenu(ctx, lock, title, place, picture); } finally { open--; if (tile === at && !open) at.setAttribute("data-rx-qp", ""); }
  }
  ctx.on(document, "pointerover", (e) => { if (e.pointerType !== "touch") show(e.target as Element | null); }, { passive: true });
  ctx.on(document, "focusin", (e) => { const at = e.target as Element | null; if (at !== btn && at !== lock && at?.matches?.(":focus-visible")) show(at); }, { passive: true }); // by keyboard; a finger never gets it
  ctx.on(document, "click", (e) => {
    const priv = e.target instanceof Node && lock.contains(e.target);
    if (e.target !== btn && !priv) return;
    e.preventDefault(); e.stopPropagation(); // never also the tile's link
    if (!tile || !e.isTrusted) return;
    const at = tile, placeId = placeOf(at), uni = universeOf(at), title = at.querySelector(TITLE)?.textContent ?? "", picture = at.querySelector<HTMLImageElement>(PICTURE);
    if (priv) { list(at, title, async () => placeId || rootOf(uni), picture).catch(oops); return; }
    const none = () => { if (!ctx.signal.aborted) void import("../../../ui/toast.shared").then((m) => m.toast({ text: "Couldn't find this game's place", kind: "bad" }), oops); return null; };
    void join(placeId ? { kind: "public", placeId } : rootOf(uni).catch(() => 0).then((id) => id ? { kind: "public", placeId: id } : none()), { press: e, notice: { kind: "auto", title, thumb: shownThumb(picture) } });
  }, { capture: true });
  ctx.watch(["discover.tileButtons", "discover.tilePlay", "discover.quickPlayPrivate"], drop);
  show(ctx.hit ?? null);
};
