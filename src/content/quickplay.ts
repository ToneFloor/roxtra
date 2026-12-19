// "Quick play": a small Play button on a game card (Home rows, Charts, Discover, Search), shown only while the pointer is over the card or
// it has keyboard focus. A click opens roblox://experiences/start?placeId=<id> (start in any server) the way queuejoin.ts opens its
// join link, so the page's own protocol prompt appears, plus the "Opening Roblox…" notice (shared/launch.ts). Real clicks only. The place is read from the card at click time, never from what
// the pointer saw earlier: Roblox's SPA reuses card elements for other games.
// Cost: one delegated pointerover + focusin listener per page, nothing at load; one ResizeObserver, only while a button exists (wide tiles
// grow on hover). The button is added to the hovered card only, as one extra child of the card element (Roblox's own nodes are never moved);
// the card is found by the markups discover.ts knows (classic li.game-card, signed-in div#collection-carousel-item) plus the wide
// li.grid-tile (Search, Home Recommended). Cards that link a place id make no request; a card with only a universe id resolves its root
// place once on first hover (cached by rbx).
// With the tile hover buttons on (tileHover.ts, setting discover.tileButtons + discover.tilePlay), a tile with a picture gets their Play
// over the picture instead; quick play then only serves tiles the overlay does not cover (or every tile while that Play is off).
import { loadSettings, watchSettings } from "../shared/settingsCore";
import { injectStyle } from "../shared/dom";
import { rbx } from "../shared/api";
import { showLaunch, shownThumb } from "../shared/launch";
import { ownsPlay } from "./tileHover";

const UNIT = 'li.game-card, li.grid-tile, div[id="collection-carousel-item"]';
const TITLE = ".game-card-name, [data-sdui-text].text-title-medium";
const THUMB = '.thumbnail-2d-container img, .game-card-thumb-container img, [data-testid="sdui-tile-image-container"] img';
const WIDE = "li.grid-tile"; // 347x249 tile: its hover panel grows ~12px each way and its bottom row can be Roblox's "Sponsored" disclosure
const BTN = "rx-qp";
// Roblox's emphasis classes take precedence over this theme fallback.
const CSS = `
:where([data-rx-qp]){position:relative}
:where(.${BTN}){background:var(--rx-primary,#202227);color:var(--rx-on-primary,#fff)}
.${BTN}{display:none;position:absolute;z-index:4;box-sizing:border-box;margin:0;padding:0;border:0;border-radius:var(--rx-r1);font:700 13px/1 var(--rx-font);cursor:pointer;align-items:center;justify-content:center}
.${BTN}:hover{box-shadow:inset 0 0 0 99px rgb(0 0 0/.14)}
.${BTN}:focus-visible{outline:2px solid var(--rx-text-strong,#fff);outline-offset:1px}
[data-rx-qp]:hover>.${BTN},[data-rx-qp]:focus-within>.${BTN}{display:flex}
@media (hover:none){.${BTN}{display:none!important}}
`;

let on = false;

const placeOf = (a: Element | null) => /\/games\/(\d+)|[?&]placeId=(\d+)/.exec(a?.getAttribute("href") ?? "");
const link = (card: Element) => card.querySelector('a[href*="/games/"], a[href*="placeId="]');
const universeOf = (card: Element) => /[?&]universeId=(\d+)/.exec(link(card)?.getAttribute("href") ?? "")?.[1] ?? card.querySelector("a.game-card-link[id]")?.id ?? "";

/** Open the link the way a click on a roblox:// link does (the page's own protocol prompt appears). */
function launch(url: string) {
  const a = document.createElement("a");
  a.href = url; a.hidden = true; a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
}

/** Same columns as the title link (the card can be wider: padding), under the title on narrow cards. On wide tiles: over the bottom of the
 *  thumbnail, which does not move when the hover panel grows and keeps clear of the stats row and the "Sponsored" disclosure. */
