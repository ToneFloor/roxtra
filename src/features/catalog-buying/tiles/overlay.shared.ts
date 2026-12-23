// The one set of buttons over a game tile's picture. It moves from tile to tile; each button is a feature of its own and hands its part in.
import { h, type Ctx } from "../../../core";
import { read } from "../../../core/net";
import { enter, exit, icon, pageCss, real } from "../../../ui";
import { THUMB, TILE, tileIds } from "./logic";

export type Game = { placeId: number; universeId: number; name: string };
type Part = {
  row: "top" | "middle" | "bottom"; order: number; el: HTMLElement;
  /** The buttons are on another tile now, or Roblox put another game in it. */
  show?(card: HTMLElement, g: Game): void;
  /** Small, in a corner: Play stays the one large button in the middle beside it. */
  corner?: boolean;
};

// Sizes follow the picture: 32 px buttons, 28 under 180 px, 24 under 140 px
const CSS = `:where([data-rx-tb]){position:relative}
.rx-tb{position:absolute;z-index:5;box-sizing:border-box;pointer-events:none;container-type:size}.rx-tb *{box-sizing:border-box}@media (hover:none){.rx-tb{display:none}}
.rx-tb-in{--b:32px;--i:18px;--p:8px;--g:6px;display:flex;flex-direction:column;gap:var(--g);height:100%;padding:var(--p);font:600 13px/1 var(--rx-font)}
.rx-tb-row{display:flex;align-items:center;gap:4px;min-width:0}.rx-tb-row:empty{display:none}.rx-tb-mid{margin-top:auto}.rx-tb-mid:empty{display:flex}
.rx-tb-b.rx-tb-b,.rx-tb-pill.rx-tb-pill{flex:none;display:flex!important;align-items:center;justify-content:center;height:var(--b)!important;min-height:0!important;margin:0!important;border:0!important;background:var(--rx-surface-0)!important;color:var(--rx-text-strong)!important;box-shadow:var(--rx-shadow-1);font:inherit!important;text-decoration:none!important;cursor:pointer;pointer-events:auto;transition:scale var(--rx-dur-1) var(--rx-ease)}
.rx-tb-b.rx-tb-b{width:var(--b)!important;min-width:0!important;padding:0!important;border-radius:50%!important}.rx-tb-pill.rx-tb-pill{flex:0 1 auto;min-width:0;padding:0 14px!important;border-radius:var(--rx-pill)!important;white-space:nowrap;overflow:hidden}
@media (hover:hover){.rx-tb-b.rx-tb-b:hover,.rx-tb-pill.rx-tb-pill:hover{scale:1.06}}.rx-tb-b.rx-tb-b:active,.rx-tb-pill.rx-tb-pill:active{scale:.96}
.rx-tb :is(.rx-tb-b,.rx-tb-pill,.rx-tb-av):focus-visible{outline:2px solid var(--rx-focus)!important;outline-offset:2px}
.rx-tb-b[aria-busy=true]{opacity:.6}
.rx-tb-b>.k-ic{display:block;width:var(--i);height:var(--i);fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}.rx-tb-play>.k-ic{fill:currentColor}
.rx-tb-play{margin-left:auto!important}.rx-tb-pill .rx-tb-s{display:none}
.rx-tb-solo .rx-tb-top{position:absolute;inset:0;justify-content:center}.rx-tb-solo .rx-tb-play.rx-tb-play{margin:0!important;width:calc(var(--b)*1.6)!important;height:calc(var(--b)*1.6)!important}.rx-tb-solo .rx-tb-play>.k-ic{width:calc(var(--i)*1.6);height:calc(var(--i)*1.6)}
[data-rx-kebab]:not(.rx-tb-solo) .rx-tb-top,.hover-game-tile .rx-tb:not(.rx-tb-solo) .rx-tb-top{padding-right:40px}
@container (max-width:179px){.rx-tb-in{--b:28px;--i:16px;--p:6px;font-size:12px}.rx-tb-row:has([data-act=info]):has([data-act=private]) .rx-tb-l{display:none}.rx-tb-row:has([data-act=info]):has([data-act=private]) .rx-tb-s{display:inline}}
@container (max-width:139px){.rx-tb-in{--b:24px;--i:14px;--p:4px;--g:4px;font-size:11px}.rx-tb-pill.rx-tb-pill{padding:0 8px!important}.rx-tb-pill .rx-tb-l{display:none}.rx-tb-pill .rx-tb-s{display:inline}}
@container (max-height:119px){.rx-tb-mid{visibility:hidden}}`;
const NAME = ".game-card-name, [data-sdui-text].text-title-medium, .game-card-name-secondary, .item-card-name", LINK = 'a[href*="/games/"], a[href*="placeId="]';