function place(card: HTMLElement, btn: HTMLElement) {
  // rects are in screen px; inside a zoomed game row (Game card size, content/bars.ts) the button's px are scaled by that zoom
  const z = (card as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || 1;
  const box = (r: DOMRect) => ({ left: r.left / z, top: r.top / z, bottom: r.bottom / z, width: r.width / z, height: r.height / z });
  const c = box(card.getBoundingClientRect());
  if (!c.width) return;
  const wide = card.matches(WIDE);
  const col = (wide ? card.querySelector(".featured-game-icon-container, .thumbnail-2d-container, img") : null) ?? link(card);
  const l = col && box(col.getBoundingClientRect());
  btn.style.right = "auto";
  btn.style.left = (l ? l.left - c.left : 0) + "px";
  btn.style.width = (l?.width || c.width) + "px";
  if (wide && l) { const h = Math.min(30, l.height); btn.style.height = h + "px"; btn.style.top = l.bottom - c.top - h + "px"; return; }
  const stats = card.querySelector('[data-testid="tile-footer-left"]')?.parentElement ?? card.querySelector(".game-card-info");
  // Classic links wrap the stats too. Using their bottom would put Play outside the carousel.
  const floor = l && !col?.contains(stats) ? l.bottom - c.top : 0;
  const top = Math.max(floor, stats ? stats.getBoundingClientRect().top / z - c.top : c.height - 28);
  btn.style.top = top + "px";
  btn.style.height = Math.min(30, Math.max(22, c.height - top)) + "px";
}

let cur: HTMLElement | null = null; // the one button on the page
const grow = new ResizeObserver(() => { if (cur?.parentElement) place(cur.parentElement, cur); });
function drop() { grow.disconnect(); cur?.parentElement?.removeAttribute("data-rx-qp"); cur?.remove(); cur = null; }

/** The place this button starts NOW: the card may have been reused for another game since the pointer arrived. */
function target(btn: HTMLElement): string {
  const card = btn.parentElement;
  if (!card) return "";
  const m = placeOf(link(card));
  if (m) return m[1] ?? m[2];
  return btn.dataset.u && btn.dataset.u === universeOf(card) ? btn.dataset.place ?? "" : "";
}

function show(e: Event) {
  const card = (e.target as Element | null)?.closest?.(UNIT) as HTMLElement | null;
  if (!on || !card || (e as PointerEvent).pointerType === "touch") return;
  if (ownsPlay(card)) { drop(); return; } // the tile hover buttons (tileHover.ts) show their own Play over this tile's picture: one Play at a time
  if (card.contains((e as PointerEvent).relatedTarget as Node | null) && card.querySelector(`:scope>.${BTN}`)) return; // moving inside the same card
  const m = placeOf(link(card));
  const uni = universeOf(card);
  if (!m && !uni) return;
  if (cur && cur.parentElement !== card) drop(); // one button on the page at a time
  let btn = card.querySelector<HTMLButtonElement>(`:scope>.${BTN}`);
  if (!btn) {
    btn = document.createElement("button");
    btn.type = "button"; btn.className = `${BTN} bg-action-emphasis content-action-emphasis`; btn.textContent = "Play";
    btn.title = "Start in any server"; btn.setAttribute("aria-label", "Play");
    card.setAttribute("data-rx-qp", "");
    card.append(btn); cur = btn; grow.observe(card);
  }
  const b = btn;
  if (m) { delete b.dataset.u; b.dataset.place = m[1] ?? m[2]; }
  else if (b.dataset.u !== uni) { // new button, or the same card element reused for another universe: drop the old answer, ask once for the new one
    b.dataset.u = uni; delete b.dataset.place;
    rbx<{ data?: { rootPlaceId?: number }[] }>(`https://games.roblox.com/v1/games?universeIds=${uni}`, { ttl: 600_000, retry429: false })
      .then((j) => { const p = j.data?.[0]?.rootPlaceId; if (p && b.dataset.u === uni) b.dataset.place = String(p); }).catch(() => {});
  }
  place(card, b);
}

document.addEventListener("pointerover", show, { passive: true });
document.addEventListener("focusin", show, { passive: true });
document.addEventListener("click", (e) => {
  const btn = (e.target as Element | null)?.closest?.<HTMLElement>(`.${BTN}`);
  if (!btn) return;
  e.preventDefault(); e.stopPropagation(); // never also the card link
  const id = target(btn);
  if (!(e.isTrusted && on && id && /^\d+$/.test(id))) return;
  launch(`roblox://experiences/start?placeId=${id}`);
  // title and picture from the same card, read now (target() just checked it still shows this game)
  const card = btn.parentElement;
  showLaunch({ kind: "auto", title: card?.querySelector(TITLE)?.textContent ?? "", thumb: shownThumb(card?.querySelector<HTMLImageElement>(THUMB)) });
}, true);

const apply = (s: Record<string, unknown>) => {
  on = !!s["discover.quickPlay"];
  if (on) injectStyle("roxtra-quickplay", CSS);
  else drop();
};
void loadSettings().then(apply);
watchSettings(apply);