/** The game tile around an element. A profile has items and communities in the same kind of row: those get nothing. */
const tileOf = (e: Element) => { const c = e.closest<HTMLElement>(TILE); return c?.querySelector(`${LINK}, .game-card-link`) ? c : null; };
const thumbOf = (card: Element) => card.querySelector<HTMLElement>(THUMB);
export const pictureOf = (card: Element): HTMLImageElement | null => card.querySelector<HTMLImageElement>(`:is(${THUMB}) img`);
/** Read at the moment it is needed: Roblox uses a tile again for another game. */
export function gameOf(card: Element): Game {
  const n = card.querySelector<HTMLElement>(NAME);
  return { ...tileIds(card.querySelector(LINK)?.getAttribute("href"), card.querySelector("a.game-card-link[id]")?.id), name: (n?.title || n?.textContent || pictureOf(card)?.alt || "").trim() };
}
/** Look up what the link leaves out: the universe of a place, or the start place of a universe. */
export async function complete(ctx: Ctx, g: Game): Promise<Game> {
  const id = (v: unknown) => { if (!Number.isSafeInteger(v) || (v as number) <= 0) throw new Error("No id in the answer"); return v as number; }; // thrown: an unread answer is not kept for the next press
  if (!g.universeId && g.placeId) g = { ...g, universeId: await read(ctx, `https://apis.roblox.com/universes/v1/places/${g.placeId}/universe`, { maxAge: 3_600_000, retry: false, parse: (v) => id((v as { universeId?: unknown } | null)?.universeId) }).catch(() => 0) };
  if (!g.placeId && g.universeId) g = { ...g, placeId: await read(ctx, `https://games.roblox.com/v1/games?universeIds=${g.universeId}`, { maxAge: 600_000, retry: false, parse: (v) => id((v as { data?: { rootPlaceId?: unknown }[] } | null)?.data?.[0]?.rootPlaceId) }).catch(() => 0) };
  return g;
}
/** Inside a press: the game at once when the tile's link has both ids it needs, else a promise. */
export const placeOf = (ctx: Ctx, card: Element): Game | Promise<Game> => { const g = gameOf(card); return g.placeId ? g : complete(ctx, g); };

const parts = new Set<Part>(), rows = { top: h0("top"), middle: h0("mid"), bottom: h0("bot") };
function h0(name: string): () => HTMLElement { let el: HTMLElement | undefined; return () => el ??= h("div", { class: `rx-tb-row rx-tb-${name}` }); }
let box: HTMLElement | null = null, card: HTMLElement | null = null, ears: AbortController | null = null, holds = 0;
const size = { on: null as ResizeObserver | null };

const overlay = () => box ??= h("div", { class: "rx-tb", role: "group", "aria-label": "Game actions" }, h("div", { class: "rx-tb-in" }, rows.top(), rows.middle(), rows.bottom()));

/** Exactly over the picture, in the tile's own coordinates. */
function fit(): void {
  const t = card && thumbOf(card);
  if (!card || !t) return;
  const c = card.getBoundingClientRect(), r = t.getBoundingClientRect(), kebab = !!card.querySelector(".game-tile-overflow-button");
  if (!r.width || !r.height) return;
  const z = (card as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || 1; // rects are screen px, also in a zoomed row
  Object.assign(overlay().style, { left: `${(r.left - c.left) / z - card.clientLeft}px`, top: `${(r.top - c.top) / z - card.clientTop}px`, width: `${r.width / z}px`, height: `${r.height / z}px` });
  overlay().toggleAttribute("data-rx-kebab", kebab); // Roblox's own "..." menu is top right
}
function show(c: HTMLElement): void {
  if (card === c || !c.isConnected || !thumbOf(c)) return;
  const moved = !!card, el = overlay();
  card?.removeAttribute("data-rx-tb");
  size.on?.disconnect();
  card = c;
  c.setAttribute("data-rx-tb", "");
  c.append(el);
  fit();
  size.on ??= new ResizeObserver(fit);
  size.on.observe(c); const t = thumbOf(c); if (t) size.on.observe(t);
  if (moved) { el.hidden = false; el.inert = false; } else void enter(el, { from: "fade" }); // from tile to tile nothing plays again
  const g = gameOf(c);
  for (const p of parts) p.show?.(c, g);
}
/** Take the buttons off the tile. */
export function letGo(): void {
  if (!card) return;
  const c = card;
  card = null; size.on?.disconnect();
  void exit(overlay(), { to: "fade" }).then(() => { if (card !== c) c.removeAttribute("data-rx-tb"); });
}
const busy = () => holds > 0 || !!card?.matches(":hover") || !!card?.querySelector(".rx-tb :focus-visible");
/** Keep the buttons while something of theirs is open. The result lets go again. */
export function hold(): () => void {
  let on = true; holds++;
  return () => { if (!on) return; on = false; holds--; if (!busy()) letGo(); };
}
function over(e: Event): void {
  if ((e as PointerEvent).pointerType === "touch" || !(e.target instanceof Element)) return;
  const c = tileOf(e.target);
  if (c) { if (c !== card && !holds) show(c); } else if (card && !holds && !card.querySelector(":focus-visible")) letGo(); // a button pressed with the mouse keeps the focus too: that must not hold the bar
}

/** Hand in a part; it goes when the feature stops. */
export function tilePart(ctx: Ctx, p: Part): void {
  pageCss(CSS);
  if (!parts.size) {
    ears = new AbortController();
    const o = { signal: ears.signal, passive: true };
    document.addEventListener("pointerover", over, o); document.addEventListener("focusin", over, o);
    document.addEventListener("focusout", () => setTimeout(() => { if (card && !busy()) letGo(); }), o);
    document.documentElement.addEventListener("pointerleave", () => { if (!holds) letGo(); }, o);
  }
  parts.add(p);
  p.el.style.order = String(p.order);
  const row = rows[p.row](), after = [...parts].filter((x) => x.row === p.row && x.order > p.order).sort((a, b) => a.order - b.order)[0];
  row.insertBefore(p.el, after?.el.parentElement === row ? after.el : null);
  const solo = () => overlay().classList.toggle("rx-tb-solo", [...parts].filter((x) => !x.corner).length === 1 && !!overlay().querySelector(".rx-tb-play"));
  solo();
  ctx.undo(() => { parts.delete(p); p.el.remove(); solo(); if (!parts.size) { ears?.abort(); letGo(); } });
  if (card) p.show?.(card, gameOf(card)); else { const c = ctx.hit && tileOf(ctx.hit); if (c?.matches(":hover,:focus-within")) show(c); }
}
/** A round button. `onPress` runs for a real press only, and the tile's own link does not open. */
export function tileBtn(act: string, label: string, path: string, onPress: (e: MouseEvent, card: HTMLElement) => void): HTMLButtonElement {
  const el = h("button", { type: "button", class: `rx-tb-b${act === "play" ? " rx-tb-play" : ""}`, "data-act": act, "aria-label": label }, icon(path, 18));
  for (const t of ["pointerdown", "mousedown", "keydown"]) el.addEventListener(t, (e) => e.stopPropagation());
  el.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); if (card && real(e)) onPress(e, card); });
  return el;
}
